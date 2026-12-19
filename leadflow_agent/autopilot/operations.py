"""Operator-confirmed sales, payment and deployment records."""
import json
from urllib.parse import quote

from ..contact import DEFAULT_CONTACT_TEMPLATE, render_contact_template, resolve_contact_route
from .conversation import classify, reply_draft
from .store import TaskConflict, TaskMissing, stamp

CLOSED = {"declined", "opted_out"}
ARCHIVED = {"ignored", "hidden", "lost"}
FIRST_CONTACT_STAGES = {"new", "accepted", "queued"}


class OperationsStore:
    def __init__(self, tasks):
        self.tasks = tasks
        self.conn = tasks.conn

    def row(self, lead_key):
        return self.conn.execute("SELECT * FROM commercial_orders WHERE lead_key=?", (lead_key,)).fetchone()

    def require_active(self, lead_key, *, fulfillment=False):
        row = self.row(lead_key)
        if not row or (row["contact_state"] in CLOSED and not (fulfillment and row["payment_state"] != "none")):
            raise TaskConflict("A operação real precisa estar ativa para continuar.")
        return row

    def _lead(self, lead_key):
        lead = self.tasks.leads.get_lead(lead_key)
        if not lead:
            raise TaskMissing("Lead não encontrado.")
        return lead

    def view(self, lead_key):
        lead = self._lead(lead_key)
        row = self.row(lead_key)
        proposal = self.tasks.leads.get_proposal(lead_key)
        pending_proposal = None
        if proposal and proposal.get("offer_title", "").strip() and proposal.get("proposal_text", "").strip():
            pending_proposal = {key: proposal.get(key, "") for key in ("offer_title", "proposal_text", "price", "delivery_time", "revision")}
        if not row:
            return {
                "order": None, "can_approve": (lead.get("review") or {}).get("status") == "reviewed"
                and lead["lifecycle"]["status"] in FIRST_CONTACT_STAGES, "proposal": pending_proposal,
                "events": [], "deployments": [], "site": None,
            }
        record = dict(row)
        record["accepted_proposal"] = json.loads(record.pop("proposal_json")) if row["proposal_json"] else None
        events = self.conn.execute(
            "SELECT id,kind,payload_json,created_at FROM commercial_order_events WHERE lead_key=? ORDER BY id DESC LIMIT 40",
            (lead_key,),
        )
        deployments = self.conn.execute(
            "SELECT id,artifact_version,url,hosting_reference,kind,created_at FROM commercial_deployments WHERE lead_key=? ORDER BY id DESC LIMIT 30",
            (lead_key,),
        )
        site = self._site(lead_key)
        latest = self._latest_approved(site["id"]) if site else None
        return {
            "order": record, "can_approve": False, "proposal": pending_proposal,
            "events": [{"id": e["id"], "kind": e["kind"], "data": json.loads(e["payload_json"]), "created_at": e["created_at"]}
                       for e in events],
            "deployments": [dict(d) for d in deployments],
            "site": {"state": site["state"], "version": latest} if site else None,
        }

    def _site(self, lead_key):
        return self.conn.execute(
            "SELECT id,state FROM production_requests WHERE lead_key=? AND mode='real' AND kind='site'",
            (lead_key,),
        ).fetchone()

    def _latest_approved(self, job_id):
        return self.conn.execute(
            "SELECT MAX(version) FROM production_artifacts WHERE request_id=? AND decision='approve'",
            (job_id,),
        ).fetchone()[0]

    def pending(self):
        return [dict(row) for row in self.conn.execute(
            "SELECT o.lead_key,contact_state,payment_state,t.notice AS whatsapp_notice,EXISTS(SELECT 1 FROM commercial_deployments d "
            "WHERE d.lead_key=o.lead_key) AS delivered FROM commercial_orders o "
            "LEFT JOIN whatsapp_threads t ON t.lead_key=o.lead_key "
            "WHERE (contact_state NOT IN ('opted_out','declined') OR payment_state!='none') "
            "AND NOT EXISTS(SELECT 1 FROM commercial_deployments d WHERE d.lead_key=o.lead_key) "
            "ORDER BY o.updated_at DESC LIMIT 30",
        )]

    def start_whatsapp(self, lead_key, on_start=None):
        with self.tasks.transaction():
            usage=self.tasks.leads.contact_usage()
            if usage["sent"]+usage["reserved"]>=usage["limit"]:
                raise TaskConflict("Limite diário de primeiros contatos pelo WhatsApp atingido.")
            lead = self._lead(lead_key)
            number=resolve_contact_route(lead).whatsapp_number
            if number and self.conn.execute("""SELECT 1 FROM whatsapp_threads t
                  JOIN commercial_orders o ON o.lead_key=t.lead_key
                  WHERE t.recipient=? AND o.contact_state IN ('opted_out','declined')""",(number,)).fetchone():
                raise TaskConflict("Este número recusou o contato.")
            row = self.row(lead_key)
            if not row:
                now = stamp(self.tasks.clock())
                data = {"channel": "whatsapp", "permission_reference": "", "whatsapp_authorized": False,
                        "website_review": "none_verified", "website_reference": ""}
                self._approve(lead, row, data, now, manual_launch=True)
                self.conn.execute(
                    "INSERT INTO commercial_order_events(lead_key,kind,payload_json,created_at) VALUES(?, 'approve', ?, ?)",
                    (lead_key, json.dumps(data), now),
                )
            elif row["channel"] != "whatsapp":
                raise TaskConflict("Este lead já tem uma conversa em outro canal.")
            approach = self.approach(lead_key)
            if on_start:
                on_start(lead)
            return approach

    def checked_for_manual_chat(self, lead):
        # Human decisions have precedence. Recheck current evidence at the moment
        # the operator requests an individual chat. No template consent is inferred.
        if lead.get("review"):
            return lead["review"]["status"]=="reviewed"
        if lead["lifecycle"]["status"]!="queued" or lead["lifecycle"].get("last_contacted_at"):
            return False
        row=self.conn.execute("""SELECT m.spec FROM agency_candidates a
            JOIN agency_cycles c ON a.cycle_id=c.id JOIN agency_missions m ON c.mission_id=m.id
            JOIN contact_queue q ON q.lead_key=a.lead_key
            WHERE a.lead_key=? AND q.status='queued' AND m.state!='ended'
            ORDER BY m.state='active' DESC,c.id DESC""",(lead["lead_key"],)).fetchall()
        if not row:
            return False
        from .director import Mission,triage
        from .prospecting import ProspectingStore
        _,assessment,_=ProspectingStore(self.tasks)._current(lead["lead_key"])
        route=resolve_contact_route(lead)
        for entry in row:
            mission=Mission.model_validate_json(entry[0])
            if mission.auto_queue and triage(assessment,route,mission)[0]:
                return True
        return False

    def approach(self, lead_key):
        lead = self._lead(lead_key)
        order = self.require_active(lead_key)
        if self.conn.execute("SELECT 1 FROM local_chats WHERE lead_key=? AND state='active'",(lead_key,)).fetchone():
            raise TaskConflict("Conversa na fila local. Assuma o atendimento no painel de WhatsApp local primeiro.")
        if order["contact_state"] != "approved":
            raise TaskConflict("O primeiro envio desta operação já foi registrado.")
        if not self.checked_for_manual_chat(lead) or lead["lifecycle"]["status"] not in FIRST_CONTACT_STAGES:
            raise TaskConflict("A abordagem exige revisão atual e lead sem primeiro contato registrado.")
        message = (
            f"Olá, equipe da empresa {lead['name']}! Trabalho com sites para negócios. "
            "Posso apresentar uma ideia de página para mostrar seus serviços?"
        )
        route = resolve_contact_route(lead)
        channel = order["channel"]
        url = None
        if channel == "whatsapp":
            if not route.whatsapp_number:
                raise TaskConflict("Este lead precisa de um número válido para abrir o WhatsApp.")
            template = self.tasks.leads.get_app_settings(
                {"contact_message_template": DEFAULT_CONTACT_TEMPLATE}
            )["contact_message_template"]
            message = render_contact_template(lead, str(template))
            url = f"https://web.whatsapp.com/send?phone={route.whatsapp_number}&text={quote(message, safe='')}"
        elif channel == "instagram":
            url = route.instagram_url
        elif channel == "email":
            email = lead["contact"].get("email")
            if email and "@" in email:
                url = f"mailto:{quote(email, safe='@')}?subject={quote('Ideia de página para seu negócio')}&body={quote(message)}"
        return {"channel": channel, "message": message, "url": url}

    def run(self, lead_key, revision, action, payload):
        with self.tasks.transaction():
            lead = self._lead(lead_key)
            row = self.row(lead_key)
            actual = row["revision"] if row else 0
            if actual != revision:
                raise TaskConflict("A operação mudou em outra janela. Atualize antes de continuar.")
            now = stamp(self.tasks.clock())
            if action == "approve":
                self._approve(lead, row, payload, now)
            else:
                row = self.require_active(lead_key, fulfillment=action in {"payment", "publish", "rollback", "maintenance"})
                handlers = {
                    "sent": self._sent, "reply": self._reply, "accept": self._accept,
                    "interest": self._interest, "outgoing": self._outgoing, "stop": self._stop,
                    "payment": self._payment, "publish": self._publish,
                    "rollback": self._rollback, "maintenance": self._maintenance,
                }
                payload = handlers[action](lead, row, payload, now)
                self.conn.execute("UPDATE commercial_orders SET revision=revision+1,updated_at=? WHERE lead_key=?", (now, lead_key))
            if action in {"reply","outgoing","stop","accept"}:
                self.conn.execute("UPDATE whatsapp_threads SET paused=1, notice='Condução manual' WHERE lead_key=?",(lead_key,))
            self.record_event(lead_key, action, payload, now)
            return self.view(lead_key)

    def record_event(self, lead_key, action, payload, now):
        if action in ("reply","stop","outgoing","accept") and not payload.get("historical") and "provider_id" not in payload:
            self.conn.execute("UPDATE leads SET follow_up_at=NULL,follow_up_note='' WHERE lead_key=?",(lead_key,))

            self.conn.execute("UPDATE whatsapp_outbox SET state='cancelled' WHERE lead_key=? AND state='queued' AND kind='reply'",(lead_key,))
        self.conn.execute(
            "INSERT INTO commercial_order_events(lead_key,kind,payload_json,created_at) VALUES(?,?,?,?)",
            (lead_key, action, json.dumps(payload, ensure_ascii=False), now),
        )

    def receive_reply(self, lead, order, message, now):
        key = lead["lead_key"]
        payload = self._reply(lead, order, {"text": message}, now)
        self.conn.execute("UPDATE commercial_orders SET revision=revision+1,updated_at=? WHERE lead_key=?", (now, key))
        self.record_event(key, "reply", payload, now)
        return payload["intent"]

    def _approve(self, lead, row, data, now, *, manual_launch=False):
        checked = (lead.get("review") or {}).get("status")=="reviewed"
        if manual_launch:
            checked=self.checked_for_manual_chat(lead)
        if row or not checked or lead["lifecycle"]["status"] not in FIRST_CONTACT_STAGES:
            raise TaskConflict("Revise um lead sem contato registrado antes de liberar a abordagem.")
        permission = data["permission_reference"]
        if data["channel"] == "whatsapp" and not permission and not manual_launch:
            if not data["whatsapp_authorized"]:
                raise TaskConflict("Confirme que a empresa autorizou o contato pelo WhatsApp.")
            permission = "Autorização confirmada pelo operador"
        self.conn.execute(
            "INSERT INTO commercial_orders(lead_key,revision,channel,permission_reference,website_review,website_reference,"
            "contact_state,payment_state,created_at,updated_at) VALUES(?,1,?,?,?,?,'approved','none',?,?)",
            (lead["lead_key"], data["channel"], permission, data["website_review"], data["website_reference"], now, now),
        )

    def _record_contact(self, lead, kind, channel, outcome, now, stage=None):
        key = lead["lead_key"]
        self.conn.execute("INSERT INTO lead_interactions(lead_key,occurred_at,kind,channel,outcome) VALUES(?,?,?,?,?)",
                          (key, now, kind, channel, outcome))
        if stage:
            self.tasks.leads._write_lifecycle(key, stage, lead["lifecycle"]["note"], now)

    def _sent(self, lead, row, data, now):
        self.approach(lead["lead_key"])
        self.conn.execute("UPDATE commercial_orders SET contact_state='contacted' WHERE lead_key=?", (lead["lead_key"],))
        self._record_contact(lead, "contact", row["channel"], "sent", now, "contacted")
        if data.get("message"):
            self.conn.execute("UPDATE lead_interactions SET note=? WHERE id=last_insert_rowid() AND lead_key=?",
                              (data["message"], lead["lead_key"]))
            return {"text": data["message"]}
        return {}

    def _reply(self, lead, row, data, now):
        if row["contact_state"] == "approved" and row["channel"] != "whatsapp":
            raise TaskConflict("Confirme o contato manual antes de registrar a resposta.")
        intent = classify(data["text"])
        state, draft = reply_draft(intent, "contacted")
        if intent == "interest":
            draft = f"Posso te mostrar uma ideia de página para apresentar os serviços de {lead['name']}?"
        if intent == "price":
            proposal = self.tasks.leads.get_proposal(lead["lead_key"]) or {}
            price = proposal.get("price", "").strip()
            draft = f"O investimento indicado na proposta é {price}." if price else None
        if state not in {"interested", *CLOSED}:
            state = "contacted" if row["contact_state"] == "approved" else row["contact_state"]
        self.conn.execute("UPDATE commercial_orders SET contact_state=? WHERE lead_key=?", (state, lead["lead_key"]))
        stage = "responded" if lead["lifecycle"]["status"] in FIRST_CONTACT_STAGES | {"contacted", "awaiting_response"} else None
        self._record_contact(lead, "reply", row["channel"], intent, now, stage)
        return {"text": data["text"], "intent": intent, "draft": draft}

    def _interest(self, lead, row, data, now):
        if row["contact_state"] != "contacted" or not self.conn.execute(
            "SELECT 1 FROM commercial_order_events WHERE lead_key=? AND kind='reply' LIMIT 1", (lead["lead_key"],),
        ).fetchone():
            raise TaskConflict("Registre a resposta real antes de confirmar o interesse manualmente.")
        self.conn.execute("UPDATE commercial_orders SET contact_state='interested' WHERE lead_key=?", (lead["lead_key"],))
        return data

    def _outgoing(self, lead, row, data, now):
        if row["contact_state"] == "approved":
            raise TaskConflict("Confirme primeiro o envio da abordagem.")
        self._record_contact(lead, "contact", row["channel"], "sent", now)
        return data

    def _stop(self, lead, row, data, now):
        self.conn.execute("UPDATE commercial_orders SET contact_state='opted_out' WHERE lead_key=?", (lead["lead_key"],))
        return data

    def _accept(self, lead, row, data, now):
        if row["contact_state"] != "interested" or row["payment_state"] != "none":
            raise TaskConflict("O aceite exige interesse registrado e uma operação sem pedido anterior.")
        key = lead["lead_key"]
        proposal = self.tasks.leads.get_proposal(key)
        if (not proposal or proposal.get("revision") != data["proposal_revision"]
                or not proposal.get("offer_title", "").strip() or not proposal.get("proposal_text", "").strip()):
            raise TaskConflict("Confira a versão e salve a proposta completa antes de confirmar o aceite.")
        snapshot = {k: proposal.get(k, "") for k in ("offer_title", "proposal_text", "price", "delivery_time")}
        snapshot["amount_minor"] = data["amount_minor"]
        self.conn.execute(
            "UPDATE commercial_orders SET payment_state='awaiting_payment',proposal_revision=?,proposal_json=? WHERE lead_key=?",
            (proposal["revision"], json.dumps(snapshot, ensure_ascii=False), key),
        )
        self._record_contact(lead, "proposal", row["channel"], "accepted", now)
        return data

    def _payment(self, lead, row, data, now):
        if row["payment_state"] != "awaiting_payment":
            raise TaskConflict("Registre o aceite antes da confirmação manual do pagamento.")
        amount = json.loads(row["proposal_json"])["amount_minor"]
        if amount != data["amount_minor"]:
            raise TaskConflict("O valor recebido precisa corresponder ao valor do pedido.")
        from .projects import check_reference
        check_reference(self.conn,data["reference"])
        self.conn.execute("UPDATE commercial_orders SET payment_state='paid',payment_reference=? WHERE lead_key=?",
                          (data["reference"], lead["lead_key"]))
        managed=self.conn.execute("SELECT * FROM managed_sites WHERE lead_key=? AND state='verified'",(lead["lead_key"],)).fetchone()
        if managed:
            deployment={"url":"https://"+managed["slug"]+".netlify.app/","hosting_reference":managed["deploy"],"artifact_version":managed["version"]}
            self._publish(lead,self.row(lead["lead_key"]),deployment,now)
            self.record_event(lead["lead_key"],"publish",deployment,now)
            self.conn.execute("UPDATE local_chats SET state='paid' WHERE lead_key=? AND state='payment'",(lead["lead_key"],))
        return data

    def _publish(self, lead, row, data, now):
        if row["payment_state"] != "paid":
            raise TaskConflict("Confirme manualmente o pagamento antes de registrar a entrega.")
        site = self._site(lead["lead_key"])
        if not site or site["state"] != "approved" or self._latest_approved(site["id"]) != data["artifact_version"]:
            raise TaskConflict("A entrega exige a versão atual do site aprovada na produção real.")
        from zipfile import ZipFile
        from io import BytesIO
        artifact = self.conn.execute("SELECT content FROM production_artifacts WHERE request_id=? AND version=?",
                                     (site['id'],data["artifact_version"])).fetchone()
        with ZipFile(BytesIO(artifact[0])) as bundle:
            if any(n.casefold() in ("site_spec.json","briefing.json") for n in bundle.namelist()):
                raise TaskConflict("Este pacote contém documentos internos. Crie a versão pública em Clientes → Entrega.")
        previous = self.conn.execute(
            "SELECT artifact_version,url FROM commercial_deployments WHERE lead_key=? ORDER BY id DESC LIMIT 1",
            (lead["lead_key"],),
        ).fetchone()
        if previous and (previous["artifact_version"], previous["url"]) == (data["artifact_version"], data["url"]):
            raise TaskConflict("Esta versão já está registrada como a publicação atual.")
        self.conn.execute(
            "INSERT INTO commercial_deployments(lead_key,job_id,artifact_version,url,hosting_reference,kind,created_at) VALUES(?,?,?,?,?,'publish',?)",
            (lead["lead_key"], site["id"], data["artifact_version"], data["url"], data["hosting_reference"], now),
        )
        stage = "won" if lead["lifecycle"]["status"] not in ARCHIVED else None
        self._record_contact(lead, "delivery", "manual", "published", now, stage)
        return data

    def _rollback(self, lead, row, data, now):
        key = lead["lead_key"]
        previous = self.conn.execute("SELECT * FROM commercial_deployments WHERE id=? AND lead_key=?",
                                     (data["deployment_id"], key)).fetchone()
        active = self.conn.execute(
            "SELECT artifact_version,url FROM commercial_deployments WHERE lead_key=? ORDER BY id DESC LIMIT 1", (key,),
        ).fetchone()
        if not previous or (previous["artifact_version"], previous["url"]) == (active["artifact_version"], active["url"]):
            raise TaskConflict("Escolha uma publicação anterior deste lead para registrar a reversão manual.")
        self.conn.execute(
            "INSERT INTO commercial_deployments(lead_key,job_id,artifact_version,url,hosting_reference,kind,created_at) VALUES(?,?,?,?,?,'rollback',?)",
            (key, previous["job_id"], previous["artifact_version"], previous["url"], previous["hosting_reference"], now),
        )
        return data

    def maintenance_note(self, lead_key):
        event = self.conn.execute(
            "SELECT payload_json FROM commercial_order_events WHERE lead_key=? AND kind='maintenance' ORDER BY id DESC LIMIT 1",
            (lead_key,),
        ).fetchone()
        return json.loads(event["payload_json"])["note"] if event else ""

    def _maintenance(self, lead, row, data, now):
        key = lead["lead_key"]
        site = self._site(key)
        delivery = self.conn.execute("SELECT 1 FROM commercial_deployments WHERE lead_key=? LIMIT 1", (key,)).fetchone()
        from .projects import memory, maintenance_count
        limit = memory(self.conn,key)["allowance"]
        if limit is not None and maintenance_count(self.conn,key,now)>=limit:
            raise TaskConflict("Franquia mensal atingida. Combine o adicional antes de alterar o limite do projeto.")
        if not delivery or not site or site["state"] != "approved":
            raise TaskConflict("A manutenção exige entrega registrada e site aprovado.")
        self.conn.execute(
            "UPDATE production_requests SET state='revision_requested',revision=revision+1,updated_at=? WHERE id=?",
            (now, site["id"]),
        )
        return data
