"""Local channel. Transactions are owned by the caller. No network I/O."""

from datetime import datetime
import json
import re
import secrets
import time
import unicodedata

from ..contact import (
    resolve_contact_route,
    render_contact_template,
    DEFAULT_CONTACT_TEMPLATE,
)
from .conversation import classify
from . import local_sales, attention
from .operations import OperationsStore, ARCHIVED
from .store import TaskConflict, stamp
from .whatsapp import WhatsAppConfig, WhatsAppStore


def hours(dt):
    return 9 <= dt.hour < (18 if dt.weekday() < 5 else 12 if dt.weekday() == 5 else 0)


def refusal(body):
    normal = (
        unicodedata.normalize("NFKD", body.casefold())
        .encode("ascii", "ignore")
        .decode()
    )
    return (
        classify(body) in {"decline", "opt_out"}
        or bool(
            re.search(
                r"\b(pare|parar|remov[ae]|retire|exclua|apague|sair|cancele|chega|nao obrigado|nao obrigada|"
                r"nao (?:mande|envie|quero|desejo|preciso|tenho interesse)|me tire|me exclua|me deixe em paz)\b",
                normal,
            )
        )
        or normal.strip(" .!?") == "nao"
    )


INVITE = "Quero receber pelo WhatsApp a proposta de criação de site por R$ 99"
INVITES = {INVITE.casefold(),"quero receber pelo whatsapp a proposta de site do gabriel por r$ 99"}
ACCEPT = "ACEITO SITE 99 | PUBLICAR | "

# Keep this conservative filter in sync with the connector: no unrelated
# personal messages or audio from unknown people are forwarded.
def commercial_request(body):
    text = unicodedata.normalize("NFKD", body.casefold()).encode("ascii", "ignore").decode()
    text = " ".join(text.split())
    if not text or len(text) > 1000 or refusal(body):
        return False
    if body.strip().casefold() in INVITES:
        return True
    subject = r"\b(site|sites|pagina (?:web|online|de apresentacao|para (?:minha|nossa) empresa)|landing page)\b"
    intent = r"\b(quero|queria|gostaria|preciso|precisamos|interesse|orcamento|quanto custa|qual (?:o )?(?:preco|valor)|voces (?:fazem|criam|desenvolvem)|podem (?:criar|fazer))\b"
    # Avoid questions about an existing site, links, support, or irrelevant website talk.
    unrelated = r"\b(meu site (?:que )?(?:caiu|nao funciona)|ajuda com (?:o |meu )?site|entrar no site|acessar (?:o |um )?site|site da prefeitura|site de voces|qual (?:e )?o site|link do site|suporte|senha|login|cancelar|reembolso)\b"
    return bool(re.search(subject,text) and re.search(intent,text) and not re.search(unrelated,text))



def pitch(name, branch):
    return (
        f"Olá, equipe da {name}! Sou o assistente comercial. Para {branch}, "
        "criamos um site de apresentação com seus serviços e botão de contato por R$ 99. "
        "Posso mostrar uma prévia privada sem compromisso? Me diga quais serviços destacar. "
        "Hospedagem e domínio são separados. "
        "Para encerrar diga PARE. Para falar com a equipe diga ATENDENTE."
    )


# Provider and PC clocks can disagree. Only live events for a previously
# linked chat may be normalized; never extend the age of old messages.
MAX_FUTURE_SKEW = 15 * 60


def received_time(at, now=None):
    now = int(time.time()) if now is None else now
    if not now - 86400 < at <= now + MAX_FUTURE_SKEW:
        return None
    return min(at, now)


TEST_GREETING = "TESTE LeadFlow (sem compra real). Sou o agente comercial. Criamos uma página de apresentação por R$ 99. Quer ver uma prévia?"


def same_brazil_phone(a, b):
    """Only the legacy Brazilian mobile 9th-digit representation; never guess other numbers."""
    if a == b:
        return True
    long, short = sorted((a, b), key=len, reverse=True)
    return bool(re.fullmatch(r"55[1-9][0-9]9[6-9][0-9]{7}", long)
                and len(short) == 12 and long[:4] + long[5:] == short)


class LocalQueue:
    def __init__(self, tasks, owner):
        self.tasks, self.db, self.owner = tasks, tasks.conn, owner
        self.ops = OperationsStore(tasks)

    def usage(self):
        usage = self.tasks.leads.contact_usage()
        return {
            **usage,
            "next": self.db.execute("SELECT next_at FROM local_guard").fetchone()[0],
        }

    def candidates(self):
        for item in self.tasks.leads.list_queue():
            key, lead = item["lead_key"], item["lead"]
            spec = self.db.execute(
                """SELECT m.spec FROM agency_candidates a JOIN agency_cycles c
              ON a.cycle_id=c.id JOIN agency_missions m ON m.id=c.mission_id
              WHERE a.lead_key=? AND m.state='active'""",
                (key,),
            ).fetchone()
            if (
                not spec
                or self.ops.row(key)
                or not self.ops.checked_for_manual_chat(lead)
            ):
                continue
            number = resolve_contact_route(lead).whatsapp_number
            if (
                not number
                or number == self.owner
                or lead["lifecycle"].get("last_contacted_at")
            ):
                continue
            if self.db.execute(
                "SELECT 1 FROM local_chats WHERE number=? UNION SELECT 1 FROM whatsapp_threads WHERE recipient=?",
                (number, number),
            ).fetchone():
                continue
            name, branch = lead["name"].strip(), json.loads(spec[0])["segment"].strip()
            if (
                not name
                or not branch
                or re.search(r"(?i)landing\s*page|https?://|[\r\n]", name + branch)
            ):
                continue
            body = pitch(name, branch)
            if not self.db.execute(
                "SELECT 1 FROM local_messages WHERE kind='initial' AND number=?", (number,)
            ).fetchone():
                yield dict(key=key, number=number, name=name, body=body)

    def put(self, number, kind, body):
        self.db.execute(
            "INSERT INTO local_messages(number,kind,body,state,created) VALUES(?,?,?,'queued',unixepoch())",
            (number, kind, body),
        )

    def authorize(self, key, number, body, reference=None, *, approved_text=None):
        match = next((x for x in self.candidates() if x["key"] == key), None)
        if not match or (number, body) != (match["number"], match["body"]):
            raise TaskConflict("A fila mudou. Revise o contato e a mensagem.")
        now = stamp(self.tasks.clock())
        lead = self.tasks.leads.get_lead(key)
        data = dict(
            channel="whatsapp",
            permission_reference=reference
            or "Autorização individual confirmada no painel local",
            website_review="none_verified",
            website_reference="",
        )
        self.ops._approve(lead, None, data, now, manual_launch=True)
        self.ops.record_event(key, "approve", data, now)
        WhatsAppStore(self.tasks, WhatsAppConfig(phone_id="local:" + self.owner)).bind(
            lead, "web"
        )
        self.db.execute(
            "INSERT INTO local_chats VALUES(?,?,?,'active',0,unixepoch())",
            (number, self.owner, key),
        )
        # External opt-ins use the saved greeting. Explicit inbound offer
        # requests and operator-approved previews retain their exact terms.
        if approved_text is not None or (
            reference and reference.startswith("Registro externo · ")
        ):
            item = self.tasks.leads.queue_item(key)
            template = (
                self.tasks.leads.get_app_settings().get("contact_message_template")
                or DEFAULT_CONTACT_TEMPLATE
            )
            body = (
                (item or {}).get("message") or render_contact_template(lead, template)
            ).strip()
            if approved_text is not None and body != approved_text:
                raise TaskConflict(
                    "Saudação alterada. Atualize a prévia antes de enviar."
                )
            if (
                not body
                or len(body) > 4000
                or self.db.execute(
                    "SELECT 1 FROM local_messages WHERE kind='initial' AND number=?",
                    (number,),
                ).fetchone()
            ):
                raise TaskConflict(
                    "Saudação vazia, longa ou já enviada a este número."
                )
        self.put(number, "initial", body)

    def test(self, number, commercial=False, from_phone=False, ack_uncertain=False):
        if same_brazil_phone(number, self.owner):
            raise TaskConflict("Use outro número próprio, diferente do conectado.")
        if self.db.execute(
            "SELECT 1 FROM local_chats WHERE owner=? AND lead_key IS NULL AND number<>?",
            (self.owner, number),
        ).fetchone():
            raise TaskConflict("Já existe outro destinatário de teste cadastrado nesta conta.")
        if self.db.execute(
            "SELECT 1 FROM whatsapp_threads WHERE recipient=?", (number,)
        ).fetchone():
            raise TaskConflict("Use um número de teste próprio, sem conversa comercial.")
        self.db.execute(
            "INSERT OR IGNORE INTO local_chats VALUES(?,?,NULL,'test',0,unixepoch())",
            (number, self.owner),
        )
        chat = self.db.execute("SELECT * FROM local_chats WHERE number=?", (number,)).fetchone()
        if not chat or chat["owner"] != self.owner or chat["lead_key"] is not None:
            raise TaskConflict("Número indisponível.")
        if ack_uncertain:
            # Explicit reconciliation for the owner's test number only. No retry.
            self.db.execute("UPDATE local_messages SET state='reconciled' WHERE number=? AND state='uncertain'",(number,))
            self.db.execute("UPDATE local_attention SET acknowledged=unixepoch() WHERE number=? AND kind='delivery' AND acknowledged IS NULL",(number,))
        if self.db.execute(
            "SELECT 1 FROM local_messages WHERE number=? AND state IN ('sending','uncertain')",
            (number,),
        ).fetchone():
            raise TaskConflict("Já existe envio em andamento ou incerto. Confira o histórico.")
        self.db.execute("UPDATE local_messages SET state='cancelled',processed=unixepoch() WHERE number=? AND state='queued'",(number,))
        mode = "test_sales" if commercial else "test"
        self.db.execute("UPDATE local_chats SET state=?,questions=0,authorized_at=unixepoch() WHERE number=?", (mode,number))
        self.db.execute("DELETE FROM local_sales WHERE number=?", (number,))
        self.db.execute("DELETE FROM local_briefs WHERE number=?", (number,))
        if commercial:
            if from_phone:
                self.db.execute("INSERT INTO local_sales(number,phase,reason) VALUES(?,'awaiting_start',?)",
                                (number, "LEADFLOW TESTE " + secrets.token_hex(6).upper()))
                return
            self.db.execute("INSERT INTO local_sales(number) VALUES(?)",(number,))
        self.put(number, "test", TEST_GREETING if commercial else
                 "Teste de conexão do LeadFlow. Responda para conferir o recebimento.")

    def test_watch(self):
        row = self.db.execute("""SELECT c.number,c.authorized_at,
            CASE WHEN s.phase='awaiting_start' THEN s.reason ELSE NULL END AS challenge
            FROM local_chats c LEFT JOIN local_sales s USING(number)
            WHERE c.owner=? AND c.lead_key IS NULL AND c.state IN ('test','test_sales')""",
                              (self.owner,)).fetchone()
        return dict(row) if row else None

    def test_error(self, number, reason):
        self.db.execute("""INSERT INTO local_sales(number,phase,reason) VALUES(?,'send_error',?)
            ON CONFLICT(number) DO UPDATE SET phase=CASE WHEN local_sales.phase='closed' THEN 'closed' ELSE 'send_error' END,reason=excluded.reason""", (number, reason))

    def lab_note(self, number, message):
        self.db.execute("""UPDATE local_sales SET reason=? WHERE number=?
            AND phase NOT IN ('awaiting_start','closed','send_error')
            AND number IN (SELECT number FROM local_chats WHERE owner=? AND lead_key IS NULL)""",
            (message, number, self.owner))

    def stop(self, number, state="human"):
        self.db.execute(
            "UPDATE local_chats SET state=? WHERE number=? AND owner=? AND state!='blocked'",
            (state, number, self.owner),
        )
        self.db.execute(
            """UPDATE local_messages SET state='cancelled' WHERE number=? AND state='queued'
            AND number IN (SELECT number FROM local_chats WHERE owner=?)""",
            (number, self.owner),
        )

    def lookup_failed(self, job, reason):
        # The connector returns a 422 BEFORE permit/dispatch. Nothing was sent.
        # An identity mismatch is never retried automatically.
        number=job["number"]
        current=self.db.execute("SELECT state FROM local_messages WHERE id=?",(job["id"],)).fetchone()
        chat=self.db.execute("SELECT * FROM local_chats WHERE number=? AND owner=?",(number,self.owner)).fetchone()
        if not current or current[0]!="sending":
            return
        if not chat or chat["state"] not in ("active","test_sales","test"):
            self.db.execute("UPDATE local_messages SET state='cancelled',processed=unixepoch() WHERE id=?",(job["id"],))
            return
        previous=self.db.execute("SELECT attempts FROM local_lookup_attempts WHERE job=?",(job["id"],)).fetchone()
        attempts=(previous[0] if previous else 0)+1
        reason=reason if reason in ("lookup_failed","not_registered","identity_mismatch") else "identity_mismatch"
        retry=bool(job["lead_key"] and reason!="identity_mismatch" and attempts<3 and self.valid(chat))
        self.db.execute("""INSERT INTO local_lookup_attempts VALUES(?,?,?,?)
            ON CONFLICT(job) DO UPDATE SET attempts=excluded.attempts,next_at=excluded.next_at,reason=excluded.reason""",
            (job["id"],attempts,int(time.time())+(30 if attempts==1 else 90) if retry else 0,reason))
        # An authorized chat may receive a real reply while a failed initial
        # lookup was in progress. Do not send that initial greeting later.
        if job["kind"]=="initial" and job["lead_key"] and self.valid(chat):
            replies=self.db.execute("SELECT * FROM local_messages WHERE number=? AND state='deferred' ORDER BY id",(number,)).fetchall()
            if replies:
                self.db.execute("UPDATE local_messages SET state='cancelled',processed=unixepoch() WHERE id=?",(job["id"],))
                for reply in replies:
                    self.db.execute("UPDATE local_messages SET state='received' WHERE id=?",(reply["id"],))
                    latest=self.db.execute("SELECT * FROM local_chats WHERE number=?",(number,)).fetchone()
                    if latest["state"]=="active" and received_time(reply["created"]) is not None:
                        self.process_reply(latest,reply["body"],reply["provider_id"],reply["created"])
                return
        if retry:
            self.db.execute("UPDATE local_messages SET state='queued' WHERE id=?",(job["id"],))
            return
        reason_text={"identity_mismatch":"O WhatsApp retornou uma identificação diferente do número cadastrado.",
                     "lookup_failed":"A consulta ao WhatsApp não pôde ser concluída.",
                     "not_registered":"O WhatsApp não confirmou o destinatário."}[reason]
        attention.record(self.db,number,"lookup",job["id"],reason_text+" Nenhum envio realizado. Confira o chat e devolva o atendimento se já houver contato.")
        self.db.execute("UPDATE local_attention SET acknowledged=NULL,created=unixepoch() WHERE number=? AND kind='lookup' AND source=?",(number,str(job["id"])))
        self.stop(number,"lookup_hold" if job["lead_key"] and reason!="identity_mismatch" else "human")
        self.db.execute("UPDATE local_messages SET state='cancelled',processed=unixepoch() WHERE id=?",(job["id"],))
        if not job["lead_key"]:
            self.test_error(number,reason_text+" Nenhum envio realizado. Use Iniciar pelo outro celular para confirmar o contato.")
        else:
            self.ops.record_event(job["lead_key"],"local_unreachable",{"reason":reason_text,"attempts":attempts},stamp(self.tasks.clock()))

    def enroll(self, number, body, mid, at):
        """A fresh, explicit customer inquiry is not an outbound research lead."""
        at = received_time(at)
        if (at is None or not commercial_request(body) or
                not re.fullmatch(r"[1-9][0-9]{9,14}", number) or same_brazil_phone(number,self.owner)):
            return
        if self.db.execute("SELECT 1 FROM local_messages WHERE provider_id=?", (mid,)).fetchone():
            return
        # Never replace a linked/paused/blocked account or infer a different number.
        if any(same_brazil_phone(number,r[0]) for r in self.db.execute("SELECT number FROM local_chats UNION SELECT recipient FROM whatsapp_threads")):
            return
        matches=[]
        for row in self.db.execute("SELECT lead_key,payload_json FROM leads"):
            payload=json.loads(row["payload_json"])
            route=resolve_contact_route({"location":{"country":payload.get("country")},
                  "contact":{"phone":payload.get("phone"),"socials":payload.get("socials") or []}})
            if route.whatsapp_number and same_brazil_phone(route.whatsapp_number,number):
                if route.whatsapp_number!=number: return # ambiguous legacy representation, never guess
                matches.append(row["lead_key"])
        if len(matches)>1:
            return
        now=stamp(self.tasks.clock())
        if matches:
            key=matches[0]
            lead=self.tasks.leads.get_lead(key)
            if self.ops.row(key) or lead["lifecycle"]["status"] in ARCHIVED | {"won"}:
                return
        else:
            from uuid import uuid4
            from ..models import Lead
            key="lead:"+uuid4().hex
            provisional=Lead("Contato recebido pelo WhatsApp",country="",phone="+"+number,
                             socials=["https://wa.me/"+number],source_provider="whatsapp_inbound")
            payload={**provisional.to_dict(),"segment":None}
            self.db.execute("""INSERT INTO leads(lead_key,name,phone,source_provider,payload_json,lifecycle_note)
                VALUES(?,?,?,?,?,?)""",(key,provisional.name,provisional.phone,provisional.source_provider,
                    json.dumps(payload,ensure_ascii=False),"Pedido comercial recebido; empresa e site ainda não verificados"))
            lead=self.tasks.leads.get_lead(key)
        # No artificial search run, no "site absent" evidence, no first-contact
        # reservation or initial greeting. Record the real inbound reference.
        reference="Pedido recebido pelo WhatsApp · "+mid
        self.db.execute("""INSERT INTO commercial_orders(lead_key,revision,channel,permission_reference,website_review,
             contact_state,payment_state,created_at,updated_at) VALUES(?,1,'whatsapp',?,'unknown','contacted','none',?,?)""",
             (key,reference,now,now))
        self.ops.record_event(key,"inbound_request",{"provider_id":mid,"source":"whatsapp_local"},now)
        WhatsAppStore(self.tasks,WhatsAppConfig(phone_id="local:"+self.owner)).bind(lead,"web")
        self.db.execute("INSERT INTO local_chats VALUES(?,?,?,'active',0,?)",(number,self.owner,key,at))
        self.db.execute("""INSERT INTO local_messages(number,kind,body,state,created,provider_id)
            VALUES(?,'in',?,'received',?,?)""",(number,body,at,mid))
        chat=self.db.execute("SELECT * FROM local_chats WHERE number=?",(number,)).fetchone()
        self.ops.receive_reply(lead,self.ops.row(key),body,now)
        # Even if paused, retain the genuine request for later processing; the
        # ordinary dispatch guard prevents any send until explicitly resumed.
        local_sales.respond(self,chat,body,mid,at)

    def accept_offer(self, chat, at, mid, services):
        key = chat["lead_key"]
        offer = self.db.execute(
            """SELECT body,processed FROM local_messages WHERE number=?
            AND kind='initial' AND state='sent'""",
            (chat["number"],),
        ).fetchone()
        if (
            not offer
            or not offer["processed"]
            or at < offer["processed"]
            or at > time.time() + 60
            or "ACEITO SITE 99 | PUBLICAR |" not in offer["body"]
            or self.tasks.leads.get_proposal(key)
        ):
            return self.stop(chat["number"])
        # Old offers used to authorize a public deployment before payment.
        # Keep their explicit acceptance, but use the current human handoff.
        number = chat["number"]
        self.db.execute("INSERT OR IGNORE INTO local_sales(number) VALUES(?)", (number,))
        attention.record(self.db, number, "purchase", mid,
                         "Aceite de oferta anterior. Assuma o fechamento; publicação automática desativada.",
                         services)
        return local_sales.handoff(self, chat, ACCEPT + services, mid, services)

    def receive(self, number, body, mid, at):
        chat = self.db.execute(
            "SELECT * FROM local_chats WHERE number=? AND owner=?", (number, self.owner)
        ).fetchone()
        if not chat:
            return self.enroll(number, body, mid, at)
        if chat["state"] in ("human", "blocked") and not refusal(body):
            return
        if at < chat["authorized_at"]:
            if chat["state"] == "test_sales" and at >= chat["authorized_at"] - MAX_FUTURE_SKEW:
                self.lab_note(number, "Mensagem com horário anterior ao início do teste. Sincronize o relógio do PC/celular e envie novamente.")
            return
        normalized_at = received_time(at)
        # Keep the provider's time only for rejected events. Valid future
        # timestamps are capped at the local receipt clock, not carried into
        # the 24-hour response window or compared with the PC's send clock.
        stored_at = normalized_at if normalized_at is not None else at
        start = None
        if chat["state"] == "test_sales":
            start = self.db.execute("SELECT reason FROM local_sales WHERE number=? AND phase='awaiting_start'", (number,)).fetchone()
            if start and not refusal(body) and (body.strip() != start[0] or normalized_at is None):
                return
        ignored = normalized_at is None and not refusal(body)
        if (
            not self.db.execute(
                """INSERT OR IGNORE INTO local_messages(number,kind,body,state,created,provider_id)
            VALUES(?,?,?,?,?,?)""",
                (number, "ignored" if ignored else "in", body, "ignored_clock" if ignored else "received", stored_at, mid),
            ).rowcount
            or chat["state"] == "blocked"
        ):
            return
        key = chat["lead_key"]
        if refusal(body):
            self.stop(number, "blocked")
            self.db.execute(
                "DELETE FROM local_permissions WHERE number=? AND owner=?",
                (number, self.owner),
            )
            self.db.execute(
                "UPDATE managed_sites SET state='revoked',note='Cliente retirou autorização' WHERE lead_key=? AND state!='verified'",
                (key,),
            )
            if key:
                now = stamp(self.tasks.clock())
                self.db.execute(
                    "UPDATE commercial_orders SET contact_state='opted_out',revision=revision+1,updated_at=? WHERE lead_key=?",
                    (now, key),
                )
                self.ops.record_event(key, "stop", {"text": body}, now)
                self.tasks.leads._write_lifecycle(
                    key, "ignored", "Recusa pelo WhatsApp local", now
                )
            return
        if normalized_at is None:
            if chat["state"] == "test_sales":
                self.lab_note(number, "Mensagem recebida, mas seu horário está fora da janela válida. Sincronize data e hora do PC/celular e envie uma nova pergunta.")
            return
        at = normalized_at
        recovered=False
        if chat["state"]=="lookup_hold":
            # Only the dedicated automatic lookup hold can be released by a
            # real inbound message. Explicit human takeovers remain paused.
            candidate={**dict(chat),"state":"active"}
            order=self.ops.row(chat["lead_key"])
            if (not self.valid(candidate) or not order or
                (order["permission_reference"].startswith("Registro externo · ") and
                 not self.db.execute("SELECT 1 FROM local_permissions WHERE owner=? AND number=? AND expires>unixepoch()",(self.owner,number)).fetchone()) or
                self.db.execute("SELECT 1 FROM local_messages WHERE number=? AND state IN ('uncertain','sending')",(number,)).fetchone()):
                return
            self.db.execute("UPDATE local_chats SET state='active' WHERE number=? AND state='lookup_hold'",(number,))
            self.db.execute("UPDATE local_sales SET phase='talk' WHERE number=? AND phase='render' AND NOT EXISTS(SELECT 1 FROM local_messages WHERE number=? AND kind='preview' AND state IN ('queued','sending'))",(number,number))
            self.db.execute("UPDATE local_attention SET acknowledged=unixepoch() WHERE number=? AND kind='lookup'",(number,))
            self.ops.record_event(chat["lead_key"],"local_recovered",{"mode":"inbound_verified","provider_id":mid},stamp(self.tasks.clock()))
            chat=candidate
            recovered=True
        if chat["state"] == "test_sales":
            if start:
                self.db.execute("UPDATE local_sales SET phase='talk',reason='' WHERE number=?", (number,))
                self.put(number, "test", TEST_GREETING)
                return
            self.lab_note(number, "")
            incoming = self.db.execute("SELECT id FROM local_messages WHERE provider_id=?", (mid,)).fetchone()[0]
            local_sales.respond(self, chat, body, mid, at)
            if not self.db.execute("SELECT 1 FROM local_messages WHERE number=? AND id>? AND kind!='in'", (number, incoming)).fetchone():
                current = self.db.execute("SELECT c.state,s.phase FROM local_chats c JOIN local_sales s USING(number) WHERE c.number=?", (number,)).fetchone()
                if current and current["state"] == "human":
                    self.lab_note(number, "Atendimento transferido para a equipe. Inicie novo teste para retomar.")
                elif current and current["phase"] == "waiting":
                    self.lab_note(number, "Pedido de adiamento reconhecido. O agente aguarda sua próxima mensagem.")
                elif current and current["phase"] != "closed":
                    self.lab_note(number, "Mensagem recebida sem resposta gerada. Envie uma nova pergunta de teste.")
            return
        if chat["state"] != "active":
            return
        if self.ops.row(key)["contact_state"] == "approved" and not recovered:
            if self.db.execute("SELECT 1 FROM local_messages WHERE number=? AND kind='initial' AND state='sending'", (number,)).fetchone():
                self.db.execute("UPDATE local_messages SET state='deferred' WHERE provider_id=?", (mid,))
                return
            # A real inbound message on the authorized number supersedes a
            # known-unsent initial attempt waiting for a directory retry.
            pending=self.db.execute("""SELECT m.id FROM local_messages m JOIN local_lookup_attempts r ON r.job=m.id
                WHERE m.number=? AND m.kind='initial' AND m.state='queued'""",(number,)).fetchone()
            if not pending or not self.valid(chat):
                return self.stop(number)
            self.db.execute("UPDATE local_messages SET state='cancelled',processed=unixepoch() WHERE id=?",(pending[0],))
        self.process_reply(chat, body, mid, at)

    def process_reply(self, chat, body, mid, at):
        number, key = chat["number"], chat["lead_key"]
        if not self.valid(chat):
            return self.stop(number)
        self.ops.receive_reply(
            self.tasks.leads.get_lead(key),
            self.ops.row(key),
            body,
            stamp(self.tasks.clock()),
        )
        acceptance = re.fullmatch(
            r"ACEITO SITE 99 *[|] *PUBLICAR *[|] *([^|\n]+)", body.strip(), re.I
        )
        if (
            acceptance
            and not self.db.execute("SELECT 1 FROM local_voice WHERE provider_id=? AND state='transcribed'",(mid,)).fetchone()
            and self.db.execute(
                "SELECT 1 FROM local_messages WHERE number=? AND kind='initial' AND instr(body,?)>0",
                (number, ACCEPT),
            ).fetchone()
        ):
            return self.accept_offer(chat, at, mid, acceptance[1].strip())
        if body.strip().casefold() in INVITES:
            return
        local_sales.respond(self, chat, body, mid, at)

    def valid(self, chat):
        if chat["state"] in ("test", "test_sales"):
            return chat["lead_key"] is None and chat["owner"] == self.owner and chat["number"] != self.owner
        key = chat["lead_key"]
        lead = self.tasks.leads.get_lead(key)
        order = self.ops.row(key)
        return (
            chat["state"] == "active"
            and order is not None
            and lead is not None
            and order["contact_state"] in {"approved", "contacted", "interested"}
            and order["payment_state"] == "none"
            and lead["lifecycle"]["status"] not in ARCHIVED
            and resolve_contact_route(lead).whatsapp_number == chat["number"]
            and self.db.execute(
                "SELECT 1 FROM whatsapp_threads WHERE lead_key=? AND paused=0", (key,)
            ).fetchone()
        )

    def eligible(self, job, reserved=False, *, production=False):
        if job["kind"]=="preview_link":
            return False
        if job["lead_key"] is None:
            if self.tasks.agency_paused() or not self.valid(job):
                return False
            if job["kind"] == "test":
                return True
            if job["state"] != "test_sales" or job["kind"] not in {"reply","assist","preview","follow","preview_link"}:
                return False
            return bool(job["created"] > time.time()-86400 and self.db.execute(
                "SELECT 1 FROM local_messages WHERE number=? AND kind='in' AND created>=? AND created>unixepoch()-86400",
                (job["number"],job["authorized_at"])).fetchone())
        u = self.usage()
        if (
            self.tasks.agency_paused()
            or (not production and u["next"] > time.time())
            or not hours(datetime.now())
            or not self.valid(job)
        ):
            return False
        if job["kind"] == "initial":
            if (
                self.ops.row(job["lead_key"])["permission_reference"].startswith(
                    "Registro externo · "
                )
                and not self.db.execute(
                    "SELECT 1 FROM local_permissions WHERE number=? AND owner=? AND expires>unixepoch()",
                    (job["number"], self.owner),
                ).fetchone()
            ):
                return False
            if (
                self.ops.row(job["lead_key"])["permission_reference"].startswith(
                    "Pedido recebido pelo WhatsApp"
                )
                and job["created"] <= time.time() - 86400
            ):
                return False
            return (
                u["sent"] + u["reserved"] - int(reserved) < u["limit"]
                and self.ops.row(job["lead_key"])["contact_state"] == "approved"
                and self.ops.checked_for_manual_chat(
                    self.tasks.leads.get_lead(job["lead_key"])
                )
                and self.db.execute(
                    """SELECT 1 FROM agency_candidates a JOIN agency_cycles c ON c.id=a.cycle_id
                    JOIN agency_missions m ON m.id=c.mission_id JOIN contact_queue q ON q.lead_key=a.lead_key
                    WHERE a.lead_key=? AND m.state='active' AND q.status='queued'""",
                    (job["lead_key"],),
                ).fetchone()
                is not None
            )
        return job["kind"] == "test" or (
            job["created"] > time.time() - 86400
            and self.db.execute(
                "SELECT 1 FROM local_messages WHERE number=? AND kind='in' AND created>unixepoch()-86400",
                (job["number"],),
            ).fetchone()
            is not None
        )

    def claim(self, job_id=None, *, skip_preview=False, production=False):
        rows = self.db.execute(
            """SELECT m.id,m.body,m.kind,m.created,c.* FROM local_messages m JOIN local_chats c
            ON c.number=m.number WHERE c.owner=? AND m.state=? AND (? IS NULL OR m.id=?)
            ORDER BY m.kind='initial',m.id""",
            (self.owner, "sending" if job_id else "queued", job_id, job_id),
        )
        for job in rows:
            if (not job_id and skip_preview and job["kind"]=="preview") or (production and job["kind"]!="preview"):
                continue
            if not job_id and self.db.execute("SELECT 1 FROM local_lookup_attempts WHERE job=? AND next_at>unixepoch()",(job["id"],)).fetchone():
                continue
            if not job_id and job["kind"]=="preview":
                quality=self.db.execute("SELECT state,retry_at FROM local_preview_quality WHERE job=?",(job["id"],)).fetchone()
                if quality and (quality["state"]=="rejected" or quality["retry_at"]>time.time()):
                    continue
            if (
                job["kind"] in {"reply", "follow", "preview", "assist", "preview_link"}
                and not job_id
                and not self.db.execute(
                    "SELECT 1 FROM local_messages WHERE number=? AND kind='in' AND created>unixepoch()-86400",
                    (job["number"],),
                ).fetchone()
            ):
                self.db.execute(
                    "UPDATE local_messages SET state='cancelled' WHERE id=?",
                    (job["id"],),
                )
                continue
            if not self.eligible(job, job_id is not None, production=production):
                continue
            if not job_id:
                self.db.execute(
                    "UPDATE local_messages SET state='sending' WHERE id=?", (job["id"],)
                )
            return dict(job)

    def finish(self, job, mid):
        if job["lead_key"]:
            self.db.execute("UPDATE local_guard SET next_at=unixepoch()+?", (60 + secrets.randbelow(121),))
        self.db.execute(
            "UPDATE local_messages SET state=?,provider_id=?,processed=unixepoch() WHERE id=?",
            ("sent" if mid else "uncertain", mid, job["id"]),
        )
        key = job["lead_key"]
        if not mid:
            attention.record(self.db,job["number"],"delivery",job["id"],"Entrega incerta. Confira no WhatsApp; nenhum reenvio automático.",job["body"])
            if not key:
                self.test_error(job["number"], "Entrega incerta: confira no outro celular. Nenhum reenvio automático.")
            self.db.execute("UPDATE local_messages SET state='received' WHERE number=? AND state='deferred'", (job["number"],))
            return self.stop(job["number"])
        if job["kind"] == "preview" and not key:
            self.db.execute("UPDATE local_sales SET phase='preview' WHERE number=? AND phase='render'", (job["number"],))
        if key:
            now = stamp(self.tasks.clock())
            self.db.execute(
                "UPDATE local_chats SET questions=questions+1 WHERE number=?",
                (job["number"],),
            )
            if job["kind"] == "preview":
                self.db.execute(
                    "UPDATE local_sales SET phase='preview' WHERE number=? AND phase='render'",
                    (job["number"],),
                )
            if job["kind"] == "initial":
                if self.db.execute(
                    """UPDATE commercial_orders SET contact_state='contacted',revision=revision+1,
                    updated_at=? WHERE lead_key=? AND contact_state='approved'""",
                    (now, key),
                ).rowcount:
                    self.ops._record_contact(
                        self.tasks.leads.get_lead(key),
                        "contact",
                        "whatsapp",
                        "sent",
                        now,
                        "contacted",
                    )
            self.ops.record_event(
                key,
                "sent" if job["kind"] == "initial" else "outgoing",
                dict(text=job["body"], provider_id=mid),
                now,
            )
            if job["kind"] == "initial":
                # An immediate answer can arrive while the connector is returning its receipt.
                # Replay it only once after recording the successful initial message.
                for reply in self.db.execute("SELECT * FROM local_messages WHERE number=? AND state='deferred' ORDER BY id", (job["number"],)).fetchall():
                    self.db.execute("UPDATE local_messages SET state='received' WHERE id=?", (reply["id"],))
                    chat = self.db.execute("SELECT * FROM local_chats WHERE number=?", (job["number"],)).fetchone()
                    if chat and chat["state"] == "active":
                        self.process_reply(chat, reply["body"], reply["provider_id"], reply["created"])
