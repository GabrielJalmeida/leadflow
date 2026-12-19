"""Deterministic conversation simulation using the local offer catalog."""
import re
import unicodedata

from .model import CATALOG
from .store import TaskConflict, TaskMissing, stamp


STOPPED = {"declined", "opted_out"}
HISTORY_LIMIT = 60

# Explicit patterns only. Uncertain replies require operator interpretation.
RULES = (
    ("opt_out", r"\b(?:pare de (?:me )?(?:enviar|mandar|contatar)|nao (?:me )?(?:mande|envie|contate|chame|ligue)|nao (?:entre em contato|quero (?:mais )?(?:receber|ser contatad[oa]))|remova meu (?:numero|contato)|sair da lista|descadastrar|opt[ -]?out|stop|bloque(?:ar|ie))\b"),
    ("decline", r"\b(?:sem interesse|nao tenho interesse|nao estou interessad[oa]|nao quero|nao (?:me )?interessa|nao precisamos|ja (?:tenho|temos) (?:um )?site)\b"),
    ("review", r"\b(?:promete|garante|prazo|entrega|hoje|amanha|hospedagem|dominio|seo|alteracoes|cancelamento|contrato|boleto|pix|cartao|garantia|loja|e-?commerce|sistema|desconto|parcelamento|fatura|exclusiv[oa])\b"),
    ("later", r"\b(?:agora nao|outra hora|mais tarde|depois|vou pensar|outro momento|talvez)\b"),
    ("objection", r"\b(?:muito caro|car[oa] demais|(?:ta|esta) car[oa]|achei car[oa]|sem orcamento|nao cabe no orcamento)\b"),
    ("price", r"\b(?:precos?|valores?|quanto (?:custa|fica|cobra|e)|mensalidade)\b"),
    ("interest", r"\b(?:tenho interesse|estou interessad[oa]|quero saber mais|quero (?:um |uma )?(?:site|landing page|proposta|orcamento)|pode (?:me )?(?:explicar|mostrar|enviar (?:uma )?proposta))\b"),
)


def classify(message):
    normalized = unicodedata.normalize("NFKD", message.casefold())
    normalized = "".join(letter for letter in normalized if not unicodedata.combining(letter))
    normalized = " ".join(normalized.split())
    if re.fullmatch(r"(?:pare|parar|sair|remover|remova|nao quero)[.!? ]*", normalized):
        return "opt_out"
    for intent, pattern in RULES:
        if re.search(pattern, normalized):
            return intent
    return "review"


def _brl(amount_minor):
    whole, cents = divmod(amount_minor, 100)
    return f"R$ {whole},{cents:02d}"


def offer_terms():
    return f"{_brl(CATALOG['creation_minor'])} pela criação e {_brl(CATALOG['monthly_minor'])} por mês"


def reply_draft(intent, state):
    if intent == "opt_out":
        return "opted_out", None
    if intent == "decline":
        return "declined", None
    if intent == "later":
        return "deferred", None
    if intent == "review":
        return "review", None
    if intent == "interest":
        return "interested", "Para entender se um site atende ao seu negócio, qual é o objetivo principal do site?"
    if intent == "price":
        return state, f"A oferta inicial de site é de {offer_terms()}. Posso entender o que você precisa para avaliar se a proposta faz sentido?"
    if intent == "objection":
        return state, "Entendo. Se quiser, posso explicar a proposta para você avaliar com calma se atende ao que precisa."
    return state, None


class ConversationStore:
    def __init__(self, tasks):
        self.tasks = tasks
        self.conn = tasks.conn

    def _check_lead(self, lead_key):
        if not self.conn.execute("SELECT 1 FROM leads WHERE lead_key=?", (lead_key,)).fetchone():
            raise TaskMissing("Lead não encontrado.")

    def view(self, lead_key):
        self._check_lead(lead_key)
        rows = self.conn.execute(
            "SELECT id,action,incoming,intent,draft,state,created_at "
            "FROM simulated_conversation_entries WHERE lead_key=? ORDER BY id DESC LIMIT ?",
            (lead_key, HISTORY_LIMIT + 1),
        ).fetchall()
        return {
            "state": rows[0]["state"] if rows else "open",
            "revision": rows[0]["id"] if rows else 0,
            "entries": [dict(row) for row in reversed(rows[:HISTORY_LIMIT])],
            "has_older_entries": len(rows) > HISTORY_LIMIT,
        }

    def record(self, lead_key, request_id, revision, action, incoming=None):
        with self.tasks.transaction():
            self._check_lead(lead_key)
            prior = self.conn.execute(
                "SELECT action,incoming FROM simulated_conversation_entries WHERE lead_key=? AND request_id=?",
                (lead_key, request_id),
            ).fetchone()
            if prior:
                if (prior["action"], prior["incoming"]) != (action, incoming):
                    raise TaskConflict("Identificador já usado por outra ação nesta conversa.")
                return self.view(lead_key)

            current = self.conn.execute(
                "SELECT id,state FROM simulated_conversation_entries WHERE lead_key=? ORDER BY id DESC LIMIT 1",
                (lead_key,),
            ).fetchone()
            if revision != (current["id"] if current else 0):
                raise TaskConflict("A conversa mudou em outra janela. Atualize o histórico antes de continuar.")
            state = current["state"] if current else "open"
            if state in STOPPED:
                raise TaskConflict("A conversa foi encerrada e está bloqueada para novas ações simuladas.")

            intent = None
            if action == "reply":
                intent = classify(incoming)
                state, draft = reply_draft(intent, state)
            elif state == "interested":
                if action == "proposal":
                    draft = (
                        f"Proposta preliminar de site: {offer_terms()}. "
                        "Escopo, condições e prazo precisam ser confirmados antes da contratação."
                    )
                else:
                    draft = "Olá! Você gostaria de continuar conversando sobre o site para o seu negócio?"
            else:
                raise TaskConflict("Proposta e follow-up exigem interesse registrado e conversa disponível.")

            self.conn.execute(
                "INSERT INTO simulated_conversation_entries(lead_key,request_id,action,incoming,intent,draft,state,created_at) "
                "VALUES(?,?,?,?,?,?,?,?)",
                (lead_key, request_id, action, incoming, intent, draft, state, stamp(self.tasks.clock())),
            )
            return self.view(lead_key)
