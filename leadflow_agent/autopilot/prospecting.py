"""Evidence-based, local-only commercial qualification of persisted research.

A score is neither a probability of purchase nor permission to contact.
Missing evidence remains unknown; user attestations are explicitly attributed.
"""
from __future__ import annotations

import json

from .store import TaskStore, TaskConflict, TaskMissing, digest, encode, snapshot, stamp

VERSION = "commercial-v1"
CRITERIA = {
    "ads": ("Anúncios digitais ativos", 25),
    "no_website": ("Ausência de website investigada", 20),
    "digital_activity": ("Presença digital ativa", 15),
    "landing_fit": ("Adequação à landing page", 15),
    "reputation": ("Reputação verificável", 10),
    "new_business": ("Empresa recém-inaugurada", 10),
    "authorized_assets": ("Materiais visuais autorizados", 5),
}
MANUAL_CRITERIA = tuple(k for k in CRITERIA if k != "no_website")


def assess(lead, payload, manual):
    """Pure function over saved evidence and explicit user observations."""
    identity_ok = lead["identity"]["status"] in {"matched", "probable_match"}
    evidence = lead.get("evidence") or []
    out = []
    for key, (label, weight) in CRITERIA.items():
        status, origin, reference = "unknown", "none", None
        if key == "no_website":
            website = lead["website"]
            status_value = website["status"]
            if identity_ok and status_value == "not_found" and not website.get("url"):
                match = next((e for e in evidence if e["field"] == "website" and e["kind"] == "website_not_found"), None)
                if match:
                    status, origin, reference = "confirmed", "research", match
            elif identity_ok and status_value in {"present", "unreachable"} and website.get("url"):
                # An unreachable site is not proof of absence.
                match = next((e for e in evidence if e["field"] == "website" and e["kind"] in {"official_site", "verified_field", "website_audit", "browser_audit", "visual_audit"}), None)
                if match:
                    status, origin, reference = "absent", "research", match
        elif key in manual:
            record = manual[key]
            status, origin, reference = record["status"], "operator", record
        elif key == "reputation" and identity_ok:
            rating, count = payload.get("rating"), payload.get("review_count")
            match = next((e for e in evidence if e["kind"] == "local_search" and e["url"]), None)
            # Provisional heuristic for positive public reputation, not proof of recent activity.
            if match and type(rating) in (int, float) and 4 <= rating <= 5 and type(count) is int and count >= 5:
                status, origin, reference = "confirmed", "research", {**match, "rating": rating, "review_count": count}
        # Even attested signals do not score when identity hasn't been resolved.
        points = weight if identity_ok and status == "confirmed" else 0
        out.append({"criterion": key, "label": label, "weight": weight, "status": status,
                    "origin": origin, "reference": reference, "points": points})
    score = sum(x["points"] for x in out)
    coverage = sum(x["weight"] for x in out if x["status"] != "unknown")
    return {"version": VERSION, "score": score, "coverage": coverage,
            "band": "high" if score >= 75 else "investigate" if score >= 50 else "low",
            "identity_ok": identity_ok, "criteria": out}


class ProspectingStore:
    def __init__(self, tasks: TaskStore):
        self.tasks, self.conn = tasks, tasks.conn

    def runs(self):
        # Counts use actual durable membership, including partial search results.
        return [dict(r) for r in self.conn.execute("""
            SELECT r.id,r.segment,r.city,r.state,r.finished_at,r.run_status,r.requested_limit,
            (SELECT COUNT(*) FROM run_leads rl WHERE rl.run_id=r.id) AS lead_count,
            (SELECT COUNT(DISTINCT ca.lead_key) FROM commercial_assessments ca WHERE ca.run_id=r.id) AS assessed_count
            FROM research_runs r ORDER BY r.id DESC LIMIT 100""")]

    def _keys(self, run_id):
        if not self.conn.execute("SELECT 1 FROM research_runs WHERE id=?", (run_id,)).fetchone():
            raise TaskMissing("Pesquisa não encontrada.")
        return [r[0] for r in self.conn.execute("SELECT lead_key FROM run_leads WHERE run_id=? ORDER BY position,lead_key", (run_id,))]

    def _manual(self, key):
        rows = self.conn.execute("""SELECT id,criterion,status,reference,observed_at FROM commercial_signals s
            WHERE lead_key=? AND id=(SELECT MAX(id) FROM commercial_signals t WHERE t.lead_key=s.lead_key AND t.criterion=s.criterion)""", (key,))
        return {r["criterion"]: dict(r) for r in rows}

    def _current(self, key):
        lead = self.tasks.leads.get_lead(key)
        if not lead:
            raise TaskMissing("Lead não encontrado.")
        row = self.conn.execute("SELECT payload_json FROM leads WHERE lead_key=?", (key,)).fetchone()
        current = assess(lead, json.loads(row[0]), self._manual(key))
        return lead, current, digest(current)

    def observe(self, key, criterion, status, reference):
        if criterion not in MANUAL_CRITERIA:
            raise TaskConflict("Critério não admite declaração manual.")
        reference = reference.strip()
        if status != "unknown" and not reference:
            raise TaskConflict("Informe a evidência consultada.")
        if status not in {"confirmed", "absent", "unknown"} or len(reference) > 500:
            raise TaskConflict("Observação inválida.")
        with self.tasks.transaction():
            if not self.tasks.leads.get_lead(key):
                raise TaskMissing("Lead não encontrado.")
            previous = self._manual(key).get(criterion)
            if previous and previous["status"] == status and previous["reference"] == reference:
                return previous
            cur = self.conn.execute("INSERT INTO commercial_signals(lead_key,criterion,status,reference,observed_at) VALUES(?,?,?,?,?)",
                                    (key, criterion, status, reference, stamp(self.tasks.clock())))
            return dict(self.conn.execute("SELECT id,criterion,status,reference,observed_at FROM commercial_signals WHERE id=?", (cur.lastrowid,)).fetchone())

    def evaluate_run(self, run_id):
        with self.tasks.transaction():
            keys = self._keys(run_id)
            for key in keys:
                _, assessment, facts_hash = self._current(key)
                self.conn.execute("""INSERT OR IGNORE INTO commercial_assessments
                    (run_id,lead_key,version,facts_hash,assessment_json,created_at) VALUES(?,?,?,?,?,?)""",
                    (run_id, key, VERSION, facts_hash, encode(assessment), stamp(self.tasks.clock())))
        return self.view(run_id)

    def _saved(self, run_id, key, facts_hash):
        return self.conn.execute("""SELECT id,created_at FROM commercial_assessments
            WHERE run_id=? AND lead_key=? AND version=? AND facts_hash=?""", (run_id, key, VERSION, facts_hash)).fetchone()

    def view(self, run_id):
        # Read one coherent SQLite snapshot even while a research or worker writes.
        with self.conn:
            self.conn.execute("BEGIN")
            return self._view(run_id)

    def _view(self, run_id):
        keys = self._keys(run_id)
        items = []
        for key in keys:
            lead, assessment, facts_hash = self._current(key)
            saved = self._saved(run_id, key, facts_hash)
            previous = self.conn.execute("SELECT 1 FROM commercial_assessments WHERE run_id=? AND lead_key=?", (run_id,key)).fetchone()
            try:
                snapshot(lead)
                draft_eligible, blocker = True, None
            except (TaskMissing, TaskConflict) as exc:
                draft_eligible, blocker = False, str(exc)
            task = self.conn.execute("SELECT id,state,mode FROM automation_tasks WHERE lead_key=? ORDER BY created_at DESC,id DESC LIMIT 1", (key,)).fetchone()
            items.append({"lead": lead, "assessment": assessment,
                          "assessment_state": "saved" if saved else "stale" if previous else "preview",
                          "assessed_at": saved["created_at"] if saved else None,
                          "draft_eligible": draft_eligible,
                          "blocker": blocker, "latest_task": dict(task) if task else None})
        items.sort(key=lambda i: (-i["assessment"]["score"], -i["assessment"]["coverage"], i["lead"]["name"].casefold()))
        counts = {"leads": len(items), "assessed": sum(i["assessment_state"]=="saved" for i in items),
                  "eligible": sum(i["draft_eligible"] for i in items),
                  "high": sum(i["assessment"]["band"]=="high" for i in items),
                  "investigate": sum(i["assessment"]["band"]=="investigate" for i in items),
                  "low": sum(i["assessment"]["band"]=="low" for i in items),
                  "drafts_succeeded": sum(self.conn.execute("SELECT 1 FROM automation_tasks WHERE lead_key=? AND state='succeeded' LIMIT 1", (key,)).fetchone() is not None for key in keys)}
        return {"run_id": run_id, "version": VERSION, "items": items, "counts": counts}

    def batch_drafts(self, run_id, keys):
        """Explicit, bounded simulation batch. Never starts or resumes the worker."""
        if not keys or len(keys) > 20 or len(keys) != len(set(keys)) or any(not k or len(k)>300 for k in keys):
            raise TaskConflict("Selecione até 20 leads diferentes.")
        members = set(self._keys(run_id))
        if not set(keys) <= members:
            raise TaskConflict("A seleção contém leads fora desta pesquisa.")
        results = []
        for key in keys:
            try:
                with self.tasks.transaction():
                    lead, _, facts_hash = self._current(key)
                    if not self._saved(run_id, key, facts_hash):
                        raise TaskConflict("Salve a avaliação atual antes de gerar rascunhos.")
                    # Existing reviewed/identity/lifecycle gate, rechecked atomically.
                    facts = snapshot(lead)
                    request_id = "batch-v1-" + digest([key, facts, "simulation"])
                    task, created = self.tasks._create(key, request_id, "simulation", "deterministic-v1", 0)
                    results.append({"lead_key": key, "status": "created" if created else "existing", "task_id": task["id"]})
            except (TaskConflict, TaskMissing) as exc:
                results.append({"lead_key": key, "status": "blocked", "reason": str(exc)})
        return {"items": results, "created": sum(r["status"] == "created" for r in results),
                "existing": sum(r["status"] == "existing" for r in results),
                "blocked": sum(r["status"] == "blocked" for r in results)}
