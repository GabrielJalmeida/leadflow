from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from uuid import uuid4

from .autopilot.schema import AUTOMATION_SCHEMA, restore_production_upgrade, stage_production_upgrade
from .local_installation import create_backup, installation_paths, InstallationError
from .contact import resolve_contact_route
from .contracts import lead_evidence_contract
from .dedupe import LeadIdentityIndex
from .models import Lead, ResearchReport, lead_from_dict, utc_now_iso
from .scoring import score_lead


DB_SCHEMA_VERSION = 28

ARCHIVED_STAGES = {"ignored", "hidden"}
LEAD_STAGES = {
    "new", "queued", "contacted", "accepted", "ignored", "hidden",
    "awaiting_response", "responded", "proposal_sent", "negotiating", "won", "lost",
}
QUEUE_DONE_STAGES = {"contacted", "awaiting_response", "responded", "proposal_sent", "negotiating", "won", "lost"}



class ProposalConflict(Exception):
    """The persisted draft was saved by another editor."""


class ArchiveConflict(Exception):
    """The lead's archived state changed before the action was undone."""

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS research_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL,
    segment TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT,
    country TEXT,
    requested_limit INTEGER NOT NULL,
    result_count INTEGER NOT NULL,
    planner TEXT NOT NULL,
    queries_json TEXT NOT NULL,
    run_status TEXT NOT NULL DEFAULT 'completed',
    stop_reason TEXT,
    usage_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS leads (
    lead_key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT,
    state TEXT,
    country TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    website_status TEXT NOT NULL DEFAULT 'unknown',
    identity_status TEXT NOT NULL DEFAULT 'unverified',
    identity_confidence REAL NOT NULL DEFAULT 0,
    address TEXT,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    opportunity_type TEXT NOT NULL DEFAULT 'unknown',
    opportunity_actionable INTEGER NOT NULL DEFAULT 0,
    opportunity_service_fit TEXT NOT NULL DEFAULT 'unknown',
    website_audit_score INTEGER,
    website_last_audited_at TEXT,
    browser_ux_score INTEGER,
    browser_last_audited_at TEXT,
    visual_score INTEGER,
    visual_last_audited_at TEXT,
    score INTEGER NOT NULL DEFAULT 0,
    source_provider TEXT,
    payload_json TEXT NOT NULL,
    lifecycle_status TEXT NOT NULL DEFAULT 'new',
    lifecycle_note TEXT NOT NULL DEFAULT '',
    last_contacted_at TEXT,
    follow_up_at TEXT,
    follow_up_note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS contact_queue (
    lead_key TEXT PRIMARY KEY,
    queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status TEXT NOT NULL DEFAULT 'queued',
    message TEXT,
    last_action_at TEXT,
    FOREIGN KEY (lead_key) REFERENCES leads(lead_key)
);
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS lead_interactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_key TEXT NOT NULL,
    occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    kind TEXT NOT NULL DEFAULT 'note',
    channel TEXT NOT NULL DEFAULT 'manual',
    outcome TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (lead_key) REFERENCES leads(lead_key)
);
CREATE TABLE IF NOT EXISTS lead_proposals (
    lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key),
    draft_json TEXT NOT NULL,
    revision INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS lead_archives (
    lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key),
    token TEXT NOT NULL,
    previous_status TEXT NOT NULL,
    previous_note TEXT NOT NULL,
    previous_queue_status TEXT,
    previous_last_action_at TEXT
);
CREATE TABLE IF NOT EXISTS lead_reviews (
    lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key),
    status TEXT NOT NULL,
    note TEXT NOT NULL,
    reviewed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lead_briefs (
    lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key),
    draft_json TEXT NOT NULL,
    revision INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    saved_at TEXT NOT NULL,
    templates_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS run_leads (
    run_id INTEGER NOT NULL,
    lead_key TEXT NOT NULL,
    position INTEGER NOT NULL,
    PRIMARY KEY (run_id, lead_key),
    FOREIGN KEY (run_id) REFERENCES research_runs(id),
    FOREIGN KEY (lead_key) REFERENCES leads(lead_key)
);
"""


LEAD_CARD_COLUMNS = (
    "l.lead_key, l.payload_json, l.lifecycle_status, l.lifecycle_note, "
    "l.last_contacted_at, l.follow_up_at, l.follow_up_note, l.updated_at, "
    "(SELECT json_object('token', a.token, 'previous_status', a.previous_status) "
    "FROM lead_archives a WHERE a.lead_key = l.lead_key), "
    "(SELECT json_object('status', r.status, 'note', r.note, 'reviewed_at', r.reviewed_at) "
    "FROM lead_reviews r WHERE r.lead_key = l.lead_key)"
)


class LeadStore:
    def __init__(self, db_path: str):
        self.path = Path(db_path)
        self.conn = sqlite3.connect(self.path)
        self.conn.execute("PRAGMA foreign_keys=ON")
        try:
            version = self.conn.execute("PRAGMA user_version").fetchone()[0]
            if version > DB_SCHEMA_VERSION:
                raise InstallationError("Este banco pertence a uma versão mais recente do LeadFlow.")
            self.conn.execute("PRAGMA journal_mode=WAL")
            if version < DB_SCHEMA_VERSION:
                with self.conn:
                    self.conn.execute("BEGIN IMMEDIATE")
                    version = self.conn.execute("PRAGMA user_version").fetchone()[0]
                    if version > DB_SCHEMA_VERSION:
                        raise InstallationError("Este banco pertence a uma versão mais recente do LeadFlow.")
                    if version < DB_SCHEMA_VERSION:
                        tables = {row[0] for row in self.conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                        if {"leads", "research_runs"}.issubset(tables):
                            create_backup(installation_paths(), self.path.resolve(), prefix="leadflow-pre-migracao")
                        staged = stage_production_upgrade(self.conn)
                        for statement in (SCHEMA + AUTOMATION_SCHEMA).split(";"):
                            if statement.strip() and not statement.strip().startswith("PRAGMA journal_mode"):
                                self.conn.execute(statement)
                        restore_production_upgrade(self.conn, staged)
                        self._migrate_existing_database()
        except BaseException:
            self.conn.close()
            raise

    def _migrate_existing_database(self) -> None:
        """Small idempotent migration layer for v0.x SQLite databases."""
        run_columns = {
            str(row[1])
            for row in self.conn.execute("PRAGMA table_info(research_runs)").fetchall()
        }
        if "run_status" not in run_columns:
            self.conn.execute("ALTER TABLE research_runs ADD COLUMN run_status TEXT NOT NULL DEFAULT 'completed'")
        if "stop_reason" not in run_columns:
            self.conn.execute("ALTER TABLE research_runs ADD COLUMN stop_reason TEXT")
        if "usage_json" not in run_columns:
            self.conn.execute("ALTER TABLE research_runs ADD COLUMN usage_json TEXT NOT NULL DEFAULT '{}'")

        columns = {
            str(row[1])
            for row in self.conn.execute("PRAGMA table_info(leads)").fetchall()
        }
        if "website_status" not in columns:
            self.conn.execute(
                "ALTER TABLE leads ADD COLUMN website_status TEXT NOT NULL DEFAULT 'unknown'"
            )
        if "identity_status" not in columns:
            self.conn.execute(
                "ALTER TABLE leads ADD COLUMN identity_status TEXT NOT NULL DEFAULT 'unverified'"
            )
        if "identity_confidence" not in columns:
            self.conn.execute(
                "ALTER TABLE leads ADD COLUMN identity_confidence REAL NOT NULL DEFAULT 0"
            )
        if "confidence_score" not in columns:
            self.conn.execute(
                "ALTER TABLE leads ADD COLUMN confidence_score INTEGER NOT NULL DEFAULT 0"
            )
        if "opportunity_type" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN opportunity_type TEXT NOT NULL DEFAULT 'unknown'")
        if "opportunity_actionable" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN opportunity_actionable INTEGER NOT NULL DEFAULT 0")
        if "opportunity_service_fit" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN opportunity_service_fit TEXT NOT NULL DEFAULT 'unknown'")
        if "website_audit_score" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN website_audit_score INTEGER")
        if "website_last_audited_at" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN website_last_audited_at TEXT")
        if "browser_ux_score" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN browser_ux_score INTEGER")
        if "browser_last_audited_at" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN browser_last_audited_at TEXT")
        if "visual_score" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN visual_score INTEGER")
        if "visual_last_audited_at" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN visual_last_audited_at TEXT")
        if "lifecycle_status" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'new'")
        if "lifecycle_note" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN lifecycle_note TEXT NOT NULL DEFAULT ''")
        if "last_contacted_at" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN last_contacted_at TEXT")
        if "follow_up_at" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN follow_up_at TEXT")
        if "follow_up_note" not in columns:
            self.conn.execute("ALTER TABLE leads ADD COLUMN follow_up_note TEXT NOT NULL DEFAULT ''")
        self.conn.execute(f"PRAGMA user_version={DB_SCHEMA_VERSION}")

    def close(self) -> None:
        self.conn.close()

    def save_report(self, report: ResearchReport, *, cycle_id: int | None = None) -> int:
        # Resolve identities inside the write transaction so concurrent runs
        # see commits from any writer that acquired the lock first.
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            run_id = self._save_report(report)
            if cycle_id is not None:
                changed = self.conn.execute(
                    "UPDATE agency_cycles SET run_id=?,state='assessing' WHERE id=? AND state='searching'",
                    (run_id, cycle_id),
                )
                if changed.rowcount != 1:
                    raise RuntimeError("Ciclo de pesquisa desatualizado.")
            return run_id

    def _save_report(self, report: ResearchReport) -> int:
        cur = self.conn.execute(
            """
            INSERT INTO research_runs (
                started_at, finished_at, segment, city, state, country,
                requested_limit, result_count, planner, queries_json,
                run_status, stop_reason, usage_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                report.started_at, report.finished_at, report.goal.segment,
                report.goal.city, report.goal.state, report.goal.country,
                report.goal.limit, len(report.leads), report.plan.generated_by,
                json.dumps(report.queries_executed, ensure_ascii=False),
                report.run_status, report.run_stop_reason,
                json.dumps({
                    "search_calls": report.usage_search_calls,
                    "llm_calls": report.usage_llm_calls,
                    "website_audits": report.usage_website_audits,
                    "browser_audits": report.usage_browser_audits,
                    "visual_audits": report.usage_visual_audits,
                }, ensure_ascii=False),
            ),
        )
        run_id = int(cur.lastrowid)
        identities = self.identity_index() if report.leads else LeadIdentityIndex()
        for position, lead in enumerate(report.leads, start=1):
            key = identities.match(lead)
            if key is None:
                key = f"lead:{uuid4().hex}"
            else:
                (saved_payload,) = self.conn.execute(
                    "SELECT payload_json FROM leads WHERE lead_key = ?", (key,)
                ).fetchone()
                self._retain_missing_contact_fields(lead, lead_from_dict(json.loads(saved_payload)))
            lead.stored_key = key
            payload = json.dumps({**lead.to_dict(), "segment": report.goal.segment}, ensure_ascii=False)
            self.conn.execute(
                """
                INSERT INTO leads (
                    lead_key, name, city, state, country, phone, email,
                    website, website_status, identity_status, identity_confidence,
                    address, confidence_score, opportunity_type, opportunity_actionable,
                    opportunity_service_fit, website_audit_score, website_last_audited_at,
                    browser_ux_score, browser_last_audited_at, visual_score, visual_last_audited_at,
                    score, source_provider, lifecycle_status, lifecycle_note, last_contacted_at, follow_up_at, follow_up_note, payload_json
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(lead_key) DO UPDATE SET
                    name=excluded.name,
                    city=excluded.city,
                    state=excluded.state,
                    country=excluded.country,
                    phone=COALESCE(excluded.phone, leads.phone),
                    email=COALESCE(excluded.email, leads.email),
                    website=COALESCE(excluded.website, leads.website),
                    website_status=CASE
                        WHEN excluded.website IS NOT NULL THEN 'present'
                        WHEN leads.website_status = 'present' THEN leads.website_status
                        ELSE excluded.website_status
                    END,
                    identity_status=CASE
                        WHEN excluded.identity_confidence >= leads.identity_confidence THEN excluded.identity_status
                        ELSE leads.identity_status
                    END,
                    identity_confidence=MAX(excluded.identity_confidence, leads.identity_confidence),
                    address=COALESCE(excluded.address, leads.address),
                    confidence_score=MAX(excluded.confidence_score, leads.confidence_score),
                    opportunity_type=excluded.opportunity_type,
                    opportunity_actionable=excluded.opportunity_actionable,
                    opportunity_service_fit=excluded.opportunity_service_fit,
                    website_audit_score=COALESCE(excluded.website_audit_score, leads.website_audit_score),
                    website_last_audited_at=COALESCE(excluded.website_last_audited_at, leads.website_last_audited_at),
                    browser_ux_score=COALESCE(excluded.browser_ux_score, leads.browser_ux_score),
                    browser_last_audited_at=COALESCE(excluded.browser_last_audited_at, leads.browser_last_audited_at),
                    visual_score=COALESCE(excluded.visual_score, leads.visual_score),
                    visual_last_audited_at=COALESCE(excluded.visual_last_audited_at, leads.visual_last_audited_at),
                    score=excluded.score,
                    source_provider=excluded.source_provider,
                    lifecycle_status=leads.lifecycle_status,
                    lifecycle_note=leads.lifecycle_note,
                    last_contacted_at=leads.last_contacted_at,
                    payload_json=excluded.payload_json,
                    updated_at=CURRENT_TIMESTAMP
                """,
                (
                    key, lead.name, lead.city, lead.state, lead.country, lead.phone,
                    lead.email, lead.website, lead.website_status.value,
                    lead.identity_status.value, lead.identity_confidence, lead.address,
                    lead.confidence_score,
                    lead.opportunity.type.value if lead.opportunity else "unknown",
                    int(lead.opportunity.actionable) if lead.opportunity else 0,
                    lead.opportunity.service_fit if lead.opportunity else "unknown",
                    lead.website_audit.technical_score if lead.website_audit else None,
                    lead.website_audit.audited_at if lead.website_audit else None,
                    lead.browser_audit.ux_score if lead.browser_audit else None,
                    lead.browser_audit.audited_at if lead.browser_audit else None,
                    lead.visual_audit.overall_score if lead.visual_audit else None,
                    lead.visual_audit.analyzed_at if lead.visual_audit else None,
                    lead.score, lead.source_provider, "new", "", None, None, "", payload,
                ),
            )
            self.conn.execute(
                "INSERT OR REPLACE INTO run_leads (run_id, lead_key, position) VALUES (?, ?, ?)",
                (run_id, key, position),
            )
            identities.put(key, lead)
        return run_id

    @staticmethod
    def _retain_missing_contact_fields(lead: Lead, saved: Lead) -> None:
        retained: set[str] = set()
        for field in ("phone", "email", "socials", "website"):
            previous = getattr(saved, field)
            if previous and not getattr(lead, field):
                setattr(lead, field, previous)
                if field in saved.field_confidence:
                    lead.field_confidence[field] = saved.field_confidence[field]
                retained.add(field)
        if "website" in retained:
            lead.website_status = saved.website_status
            lead.website_audit = saved.website_audit
            lead.browser_audit = saved.browser_audit
            lead.visual_audit = saved.visual_audit
        if retained:
            lead.evidence[:0] = [entry for entry in saved.evidence if entry.target_field in retained]
            score_lead(lead)

    def identity_index(self, *, retry_unqualified: bool = False) -> LeadIdentityIndex:
        rows = self.conn.execute(
            "SELECT lead_key, name, city, state, country, address, phone, website, "
            "source_provider, payload_json FROM leads" + (
                " WHERE lifecycle_status!='new' OR last_contacted_at IS NOT NULL"
                " OR website IS NOT NULL OR EXISTS(SELECT 1 FROM contact_queue q WHERE q.lead_key=leads.lead_key)"
                " OR EXISTS(SELECT 1 FROM commercial_orders o WHERE o.lead_key=leads.lead_key)"
                " OR EXISTS(SELECT 1 FROM lead_reviews r WHERE r.lead_key=leads.lead_key)"
                if retry_unqualified else ""
            )
        )

        def entries():
            for key, name, city, state, country, address, phone, website, provider, raw in rows:
                payload = json.loads(raw)
                yield key, Lead(
                    name=name, city=city or "", state=state or "", country=country or "Brazil", address=address,
                    phone=phone, website=website, source_provider=provider or "",
                    provider_id=payload.get("provider_id"), socials=payload.get("socials") or [],
                )
        return LeadIdentityIndex(entries())

    def existing_lead_keys(self) -> set[str]:
        rows = self.conn.execute("SELECT lead_key FROM leads").fetchall()
        return {str(row[0]) for row in rows}

    @staticmethod
    def _lead_card(row: tuple) -> dict:
        lead_key_value, payload_json, lifecycle_status, note, last_contacted_at, follow_up_at, follow_up_note, updated_at, archive, review = row
        payload = json.loads(payload_json)
        opportunity = payload.get("opportunity") or {}
        website = payload.get("website_audit") or {}
        browser = payload.get("browser_audit") or {}
        visual = payload.get("visual_audit") or {}
        location = {"city": payload.get("city", ""), "state": payload.get("state", ""), "country": payload.get("country", "")}
        contact = {"phone": payload.get("phone"), "email": payload.get("email"), "socials": list(payload.get("socials") or [])}
        route = resolve_contact_route({"location": location, "contact": contact})
        return {
            "lead_key": lead_key_value,
            "archive": json.loads(archive) if archive and lifecycle_status in ARCHIVED_STAGES else None,
            "review": json.loads(review) if review else None,
            "name": payload.get("name", ""),
            "segment": payload.get("segment"),
            "evidence": lead_evidence_contract(payload.get("evidence") or []),
            "location": location,
            "contact": contact,
            "contact_channels": {
                "instagram_url": route.instagram_url,
                "whatsapp_number": route.whatsapp_number,
                "whatsapp_source": route.whatsapp_source,
            },
            "website": {
                "url": payload.get("website"),
                "status": payload.get("website_status", "unknown"),
                "technical_score": website.get("technical_score"),
                "browser_ux_score": browser.get("ux_score"),
                "visual_score": visual.get("overall_score"),
            },
            "identity": {"status": payload.get("identity_status", "unverified"), "confidence": payload.get("identity_confidence", 0)},
            "opportunity": {
                "score": payload.get("score", 0),
                "type": opportunity.get("type", "unknown"),
                "actionable": bool(opportunity.get("actionable", False)),
                "service_fit": opportunity.get("service_fit", "unknown"),
                "reasons": list(opportunity.get("reasons") or []),
                "cautions": list(opportunity.get("cautions") or []),
            },
            "lifecycle": {"status": lifecycle_status, "note": note, "last_contacted_at": last_contacted_at, "follow_up_at": follow_up_at, "follow_up_note": follow_up_note, "updated_at": updated_at},
        }

    def list_leads(self, status: str = "all") -> list[dict]:
        where = "" if status == "all" else " WHERE l.lifecycle_status = ?"
        args = () if status == "all" else (status,)
        rows = self.conn.execute(
            f"SELECT {LEAD_CARD_COLUMNS} FROM leads l{where} ORDER BY l.score DESC, l.updated_at DESC",
            args,
        )
        return [self._lead_card(row) for row in rows]

    def _write_lifecycle(self, lead_key: str, status: str, note: str, now: str) -> bool:
        if status not in LEAD_STAGES:
            raise ValueError(f"status de lifecycle inválido: {status}")
        lead = self.conn.execute(
            "SELECT lifecycle_status, lifecycle_note FROM leads WHERE lead_key=?", (lead_key,),
        ).fetchone()
        if lead is None:
            return False
        previous_status, previous_note = lead
        if status in ARCHIVED_STAGES:
            if previous_status not in ARCHIVED_STAGES:
                queue = self.conn.execute(
                    "SELECT status, last_action_at FROM contact_queue WHERE lead_key=?", (lead_key,),
                ).fetchone()
                self.conn.execute(
                    """
                    INSERT INTO lead_archives VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(lead_key) DO UPDATE SET
                        token=excluded.token, previous_status=excluded.previous_status,
                        previous_note=excluded.previous_note, previous_queue_status=excluded.previous_queue_status,
                        previous_last_action_at=excluded.previous_last_action_at
                    """,
                    (lead_key, uuid4().hex, previous_status, previous_note, *(queue or (None, None))),
                )
            elif previous_status != status:
                self.conn.execute("UPDATE lead_archives SET token=? WHERE lead_key=?", (uuid4().hex, lead_key))
        else:
            self.conn.execute("DELETE FROM lead_archives WHERE lead_key=?", (lead_key,))

        self.conn.execute(
            "UPDATE leads SET lifecycle_status=?, lifecycle_note=?, "
            "last_contacted_at=COALESCE(?, last_contacted_at), updated_at=CURRENT_TIMESTAMP WHERE lead_key=?",
            (status, note[:2000], now if status == "contacted" else None, lead_key),
        )
        if status != "queued":
            self.conn.execute(
                "UPDATE contact_queue SET status=?, last_action_at=CURRENT_TIMESTAMP WHERE lead_key=?",
                ("done" if status in QUEUE_DONE_STAGES else status, lead_key),
            )
        return True

    def update_lifecycle(self, lead_key_value: str, status: str, note: str = "") -> bool:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            return self._write_lifecycle(lead_key_value, status, note, utc_now_iso())

    def restore_archived_lead(self, lead_key: str, token: str) -> dict | None:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            lead = self.get_lead(lead_key)
            if lead is None:
                return None
            saved = self.conn.execute(
                "SELECT previous_status, previous_note, previous_queue_status, previous_last_action_at "
                "FROM lead_archives WHERE lead_key=? AND token=?",
                (lead_key, token),
            ).fetchone()
            if saved is None or lead["lifecycle"]["status"] not in ARCHIVED_STAGES:
                raise ArchiveConflict
            previous_status, previous_note, queue_status, last_action_at = saved
            self.conn.execute(
                "UPDATE leads SET lifecycle_status=?, lifecycle_note=?, updated_at=CURRENT_TIMESTAMP WHERE lead_key=?",
                (previous_status, previous_note, lead_key),
            )
            if queue_status is not None:
                self.conn.execute(
                    "UPDATE contact_queue SET status=?, last_action_at=? WHERE lead_key=?",
                    (queue_status, last_action_at, lead_key),
                )
            self.conn.execute("DELETE FROM lead_archives WHERE lead_key=?", (lead_key,))
            return self.get_lead(lead_key)

    def save_review(self, lead_key: str, status: str, note: str) -> dict | None:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            if self.conn.execute("SELECT 1 FROM leads WHERE lead_key=?", (lead_key,)).fetchone() is None:
                return None
            self.conn.execute(
                """
                INSERT INTO lead_reviews (lead_key, status, note, reviewed_at) VALUES (?, ?, ?, ?)
                ON CONFLICT(lead_key) DO UPDATE SET
                    status=excluded.status, note=excluded.note, reviewed_at=excluded.reviewed_at
                """,
                (lead_key, status, note, utc_now_iso()),
            )
            return self.get_lead(lead_key)

    def enqueue_contact(self, lead_key_value: str, message: str | None = None) -> dict | None:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            row = self.conn.execute("SELECT lifecycle_status, lifecycle_note FROM leads WHERE lead_key=?", (lead_key_value,)).fetchone()
            if row is None:
                return None
            if row[0] in ARCHIVED_STAGES:
                raise ArchiveConflict
            self.conn.execute(
                """
                INSERT INTO contact_queue(lead_key,status,message) VALUES(?, 'queued', ?)
                ON CONFLICT(lead_key) DO UPDATE SET status='queued',
                    message=COALESCE(excluded.message, contact_queue.message), last_action_at=CURRENT_TIMESTAMP
                """,
                (lead_key_value, message),
            )
            self._write_lifecycle(lead_key_value, "queued", row[1], utc_now_iso())
            return self.queue_item(lead_key_value)

    def _queue_entry(self, row: tuple) -> dict:
        queued_at, status, message, last_action_at = row[:4]
        lead = self._lead_card(row[4:])
        return {
            "lead_key": lead["lead_key"], "queued_at": queued_at, "status": status,
            "message": message, "last_action_at": last_action_at, "lead": lead,
        }

    def queue_item(self, lead_key_value: str) -> dict | None:
        row = self.conn.execute(
            f"SELECT q.queued_at, q.status, q.message, q.last_action_at, {LEAD_CARD_COLUMNS} "
            "FROM contact_queue q JOIN leads l ON l.lead_key = q.lead_key WHERE q.lead_key = ?",
            (lead_key_value,),
        ).fetchone()
        return None if row is None else self._queue_entry(row)

    def contact_usage(self):
        cap=self.conn.execute("SELECT value_json FROM app_settings WHERE key='contact_cap'").fetchone()
        used=self.conn.execute("""SELECT COUNT(DISTINCT lead_key) FROM lead_interactions
            WHERE kind='contact' AND outcome='sent' AND channel='whatsapp'
            AND date(occurred_at,'localtime')=date('now','localtime')""").fetchone()[0]
        pending=self.conn.execute("""SELECT COUNT(*) FROM whatsapp_outbox WHERE kind='flyer'
            AND state IN ('queued','sending','uncertain') AND expires>unixepoch()""").fetchone()[0]
        pending += self.conn.execute("""SELECT COUNT(*) FROM local_messages
            WHERE kind='initial' AND (state='sending' OR (state='uncertain'
            AND date(coalesce(processed,created),'unixepoch','localtime')=date('now','localtime')))""").fetchone()[0]
        return {"sent":used,"reserved":pending,"limit":int(cap[0]) if cap else 20}

    def list_queue(self) -> list[dict]:
        rows = self.conn.execute(
            f"SELECT q.queued_at, q.status, q.message, q.last_action_at, {LEAD_CARD_COLUMNS} "
            "FROM contact_queue q JOIN leads l ON l.lead_key = q.lead_key "
            "WHERE q.status = 'queued' ORDER BY q.queued_at ASC"
        )
        return [self._queue_entry(row) for row in rows]

    def get_proposal(self, lead_key: str) -> dict | None:
        return self._get_draft("lead_proposals", lead_key)

    def save_proposal(self, lead_key: str, draft: dict[str, str], expected_revision: int) -> dict | None:
        return self._save_draft("lead_proposals", lead_key, draft, expected_revision)

    def get_brief(self, lead_key: str) -> dict | None:
        return self._get_draft("lead_briefs", lead_key)

    def save_brief(self, lead_key: str, draft: dict[str, str], expected_revision: int) -> dict | None:
        return self._save_draft("lead_briefs", lead_key, draft, expected_revision)

    def _get_draft(self, table: str, lead_key: str) -> dict | None:
        # Table names are selected by the store wrappers above.
        row = self.conn.execute(
            f"SELECT draft_json, revision FROM {table} WHERE lead_key = ?", (lead_key,)
        ).fetchone()
        return None if row is None else {**json.loads(row[0]), "revision": row[1]}

    def _save_draft(self, table: str, lead_key: str, draft: dict[str, str], expected_revision: int) -> dict | None:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            if self.conn.execute("SELECT 1 FROM leads WHERE lead_key = ?", (lead_key,)).fetchone() is None:
                return None
            current = self._get_draft(table, lead_key)
            revision = current["revision"] if current else 0
            if current and all(current.get(field) == value for field, value in draft.items()):
                return current
            if revision != expected_revision:
                raise ProposalConflict
            revision += 1
            self.conn.execute(
                f"""
                INSERT INTO {table} (lead_key, draft_json, revision) VALUES (?, ?, ?)
                ON CONFLICT(lead_key) DO UPDATE SET draft_json=excluded.draft_json, revision=excluded.revision
                """,
                (lead_key, json.dumps(draft, ensure_ascii=False), revision),
            )
            return {**draft, "revision": revision}

    def get_app_settings(self, defaults: dict[str, object] | None = None) -> dict[str, object]:
        stored = {str(row[0]): json.loads(row[1]) for row in self.conn.execute("SELECT key, value_json FROM app_settings WHERE key NOT IN ('wa_usage','wa_agent','agency_paused','contact_cap')").fetchall()}
        result = dict(defaults or {})
        result.update(stored)
        return result

    def template_versions(self) -> list[dict]:
        return [
            {"id": key, "saved_at": date, "templates": json.loads(payload)}
            for key, date, payload in self.conn.execute(
                "SELECT id, saved_at, templates_json FROM settings_versions ORDER BY id DESC LIMIT 20"
            )
        ]

    def set_app_settings(
        self, values: dict[str, object], *, template_defaults: dict[str, str] | None = None,
    ) -> dict[str, object]:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            if template_defaults:
                stored = self.get_app_settings(template_defaults)
                previous = {key: stored[key] for key in template_defaults}
                if any(values.get(key, previous[key]) != previous[key] for key in previous):
                    self.conn.execute(
                        "INSERT INTO settings_versions (saved_at, templates_json) VALUES (?, ?)",
                        (utc_now_iso(), json.dumps(previous, ensure_ascii=False)),
                    )
            self.conn.executemany(
                "INSERT INTO app_settings(key,value_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) "
                "ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=CURRENT_TIMESTAMP",
                [(str(key), json.dumps(value, ensure_ascii=False)) for key, value in values.items()],
            )
            return self.get_app_settings()

    def schedule_follow_up(self, lead_key_value: str, follow_up_at: str, note: str = "") -> dict | None:
        cur = self.conn.execute(
            "UPDATE leads SET follow_up_at=?, follow_up_note=?, updated_at=CURRENT_TIMESTAMP WHERE lead_key=?",
            (follow_up_at, note[:2000], lead_key_value),
        )
        self.conn.commit()
        if cur.rowcount == 0:
            return None
        return self.get_lead(lead_key_value)

    def clear_follow_up(self, lead_key_value: str) -> bool:
        cur = self.conn.execute(
            "UPDATE leads SET follow_up_at=NULL, follow_up_note='', updated_at=CURRENT_TIMESTAMP WHERE lead_key=?",
            (lead_key_value,),
        )
        self.conn.commit()
        return cur.rowcount > 0

    def list_follow_ups(self, due_only: bool = False) -> list[dict]:
        where = "WHERE l.follow_up_at IS NOT NULL"
        if due_only:
            where += " AND julianday(l.follow_up_at) <= julianday('now')"
        rows = self.conn.execute(
            f"SELECT {LEAD_CARD_COLUMNS} FROM leads l {where} ORDER BY julianday(l.follow_up_at) ASC"
        )
        result = []
        for row in rows:
            lead = self._lead_card(row)
            lifecycle = lead["lifecycle"]
            result.append({"lead_key": lead["lead_key"], "follow_up_at": lifecycle["follow_up_at"],
                           "note": lifecycle["follow_up_note"], "lead": lead})
        return result

    def add_interaction(self, lead_key_value: str, *, kind: str = "note", channel: str = "manual", outcome: str = "", note: str = "", status: str | None = None) -> dict | None:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            if self.conn.execute("SELECT 1 FROM leads WHERE lead_key=?", (lead_key_value,)).fetchone() is None:
                return None
            occurred_at = utc_now_iso()
            cursor = self.conn.execute(
                "INSERT INTO lead_interactions(lead_key,occurred_at,kind,channel,outcome,note) VALUES(?,?,?,?,?,?)",
                (lead_key_value, occurred_at, kind[:80], channel[:80], outcome[:120], note[:4000]),
            )
            if status:
                self._write_lifecycle(lead_key_value, status, note, occurred_at)
            return {"id": int(cursor.lastrowid), "lead_key": lead_key_value, "occurred_at": occurred_at,
                    "kind": kind, "channel": channel, "outcome": outcome, "note": note,
                    "lead": self.get_lead(lead_key_value)}

    def list_interactions(self, lead_key_value: str, limit: int = 50) -> list[dict]:
        rows = self.conn.execute(
            "SELECT id, occurred_at, kind, channel, outcome, note FROM lead_interactions WHERE lead_key=? ORDER BY occurred_at DESC, id DESC LIMIT ?",
            (lead_key_value, max(1, min(int(limit), 200))),
        ).fetchall()
        return [{"id": int(row[0]), "lead_key": lead_key_value, "occurred_at": row[1], "kind": row[2], "channel": row[3], "outcome": row[4], "note": row[5]} for row in rows]

    def get_lead(self, lead_key_value: str) -> dict | None:
        row = self.conn.execute(
            f"SELECT {LEAD_CARD_COLUMNS} FROM leads l WHERE l.lead_key = ?",
            (lead_key_value,),
        ).fetchone()
        return None if row is None else self._lead_card(row)

    def count_leads(self) -> int:
        row = self.conn.execute("SELECT COUNT(*) FROM leads").fetchone()
        return int(row[0]) if row else 0
