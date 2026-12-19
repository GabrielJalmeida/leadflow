"""Deliver WhatsApp work through the official Cloud API after local authorization."""
from contextlib import closing
from .wa_connection import WhatsAppConfig, lock
from . import wa_agent, projects
from .conversation import classify
import json
import logging
import re
import sqlite3
import threading
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from ..contact import resolve_contact_route
from ..config import Settings
from .operations import ARCHIVED, CLOSED, OperationsStore
from .store import TaskConflict, TaskStore, stamp

log = logging.getLogger(__name__)
IMAGE_LIMIT = 5 * 1024 * 1024
WINDOW = 23 * 60 * 60


def graph_call(config, path, body, content_type):
    url = f"https://graph.facebook.com/{config.version}/{config.phone_id}/{path}"
    headers = {"Authorization": f"Bearer {config.token}", "Content-Type": content_type}
    with urlopen(Request(url, data=body, headers=headers, method="POST"), timeout=10) as response:
        return json.load(response)


def deliver(config, job):
    payload = json.loads(job["payload_json"])
    message = {"messaging_product": "whatsapp", "to": job["recipient"]}
    if job["kind"] == "flyer":
        boundary = "leadflow-" + uuid4().hex
        head = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"messaging_product\"\r\n\r\nwhatsapp\r\n"
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"flyer\"\r\n"
                f"Content-Type: {job['flyer_type']}\r\n\r\n").encode()
        uploaded = graph_call(config, "media", head + job["flyer"] + f"\r\n--{boundary}--\r\n".encode(),
                              f"multipart/form-data; boundary={boundary}")
        message.update(type="template", template={
            "name": payload["name"], "language": {"code": payload["language"]},
            "components": [{"type": "header", "parameters": [{"type": "image", "image": {"id": uploaded["id"]}}]}],
        })
    else:
        message.update(type="text", text={"body": payload["text"]})
    result = graph_call(config, "messages", json.dumps(message).encode(), "application/json")
    return result["messages"][0]["id"]


class WhatsAppStore:
    def __init__(self, tasks, config):
        self.tasks = tasks
        self.conn = tasks.conn
        self.config = config
        self.operations = OperationsStore(tasks)

    def settings(self):
        row = self.conn.execute(
            "SELECT enabled, offer, template_name, template_language, flyer IS NOT NULL AS has_flyer FROM whatsapp_preferences"
        ).fetchone()
        return {**dict(row), "enabled": bool(row["enabled"]), "has_flyer": bool(row["has_flyer"]),
                "configured": self.config.configured}

    def flyer(self):
        return self.conn.execute("SELECT flyer,flyer_type FROM whatsapp_preferences").fetchone()

    def save_settings(self, enabled, offer, template_name, template_language):
        if enabled and (not self.config.configured or not offer):
            raise TaskConflict("Configure a integração e cadastre a oferta para ativar as respostas automáticas.")
        with self.tasks.transaction():
            previous_offer = self.settings()["offer"]
            self.conn.execute(
                "UPDATE whatsapp_preferences SET enabled=?,offer=?,template_name=?,template_language=?",
                (enabled, offer, template_name, template_language),
            )
            if not enabled or previous_offer != offer:
                self.conn.execute("UPDATE whatsapp_threads SET notice='Revisar conversa',paused=1 WHERE notice='Analisando mensagem'")
                self.conn.execute("UPDATE whatsapp_outbox SET state='cancelled' WHERE state='queued' AND kind='reply'")
        return self.settings()

    def save_flyer(self, flyer, mime):
        with self.tasks.transaction():
            self.conn.execute("UPDATE whatsapp_preferences SET flyer=?,flyer_type=?", (flyer, mime))

    def bind(self, lead, method=None):
        key = lead["lead_key"]
        recipient = resolve_contact_route(lead).whatsapp_number
        if not recipient:
            raise TaskConflict("Este lead precisa de um número válido para conectar o atendimento.")
        thread = self.thread(key)
        if thread:
            if thread["phone_id"] != self.config.phone_id or thread["recipient"] != recipient:
                raise TaskConflict("O número mudou após vincular a conversa. Revise o vínculo antes de enviar.")
            if method and thread["first_method"] not in {None, method}:
                raise TaskConflict("O primeiro contato deste lead já foi preparado pelo outro modo. Confira a conversa.")
            if method and not thread["first_method"]:
                self.conn.execute("UPDATE whatsapp_threads SET first_method=? WHERE lead_key=?", (method, key))
            return
        try:
            self.conn.execute("INSERT INTO whatsapp_threads(lead_key,phone_id,recipient,first_method) VALUES(?,?,?,?)",
                              (key, self.config.phone_id, recipient, method))
        except sqlite3.IntegrityError:
            raise TaskConflict("Este número já pertence a outra conversa no LeadFlow.") from None

    def thread(self, key):
        return self.conn.execute("SELECT * FROM whatsapp_threads WHERE lead_key=?", (key,)).fetchone()

    def status(self, key):
        thread = self.thread(key)
        latest = self.conn.execute("SELECT state FROM whatsapp_outbox WHERE lead_key=? AND kind='flyer' ORDER BY id DESC LIMIT 1",
                                   (key,)).fetchone()
        settings = self.settings()
        return {"configured": settings["configured"], "enabled": settings["enabled"],
                "bound": bool(thread and thread["phone_id"] == self.config.phone_id), "paused": bool(thread and thread["paused"]),
                "notice": thread["notice"] if thread else None, "flyer_status": latest["state"] if latest else None}

    def toggle(self, key, paused):
        if not self.config.configured:
            raise TaskConflict("Configure o WhatsApp Business antes de vincular a conversa.")
        with self.tasks.transaction():
            lead = self.operations._lead(key)
            order = self.operations.require_active(key)
            if order["channel"] != "whatsapp" or lead["lifecycle"]["status"] in ARCHIVED | {'won'}:
                raise TaskConflict("A conversa precisa estar ativa no WhatsApp.")
            self.bind(lead)
            self.conn.execute("UPDATE whatsapp_threads SET paused=?,notice=NULL WHERE lead_key=?", (paused, key))
            if paused:
                self.cancel_replies(key)
        return self.status(key)

    def cancel_replies(self, key):
        self.conn.execute("UPDATE whatsapp_outbox SET state='cancelled' WHERE lead_key=? AND kind='reply' AND state='queued'",
                          (key,))

    def queue_flyer(self, key):
        if not self.config.configured:
            raise TaskConflict("Conecte o WhatsApp Business para enviar o panfleto pelo LeadFlow.")
        settings = self.settings()
        if not settings["template_name"]:
            raise TaskConflict("Informe o nome do modelo com imagem aprovado na Meta.")
        def queue(lead):
            if self.tasks.agency_paused():
                raise TaskConflict("Agentes pausados. Retome antes de enviar um panfleto.")
            self.bind(lead, "flyer")
            stored = self.flyer()
            if not stored["flyer"]:
                raise TaskConflict("Salve a imagem do panfleto nas Configurações.")
            now = int(self.tasks.clock().timestamp())
            self.conn.execute(
                "INSERT OR IGNORE INTO whatsapp_outbox(dedupe_key,lead_key,kind,payload_json,flyer,flyer_type,send_after,expires,state) "
                "VALUES(?,?,'flyer',?,?,?,?,?,'queued')",
                (f"flyer:{key}", key, json.dumps({"name": settings["template_name"], "language": settings["template_language"]}),
                 stored["flyer"], stored["flyer_type"], now, now + 300),
            )
        self.operations.start_whatsapp(key, on_start=queue)
        return self.status(key)

    def receive(self, items):
        with self.tasks.transaction():
            for msg in items:
                self._receive_message(msg)

    def _record_terms(self,identifier,terms,offer):
        self.conn.execute("""INSERT OR IGNORE INTO reply_terms(job,offer,text)
            SELECT id,?,? FROM whatsapp_outbox WHERE dedupe_key=?""",
            (terms['revision'] if terms else None,offer,f"in:{identifier}"))

    def _receive_message(self, msg):
        recipient, identifier, text, received = msg
        clock = self.tasks.clock()
        now = int(clock.timestamp())
        if received > now + 120 or now - received >= WINDOW:
            return
        thread = self.conn.execute("SELECT * FROM whatsapp_threads WHERE phone_id=? AND recipient=?",
                                   (self.config.phone_id, recipient)).fetchone()
        if not thread:
            return
        key = thread["lead_key"]
        lead, order = self.operations._lead(key), self.operations.row(key)
        if order["contact_state"] in CLOSED or lead["lifecycle"]["status"] in ARCHIVED | {'won'}:
            return
        if not self.conn.execute("INSERT OR IGNORE INTO whatsapp_inbox VALUES(?,?,?)",
                                 (identifier, key, received)).rowcount:
            return
        newest = self.conn.execute("SELECT MAX(received) FROM whatsapp_inbox WHERE lead_key=?", (key,)).fetchone()[0]
        if received < newest and classify(text) not in {"opt_out","decline"}:
            self.operations.record_event(key,"reply",{"text":text,"historical":True,"intent":"review"},stamp(clock))
            return
        intent = self.operations.receive_reply(lead, order, text, stamp(clock))
        if received < newest and intent not in {"opt_out", "decline"}:
            return
        self.cancel_replies(key)
        preferences = self.settings()
        if self.tasks.agency_paused():
            self.conn.execute("UPDATE whatsapp_threads SET paused=1,notice=? WHERE lead_key=?", ("Recebida durante a pausa · assumir conversa",key))
            return
        if not preferences["enabled"] or thread["paused"] or order["payment_state"] != "none" or intent in {"opt_out", "decline"}:
            return
        urgent = re.search(r"\b(atendente|humano|pessoa|pix|pagar|pagamento|fechar|contrato|prazo|desconto|hospedagem|garantia|entrega|boleto|cartão|parcelamento)\b", text.casefold())
        terms = projects.current_terms(self.conn,key,preferences["offer"])
        chosen = projects.memory(self.conn,key)["offer"]
        if chosen and (not terms or chosen != terms["revision"]):
            projects.handoff(self.conn,key,"Oferta diferente do projeto · revisar condições")
            return
        if urgent or text.startswith("Mensagem com mídia"):
            if re.search(r"\b(quero fechar|vou pagar|manda o pix|pode mandar o pix)\b", text.casefold()):
                current = self.operations._lead(key)["lifecycle"]
                if current["status"] in ("responded", "contacted"):
                    self.tasks.leads._write_lifecycle(key, "negotiating", current["note"], stamp(clock))
            notice = "Pagamento · conferir com cliente" if re.search(r"\b(pix|pagar|pagamento|fechar)\b", text.casefold()) else "Responder pessoalmente"
            self.conn.execute("UPDATE whatsapp_threads SET paused=1,notice=? WHERE lead_key=?", (notice, key))
            return
        contextual = bool(terms and terms["contextual"])
        if contextual and re.search(r"\b(?:faz por|aceita por|consegue por|hoje|amanhã|parcelar|mais barato|migração)\b",text,re.I):
            projects.handoff(self.conn,key,"Condição especial · conferir antes de responder")
            return
        if contextual and re.search(r"\b(?:ver como ficaria|ver (?:um |uma )?(?:prévia|protótipo|modelo))\b",text,re.I):
            self.conn.execute("UPDATE commercial_orders SET contact_state='interested' WHERE lead_key=?",(key,))
            self.operations.record_event(key,"interest",{"note":"Solicitou prévia"},stamp(clock))
            projects.handoff(self.conn,key,"Prévia solicitada · conferir briefing")
            return
        if contextual and re.search(r"quanto custa|qual (?:o )?(?:valor|preço)",text,re.I) and re.search(r"já tenho domínio",text,re.I):
            intent = "price"
        if wa_agent.preferences(self.conn)["ai"] and intent != "later" and not (contextual and intent=="price"):
            self.conn.execute("INSERT INTO whatsapp_outbox(dedupe_key,lead_key,kind,payload_json,send_after,expires,state) "
                              "VALUES(?,?,'reply',?,?,?,'queued')",
                              (f"in:{identifier}", key, json.dumps({"plan": True}), now + 3, received + WINDOW))
            self._record_terms(identifier,terms,preferences['offer'])
            self.conn.execute("UPDATE whatsapp_threads SET notice='Analisando mensagem' WHERE lead_key=?", (key,))
            return
        answer, notice = self.reply(intent, text, preferences["offer"])
        if contextual and (intent=="interest" or (intent=="review" and any(
                re.search(projects.PATTERNS[p],text,re.I) for p in ("goal","services","audience")) and "?" not in text)):
            answer = projects.next_question(self.conn,key)
            notice = None if answer else "Briefing coletado · revisar proposta"
        if answer:
            answer += "\n\nSe preferir falar com uma pessoa, responda ATENDENTE."
        self.conn.execute("UPDATE whatsapp_threads SET notice=?,paused=? WHERE lead_key=?", (notice, not answer, key))
        if not answer:
            return
        # Same approved response is never sent twice to the same lead.
        previous = self.conn.execute(
            "SELECT 1 FROM whatsapp_outbox WHERE lead_key=? AND kind='reply' AND payload_json=? "
            "AND state IN ('sending','sent','uncertain')", (key, json.dumps({"text": answer}, ensure_ascii=False)),
        ).fetchone()
        if previous:
            self.conn.execute("UPDATE whatsapp_threads SET paused=1,notice='Resposta repetida · assumir conversa' WHERE lead_key=?", (key,))
            return
        self.conn.execute(
            "INSERT INTO whatsapp_outbox(dedupe_key,lead_key,kind,payload_json,send_after,expires,state) "
            "VALUES(?,?,'reply',?,?,?,'queued')",
            (f"in:{identifier}", key, json.dumps({"text": answer}, ensure_ascii=False), now + 2, received + WINDOW),
        )

        self._record_terms(identifier,terms,preferences['offer'])

    @staticmethod
    def reply(intent, text, offer):
        if re.search(r"\b(atendente|humano|pessoa)\b", text.casefold()):
            return None, "Cliente pediu atendimento humano"
        if intent == "price":
            return offer, None
        if intent == "interest":
            return "Obrigado pelo interesse! Vou encaminhar sua conversa para prepararmos uma prévia para a sua empresa.", "Preparar conceito ou protótipo"
        if intent == "objection":
            return "Entendi. Vou encaminhar seu caso para avaliarmos as opções.", "Revisar a proposta"
        if intent == "later":
            return None, "Cliente pediu para retomar depois"
        if re.search(r"\b(pix|pagar|pagamento|fechar)\b", text.casefold()):
            return None, "Pagamento · conferir com cliente"
        return None, "Responder pessoalmente"

    def claim(self):
        now = int(self.tasks.clock().timestamp())
        with self.tasks.transaction():
            if self.tasks.agency_paused():
                return None
            for job in self.conn.execute("SELECT id,lead_key,kind FROM whatsapp_outbox WHERE state='sending' AND started<?",
                                         (now - 120,)):
                self._finish(job, "uncertain")
            self.conn.execute("UPDATE whatsapp_outbox SET state='cancelled',flyer=NULL WHERE state='queued' AND expires<=?", (now,))
            row = self.conn.execute(
                "SELECT q.*, t.recipient, t.phone_id FROM whatsapp_outbox q JOIN whatsapp_threads t USING(lead_key) "
                "JOIN commercial_orders o USING(lead_key) JOIN leads l USING(lead_key) CROSS JOIN whatsapp_preferences p "
                "WHERE q.state='queued' AND q.send_after<=? AND t.phone_id=? AND t.paused=0 "
                "AND o.contact_state NOT IN ('declined','opted_out') AND l.lifecycle_status NOT IN ('ignored','hidden','lost','won') "
                "AND ((q.kind='flyer' AND o.contact_state='approved') OR "
                "(q.kind='reply' AND p.enabled=1 AND o.payment_state='none')) ORDER BY q.id LIMIT 1",
                (now, self.config.phone_id),
            ).fetchone()
            if not row or json.loads(row['payload_json']).get('plan'):
                return None
            terms = self.conn.execute("SELECT text FROM reply_terms WHERE job=?",(row['id'],)).fetchone()
            if terms and terms[0]!=self.settings()['offer']:
                self.cancel_replies(row['lead_key'])
                projects.handoff(self.conn,row['lead_key'],"Oferta alterada · revisar")
                return None
            self.conn.execute("UPDATE whatsapp_outbox SET state='sending',started=? WHERE id=?", (now, row["id"]))
            return dict(row)

    def finish(self, job, state, provider_id=None):
        with self.tasks.transaction():
            self._finish(job, state, provider_id)

    def _finish(self, job, state, provider_id=None):
        if not self.conn.execute(
            "UPDATE whatsapp_outbox SET state=?,provider_id=?,flyer=NULL WHERE id=? AND state='sending'",
            (state, provider_id, job["id"]),
        ).rowcount:
            return
        key = job["lead_key"]
        now = stamp(self.tasks.clock())
        if state != "sent":
            self.conn.execute("UPDATE whatsapp_threads SET paused=1,notice='Conferir envio no WhatsApp' WHERE lead_key=?", (key,))
            return
        text = json.loads(job["payload_json"]).get("text", "Panfleto enviado pelo modelo aprovado.")
        terms = self.conn.execute("SELECT offer FROM reply_terms WHERE job=?",(job["id"],)).fetchone()
        payload = {"note":text,"provider_id":provider_id}
        if terms and terms[0]:
            payload["offer_version"] = terms[0]
        self.operations.record_event(key, "outgoing", payload, now)
        if job["kind"] == "flyer":
            lead = self.operations._lead(key)
            stage = "contacted" if lead["lifecycle"]["status"] in {"new", "queued", "accepted"} else None
            self.operations._record_contact(lead, "contact", "whatsapp", "sent", now, stage)
            self.conn.execute("UPDATE commercial_orders SET contact_state='contacted' WHERE lead_key=? AND contact_state='approved'", (key,))
        self.conn.execute("UPDATE commercial_orders SET revision=revision+1,updated_at=? WHERE lead_key=?", (now, key))


class WhatsAppWorker:
    def __init__(self):
        self.stop = threading.Event()
        self.thread = None

    def start(self, ready):
        self.stop.clear()
        def loop():
            while not self.stop.wait(1):
                try:
                    if ready():
                        config = WhatsAppConfig.load()
                        if config.configured:
                            self.run_once(Settings.load(), config, stopped=self.stop)
                except Exception:
                    log.warning("WhatsApp: ciclo local interrompido.")
        self.thread = threading.Thread(target=loop, daemon=True, name="leadflow-whatsapp")
        self.thread.start()

    @staticmethod
    def run_once(settings, config, sender=deliver, stopped=None):
        with closing(TaskStore(settings.db_path)) as tasks:
            store = WhatsAppStore(tasks, config)
            if tasks.agency_paused():
                return
            wa_agent.process(store, settings)
            with lock:
                if stopped and (stopped.is_set() or config != WhatsAppConfig.load()):
                    return
                job = store.claim()
            if not job:
                return
            state, provider_id = "uncertain", None
            try:
                provider_id = sender(config, job)
                state = "sent"
            except HTTPError as exc:
                if 400 <= exc.code < 500:
                    state = "failed"
                exc.close()
            except Exception:
                pass
            store.finish(job, state, provider_id)

    def shutdown(self):
        self.stop.set()
        if self.thread:
            self.thread.join(timeout=3)
