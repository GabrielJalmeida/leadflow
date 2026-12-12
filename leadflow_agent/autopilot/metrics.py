"""Private, local conversion metrics based on recorded LeadFlow events."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone


STAGES = (
    ("discoveries", "Empresas encontradas"),
    ("reviewed", "Leads revisados"),
    ("contacted", "Primeiros contatos registrados"),
    ("replied", "Respostas recebidas"),
    ("interested", "Interesses confirmados"),
    ("proposals", "Propostas aceitas pelo cliente"),
    ("paid", "Pagamentos confirmados"),
    ("published", "Sites publicados"),
)


class MetricsStore:
    def __init__(self, tasks):
        self.conn = tasks.conn

    def snapshot(self, days: int) -> dict:
        since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        counts = {
            "discoveries": self.conn.execute(
                "SELECT COUNT(*) FROM run_leads rl JOIN research_runs r ON r.id=rl.run_id WHERE r.started_at>=?", (since,),
            ).fetchone()[0],
            "reviewed": self.conn.execute("SELECT COUNT(*) FROM lead_reviews WHERE reviewed_at>=?", (since,)).fetchone()[0],
            "contacted": self._distinct_events("sent", since),
            "replied": self._distinct_events("reply", since),
            "interested": self._interested_leads(since),
            "proposals": self._distinct_events("accept", since),
            "paid": self._distinct_events("payment", since),
            "published": self.conn.execute("SELECT COUNT(DISTINCT lead_key) FROM commercial_deployments WHERE created_at>=? AND kind='publish'", (since,)).fetchone()[0],
        }
        stages = []
        prior = None
        for key, label in STAGES:
            value = int(counts[key] or 0)
            stages.append({"key": key, "label": label, "count": value,
                           # These are volume ratios, not cohort conversion rates: a
                           # lead may move between stages across different periods.
                           "volume_vs_previous_stage": round(value / prior * 100, 1) if prior else None})
            prior = value
        return {
            "days": days, "since": since, "stages": stages,
            "reply_intents": self._reply_intents(since),
            "closing_notes": self._loss_notes(since),
            "recording_note": "Contagens usam registros feitos no LeadFlow. Uma mensagem preparada só entra como contato depois da confirmação do envio. As taxas comparam os volumes registrados na mesma janela.",
        }

    def _distinct_events(self, kind: str, since: str) -> int:
        return int(self.conn.execute(
            "SELECT COUNT(DISTINCT lead_key) FROM commercial_order_events WHERE kind=? AND created_at>=?", (kind, since),
        ).fetchone()[0])

    def _interested_leads(self, since: str) -> int:
        leads = {row[0] for row in self.conn.execute(
            "SELECT DISTINCT lead_key FROM commercial_order_events WHERE kind='interest' AND created_at>=?", (since,),
        )}
        for row in self.conn.execute(
            "SELECT DISTINCT lead_key,payload_json FROM commercial_order_events WHERE kind='reply' AND created_at>=?", (since,),
        ):
            try:
                if json.loads(row["payload_json"]).get("intent") == "interest":
                    leads.add(row["lead_key"])
            except (TypeError, ValueError):
                continue
        return len(leads)

    def _reply_intents(self, since: str) -> list[dict]:
        counts: dict[str, int] = {}
        for row in self.conn.execute(
            "SELECT payload_json FROM commercial_order_events WHERE kind='reply' AND created_at>=?", (since,),
        ):
            try:
                intent = str(json.loads(row["payload_json"]).get("intent") or "review")
            except (TypeError, ValueError):
                intent = "review"
            counts[intent] = counts.get(intent, 0) + 1
        labels = {"interest": "Interesse", "price": "Pergunta sobre preço", "objection": "Objeção",
                  "later": "Retorno futuro", "decline": "Recusa", "opt_out": "Pedido para parar", "review": "Revisão humana"}
        return [{"intent": key, "label": labels.get(key, "Outras respostas"), "count": count}
                for key, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))]

    def _loss_notes(self, since: str) -> list[str]:
        rows = self.conn.execute(
            "SELECT payload_json FROM commercial_order_events WHERE kind='stop' AND created_at>=? ORDER BY id DESC LIMIT 100", (since,),
        )
        notes = []
        for row in rows:
            try:
                note = str(json.loads(row["payload_json"]).get("note") or "").strip()
            except (TypeError, ValueError):
                note = ""
            if note:
                notes.append(note[:200])
        return notes
