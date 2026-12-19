"""Transactions and state transitions for durable draft tasks."""
from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import json
import sqlite3
import random
from uuid import uuid4

from ..storage import LeadStore
from .model import CATALOG, PROMPT_VERSION, SKILL_HASH

ACTIVE = {"queued", "running", "retry_scheduled"}
TERMINAL = {"succeeded", "failed", "cancelled"}
ELIGIBLE = {"new", "accepted", "queued"}
IDENTITIES = {"matched", "probable_match"}


class TaskConflict(Exception):
    pass


class TaskMissing(Exception):
    pass


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def digest(value):
    return hashlib.sha256(encode(value).encode()).hexdigest()


def stamp(now):
    return now.astimezone(timezone.utc).isoformat(timespec="microseconds")


def snapshot(lead):
    if not lead:
        raise TaskMissing("Lead não encontrado.")
    if (lead.get("review") or {}).get("status") != "reviewed" or lead["identity"]["status"] not in IDENTITIES:
        raise TaskConflict("Revise o lead e confirme sua identidade antes de gerar o rascunho.")
    if lead["lifecycle"]["status"] not in ELIGIBLE or lead["lifecycle"].get("last_contacted_at"):
        raise TaskConflict("O lead não está elegível para uma primeira abordagem.")
    # Expose only a controlled vocabulary, not URLs, identifying text or raw external evidence.
    evidence = [{"id": f"e{i+1}", "field": e["field"], "kind": e["kind"]}
                for i, e in enumerate(lead["evidence"][:12])]
    return {"website_status": lead["website"]["status"], "identity_status": lead["identity"]["status"],
            "opportunity_type": lead["opportunity"]["type"], "evidence": evidence,
            "reviewed_at": lead["review"]["reviewed_at"],
            "facts_digest": digest({"name": lead["name"], "website": lead["website"], "identity": lead["identity"],
                                    "opportunity": lead["opportunity"], "evidence": lead["evidence"],
                                    "review": lead["review"], "lifecycle": lead["lifecycle"]["status"]}),
            "catalog": CATALOG, "prompt_version": PROMPT_VERSION, "skill_hash": SKILL_HASH}


class TaskStore:
    def __init__(self, path, clock=None):
        self.leads = LeadStore(path)
        self.conn = self.leads.conn
        self.conn.row_factory = sqlite3.Row
        self.clock = clock or (lambda: datetime.now(timezone.utc))

    def close(self):
        self.leads.close()

    @contextmanager
    def transaction(self):
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            yield

    def event(self, task_id, kind, detail=None):
        self.conn.execute("INSERT INTO automation_events(task_id,kind,occurred_at,detail) VALUES(?,?,?,?)",
                          (task_id, kind, stamp(self.clock()), detail))

    def settings(self):
        row = self.conn.execute("SELECT paused,real_enabled,daily_limit FROM automation_settings WHERE singleton=1").fetchone()
        return {"paused": bool(row[0]), "real_enabled": bool(row[1]), "daily_limit": row[2]}

    def update_settings(self, paused, real_enabled, daily_limit):
        with self.transaction():
            self.conn.execute("UPDATE automation_settings SET paused=?,real_enabled=?,daily_limit=? WHERE singleton=1",
                              (paused, real_enabled, daily_limit))
        return self.settings()

    def _row(self, task_id):
        row = self.conn.execute("SELECT * FROM automation_tasks WHERE id=?", (task_id,)).fetchone()
        if not row:
            raise TaskMissing("Tarefa não encontrada.")
        return dict(row)

    def public(self, row, detail=False):
        keys = ("id", "lead_key", "kind", "state", "mode", "model", "revision", "generation", "created_at",
                "updated_at", "attempts", "error_code", "cancel_requested", "run_after")
        result = {k: row[k] for k in keys}
        result["result"] = json.loads(row["result_json"]) if row["result_json"] else None
        if detail:
            result["events"] = [dict(e) for e in self.conn.execute(
                "SELECT kind,occurred_at,detail FROM automation_events WHERE task_id=? ORDER BY seq", (row["id"],))]
            result["invocations"] = [dict(e) for e in self.conn.execute(
                "SELECT attempt,provider,model,prompt_version,skill_hash,status,started_at,finished_at,latency_ms,input_tokens,output_tokens,total_tokens,cost_minor,error_code FROM model_invocations WHERE task_id=? ORDER BY attempt", (row["id"],))]
        return result

    def get(self, task_id):
        return self.public(self._row(task_id), True)

    def list(self, lead_key=None, state=None, limit=50):
        where, args = [], []
        if lead_key:
            where.append("lead_key=?"); args.append(lead_key)
        if state:
            where.append("state=?"); args.append(state)
        sql = "SELECT * FROM automation_tasks" + (" WHERE " + " AND ".join(where) if where else "")
        return [self.public(dict(r)) for r in self.conn.execute(sql + " ORDER BY created_at DESC,id DESC LIMIT ?", (*args, limit))]

    def create(self, lead_key, request_id, mode, model, generation=0):
        with self.transaction():
            return self._create(lead_key, request_id, mode, model, generation)

    def _create(self, lead_key, request_id, mode, model, generation):
        """Create or deduplicate inside the caller's write transaction."""
        fingerprint = digest([lead_key, mode, generation])
        existing = self.conn.execute("SELECT task_id,fingerprint FROM automation_requests WHERE request_id=?", (request_id,)).fetchone()
        if existing:
            if existing[1] != fingerprint:
                raise TaskConflict("Identificador de solicitação já utilizado.")
            return self.get(existing[0]), False
        facts = snapshot(self.leads.get_lead(lead_key))
        logical = digest([lead_key, facts, mode, model, generation])
        old = self.conn.execute("SELECT id FROM automation_tasks WHERE logical_key=?", (logical,)).fetchone()
        if old:
            task_id = old[0]
            created = False
        else:
            if self.conn.execute("SELECT 1 FROM automation_tasks WHERE lead_key=? AND mode=? AND state IN ('queued','running','retry_scheduled','blocked')", (lead_key, mode)).fetchone():
                raise TaskConflict("Finalize ou cancele a tarefa anterior antes de gerar outra.")
            if generation:
                previous = self.conn.execute("SELECT MAX(generation) FROM automation_tasks WHERE lead_key=? AND mode=?", (lead_key, mode)).fetchone()[0]
                if previous is None or generation != previous + 1:
                    raise TaskConflict("A revisão de geração não é válida.")
            task_id, now = uuid4().hex, stamp(self.clock())
            self.conn.execute("""INSERT INTO automation_tasks(id,lead_key,kind,logical_key,input_json,input_hash,state,mode,model,created_at,updated_at,run_after,generation)
                VALUES(?,?,'outreach_draft',?,?,?,'queued',?,?,?,?,?,?)""",
                (task_id, lead_key, logical, encode(facts), digest(facts), mode, model, now, now, now, generation))
            self.event(task_id, "task_created")
            created = True
        self.conn.execute("INSERT INTO automation_requests VALUES(?,?,?)", (request_id, task_id, fingerprint))
        return self.get(task_id), created

    def _transition(self, row, state, error=None, result=None, run_after=None):
        now = stamp(self.clock())
        self.conn.execute("""UPDATE automation_tasks SET state=?,error_code=?,result_json=?,updated_at=?,
            revision=revision+1,lease_until=NULL,claim_token=NULL,run_after=? WHERE id=?""",
            (state, error, encode(result) if result else None, now, run_after or now, row["id"]))
        self.event(row["id"], "draft_saved" if state == "succeeded" else "task_" + state, error)

    def _valid_context(self, row):
        try:
            return digest(snapshot(self.leads.get_lead(row["lead_key"]))) == row["input_hash"]
        except (TaskConflict, TaskMissing):
            return False

    def recover(self):
        now = stamp(self.clock())
        for r in self.conn.execute("SELECT * FROM automation_tasks WHERE state='running' AND lease_until<=?", (now,)).fetchall():
            row = dict(r)
            self.conn.execute("UPDATE model_invocations SET status='unknown',finished_at=?,error_code='lease_expired' WHERE task_id=? AND attempt=? AND status='reserved'",
                              (now, row["id"], row["attempts"]))
            self.event(row["id"], "task_recovered", "lease_expired")
            if row["cancel_requested"]:
                self._transition(row, "cancelled")
            elif row["attempts"] >= 2:
                self._transition(row, "failed", "lease_expired")
            else:
                self._transition(row, "retry_scheduled", "lease_expired")

    def agency_paused(self):
        flag=self.conn.execute("SELECT value_json FROM app_settings WHERE key='agency_paused'").fetchone()
        return bool(flag and flag[0] != "false")

    def claim(self, configured_model, has_key, provider_cap=None):
        with self.transaction():
            self.recover()
            policy = self.settings()
            if self.agency_paused() or policy["paused"] or self.conn.execute("SELECT 1 FROM automation_tasks WHERE state='running'").fetchone():
                return None
            now = self.clock()
            rows = self.conn.execute("SELECT * FROM automation_tasks WHERE state IN ('queued','retry_scheduled') AND run_after<=? ORDER BY created_at,id", (stamp(now),)).fetchall()
            for r in rows:
                row = dict(r)
                if not self._valid_context(row):
                    self._transition(row, "blocked", "stale_context"); continue
                if row["mode"] == "gemini":
                    error = None
                    if not policy["real_enabled"]: error = "real_disabled"
                    elif not has_key: error = "missing_key"
                    elif row["model"] != configured_model: error = "model_changed"
                    day = stamp(now.replace(hour=0, minute=0, second=0, microsecond=0))
                    used = self.conn.execute("SELECT COUNT(*) FROM model_invocations WHERE provider='gemini' AND started_at>=?", (day,)).fetchone()[0]
                    cap = min(policy["daily_limit"], provider_cap if provider_cap is not None else policy["daily_limit"])
                    if error is None and used >= cap: error = "budget_exhausted"
                    if error:
                        self._transition(row, "blocked", error); continue
                token, attempt = uuid4().hex, row["attempts"] + 1
                self.conn.execute("""UPDATE automation_tasks SET state='running',attempts=?,claim_token=?,lease_until=?,
                    updated_at=?,revision=revision+1,error_code=NULL WHERE id=?""",
                    (attempt, token, stamp(now + timedelta(seconds=120)), stamp(now), row["id"]))
                self.conn.execute("""INSERT INTO model_invocations(task_id,attempt,provider,model,prompt_version,skill_hash,status,started_at)
                    VALUES(?,?,?,?,?,?,'reserved',?)""",
                    (row["id"], attempt, row["mode"], row["model"], PROMPT_VERSION, SKILL_HASH, stamp(now)))
                self.event(row["id"], "task_claimed")
                self.event(row["id"], "invocation_reserved")
                return self._row(row["id"])
        return None

    def heartbeat(self, task_id, token):
        now = self.clock()
        with self.transaction():
            return self.conn.execute("UPDATE automation_tasks SET lease_until=? WHERE id=? AND state='running' AND claim_token=? AND lease_until>?",
                                     (stamp(now + timedelta(seconds=120)), task_id, token, stamp(now))).rowcount == 1

    def finish(self, claim, result, usage, latency_ms, error=None, retryable=False):
        with self.transaction():
            row = self._row(claim["id"])
            now = self.clock()
            if row["state"] != "running" or row["claim_token"] != claim["claim_token"] or row["lease_until"] <= stamp(now):
                return False
            self.conn.execute("""UPDATE model_invocations SET status=?,finished_at=?,latency_ms=?,input_tokens=?,output_tokens=?,total_tokens=?,error_code=?
                WHERE task_id=? AND attempt=? AND status='reserved'""",
                ("unknown" if error == "network" else "failed" if error else "succeeded", stamp(now), latency_ms,
                 getattr(usage, "input_tokens", None), getattr(usage, "output_tokens", None), getattr(usage, "total_tokens", None),
                 error, row["id"], row["attempts"]))
            if row["cancel_requested"]:
                self._transition(row, "cancelled")
            elif not self._valid_context(row):
                self._transition(row, "blocked", "stale_context")
            elif error:
                if retryable and row["attempts"] < 2:
                    self._transition(row, "retry_scheduled", error, run_after=stamp(now + timedelta(seconds=15 + random.uniform(0, 3))))
                else:
                    self._transition(row, "failed", error)
            else:
                self._transition(row, "succeeded", result=result)
            return True

    def cancel(self, task_id, revision):
        with self.transaction():
            row = self._row(task_id)
            if row["state"] in TERMINAL:
                return self.get(task_id)
            if row["revision"] != revision:
                raise TaskConflict("A tarefa mudou. Atualize e tente novamente.")
            if row["state"] == "running":
                self.conn.execute("UPDATE automation_tasks SET cancel_requested=1,revision=revision+1,updated_at=? WHERE id=?", (stamp(self.clock()), task_id))
                self.event(task_id, "cancel_requested")
            else:
                self._transition(row, "cancelled")
            return self.get(task_id)

    def release(self, task_id, revision):
        with self.transaction():
            row = self._row(task_id)
            if row["state"] != "blocked" or row["revision"] != revision or row["attempts"] >= 2 or not self._valid_context(row):
                raise TaskConflict("A tarefa não pode ser liberada. Revise ou cancele e crie uma nova.")
            self._transition(row, "queued")
            return self.get(task_id)
