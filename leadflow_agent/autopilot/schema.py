"""Additive SQLite schema for the first automation slice."""

AUTOMATION_SCHEMA = """
CREATE TABLE IF NOT EXISTS automation_settings (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    paused INTEGER NOT NULL DEFAULT 1 CHECK(paused IN (0,1)),
    real_enabled INTEGER NOT NULL DEFAULT 0 CHECK(real_enabled IN (0,1)),
    daily_limit INTEGER NOT NULL DEFAULT 20 CHECK(daily_limit BETWEEN 1 AND 100)
);
INSERT OR IGNORE INTO automation_settings(singleton) VALUES(1);
CREATE TABLE IF NOT EXISTS automation_tasks (
    id TEXT PRIMARY KEY,
    lead_key TEXT NOT NULL REFERENCES leads(lead_key),
    kind TEXT NOT NULL CHECK(kind='outreach_draft'),
    logical_key TEXT NOT NULL UNIQUE,
    input_json TEXT NOT NULL,
    input_hash TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','running','retry_scheduled','blocked','succeeded','failed','cancelled')),
    revision INTEGER NOT NULL DEFAULT 0,
    generation INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL CHECK(mode IN ('simulation','gemini')),
    model TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    run_after TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 2),
    lease_until TEXT,
    claim_token TEXT,
    cancel_requested INTEGER NOT NULL DEFAULT 0 CHECK(cancel_requested IN (0,1)),
    result_json TEXT,
    error_code TEXT
);
CREATE TABLE IF NOT EXISTS automation_requests (
    request_id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES automation_tasks(id),
    fingerprint TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS automation_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL REFERENCES automation_tasks(id),
    kind TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    detail TEXT
);
CREATE TABLE IF NOT EXISTS model_invocations (
    task_id TEXT NOT NULL REFERENCES automation_tasks(id),
    attempt INTEGER NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    skill_hash TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('reserved','succeeded','failed','unknown')),
    started_at TEXT NOT NULL,
    finished_at TEXT,
    latency_ms INTEGER,
    input_tokens INTEGER,
    output_tokens INTEGER,
    total_tokens INTEGER,
    cost_minor INTEGER,
    error_code TEXT,
    PRIMARY KEY(task_id,attempt)
);
CREATE INDEX IF NOT EXISTS automation_tasks_due ON automation_tasks(state,run_after,created_at);
CREATE INDEX IF NOT EXISTS automation_tasks_lead ON automation_tasks(lead_key,created_at);
CREATE INDEX IF NOT EXISTS model_invocations_budget ON model_invocations(provider,started_at);
"""

# The assessment is independent of the legacy opportunity score. Manual
# attestations are append-only; assessment snapshots are content-addressed.
AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS commercial_signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_key TEXT NOT NULL REFERENCES leads(lead_key),
    criterion TEXT NOT NULL CHECK(criterion IN ('ads','digital_activity','landing_fit','reputation','new_business','authorized_assets')),
    status TEXT NOT NULL CHECK(status IN ('confirmed','absent','unknown')),
    reference TEXT NOT NULL,
    observed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS commercial_signals_latest ON commercial_signals(lead_key,criterion,id DESC);
CREATE TABLE IF NOT EXISTS commercial_assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    lead_key TEXT NOT NULL,
    version TEXT NOT NULL,
    facts_hash TEXT NOT NULL,
    assessment_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(run_id,lead_key,version,facts_hash),
    FOREIGN KEY(run_id) REFERENCES research_runs(id),
    FOREIGN KEY(lead_key) REFERENCES leads(lead_key)
);
CREATE INDEX IF NOT EXISTS commercial_assessments_run ON commercial_assessments(run_id,lead_key,id DESC);
"""

# Simulated conversations are separate from actual lead interaction history.
AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS simulated_conversation_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_key TEXT NOT NULL REFERENCES leads(lead_key),
    request_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('reply','follow_up','proposal')),
    incoming TEXT,
    intent TEXT,
    draft TEXT,
    state TEXT NOT NULL CHECK(state IN ('open','interested','review','deferred','declined','opted_out')),
    created_at TEXT NOT NULL,
    UNIQUE(lead_key,request_id)
);
CREATE INDEX IF NOT EXISTS simulated_conversations_lead ON simulated_conversation_entries(lead_key,id DESC);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS production_requests (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL DEFAULT 'simulation' CHECK(mode IN ('simulation','real')),
    lead_key TEXT NOT NULL REFERENCES leads(lead_key),
    kind TEXT NOT NULL CHECK(kind IN ('concept','site')),
    state TEXT NOT NULL CHECK(state IN ('waiting_human','in_review','revision_requested','approved')),
    revision INTEGER NOT NULL DEFAULT 0,
    context_json TEXT NOT NULL,
    parent_id TEXT REFERENCES production_requests(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(lead_key,kind,mode)
);
CREATE INDEX IF NOT EXISTS production_pending ON production_requests(state,updated_at DESC);
CREATE TABLE IF NOT EXISTS production_artifacts (
    request_id TEXT NOT NULL REFERENCES production_requests(id),
    version INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    size INTEGER NOT NULL CHECK(size>0),
    source TEXT NOT NULL CHECK(source IN ('chatgpt','local')),
    content BLOB NOT NULL,
    created_at TEXT NOT NULL,
    decision TEXT CHECK(decision IN ('approve','changes')),
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT,
    PRIMARY KEY(request_id,version)
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS site_specs (
    request_id TEXT NOT NULL REFERENCES production_requests(id),
    revision INTEGER NOT NULL CHECK(revision>=1),
    settings_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(request_id,revision)
);
"""


AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS commercial_orders (
    lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key),
    revision INTEGER NOT NULL,
    channel TEXT NOT NULL,
    permission_reference TEXT NOT NULL DEFAULT '',
    website_review TEXT NOT NULL,
    website_reference TEXT NOT NULL DEFAULT '',
    contact_state TEXT NOT NULL CHECK(contact_state IN ('approved','contacted','interested','declined','opted_out')),
    payment_state TEXT NOT NULL CHECK(payment_state IN ('none','awaiting_payment','paid')),
    proposal_revision INTEGER,
    proposal_json TEXT,
    payment_reference TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS commercial_order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_key TEXT NOT NULL REFERENCES commercial_orders(lead_key),
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS commercial_order_timeline ON commercial_order_events(lead_key,id DESC);
CREATE TABLE IF NOT EXISTS commercial_deployments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_key TEXT NOT NULL REFERENCES commercial_orders(lead_key),
    job_id TEXT NOT NULL,
    artifact_version INTEGER NOT NULL,
    url TEXT NOT NULL,
    hosting_reference TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('publish','rollback')),
    created_at TEXT NOT NULL,
    FOREIGN KEY(job_id,artifact_version) REFERENCES production_artifacts(request_id,version)
);
CREATE INDEX IF NOT EXISTS commercial_deployments_latest ON commercial_deployments(lead_key,id DESC);
"""


def stage_production_upgrade(connection):
    """Preserve schema 14 requests and their dependent artifacts for mode-aware uniqueness."""
    columns = {row[1] for row in connection.execute("PRAGMA table_info(production_requests)")}
    if not columns or "mode" in columns:
        return ()
    tables = ("production_requests", "production_artifacts", "site_specs")
    existing = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    staged = []
    for table in reversed(tables):
        if table in existing:
            connection.execute(f"CREATE TEMP TABLE old_{table} AS SELECT * FROM {table}")
            connection.execute(f"DROP TABLE {table}")
            staged.append(table)
    return tuple(reversed(staged))


def restore_production_upgrade(connection, tables):
    for table in tables:
        columns = ",".join(row[1] for row in connection.execute(f"PRAGMA temp.table_info(old_{table})"))
        connection.execute(f"INSERT INTO {table}({columns}) SELECT {columns} FROM old_{table}")
        connection.execute(f"DROP TABLE old_{table}")


AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS whatsapp_preferences (
    id INTEGER PRIMARY KEY CHECK(id=1),
    enabled INTEGER NOT NULL DEFAULT 0,
    offer TEXT NOT NULL DEFAULT '',
    template_name TEXT NOT NULL DEFAULT '',
    template_language TEXT NOT NULL DEFAULT 'pt_BR',
    flyer BLOB,
    flyer_type TEXT
);
INSERT OR IGNORE INTO whatsapp_preferences(id) VALUES(1);
CREATE TABLE IF NOT EXISTS whatsapp_threads (
    lead_key TEXT PRIMARY KEY REFERENCES commercial_orders(lead_key),
    phone_id TEXT NOT NULL,
    recipient TEXT NOT NULL,
    first_method TEXT CHECK(first_method IN ('web','flyer')),
    paused INTEGER NOT NULL DEFAULT 0,
    notice TEXT,
    UNIQUE(phone_id, recipient)
);
CREATE TABLE IF NOT EXISTS whatsapp_inbox (
    message_id TEXT PRIMARY KEY,
    lead_key TEXT NOT NULL REFERENCES whatsapp_threads(lead_key),
    received INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS whatsapp_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dedupe_key TEXT UNIQUE NOT NULL,
    lead_key TEXT NOT NULL REFERENCES whatsapp_threads(lead_key),
    kind TEXT NOT NULL CHECK(kind IN ('reply','flyer')),
    payload_json TEXT NOT NULL,
    flyer BLOB,
    flyer_type TEXT,
    send_after INTEGER NOT NULL,
    expires INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','sending','sent','failed','uncertain','cancelled')),
    provider_id TEXT,
    started INTEGER
);
CREATE INDEX IF NOT EXISTS whatsapp_due ON whatsapp_outbox(state, send_after);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS agency_missions (
    id TEXT PRIMARY KEY,
    spec TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('active','paused','ended')),
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agency_cycles (
    id INTEGER PRIMARY KEY,
    mission_id TEXT NOT NULL REFERENCES agency_missions(id),
    slot TEXT NOT NULL,
    state TEXT NOT NULL,
    run_id INTEGER UNIQUE REFERENCES research_runs(id),
    started_at TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    UNIQUE(mission_id,slot)
);
CREATE TABLE IF NOT EXISTS agency_candidates (
    lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key),
    cycle_id INTEGER NOT NULL REFERENCES agency_cycles(id),
    score INTEGER NOT NULL,
    priority INTEGER NOT NULL,
    explanation TEXT NOT NULL,
    preview_error TEXT
);
CREATE INDEX IF NOT EXISTS agency_by_cycle ON agency_candidates(cycle_id);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS agency_offers(
 id INTEGER PRIMARY KEY, body TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS project_briefs(
 lead_key TEXT NOT NULL REFERENCES commercial_orders(lead_key),
 revision INTEGER NOT NULL, body TEXT NOT NULL, offer_id INTEGER REFERENCES agency_offers(id),
 created_at TEXT NOT NULL, PRIMARY KEY(lead_key, revision)
);
CREATE TABLE IF NOT EXISTS project_entries(
 id INTEGER PRIMARY KEY, lead_key TEXT NOT NULL REFERENCES commercial_orders(lead_key),
 kind TEXT NOT NULL, amount INTEGER NOT NULL, reference TEXT NOT NULL,
 month TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS monthly_once ON project_entries(lead_key,month) WHERE kind='monthly';
CREATE UNIQUE INDEX IF NOT EXISTS receipt_once ON project_entries(reference COLLATE NOCASE) WHERE kind='monthly';
CREATE TABLE IF NOT EXISTS agency_slots(
 mission_id TEXT NOT NULL REFERENCES agency_missions(id), slot TEXT NOT NULL,
 requested_at TEXT NOT NULL, PRIMARY KEY(mission_id,slot)
);
CREATE TABLE IF NOT EXISTS cycle_times(
 cycle_id INTEGER PRIMARY KEY REFERENCES agency_cycles(id), finished_at TEXT NOT NULL
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS mission_policy(
 id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mission_reservations(
 cycle INTEGER PRIMARY KEY REFERENCES agency_cycles(id), day TEXT NOT NULL,
 provider TEXT NOT NULL, calls INTEGER NOT NULL, ai INTEGER NOT NULL, rates TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS mission_reservation_day ON mission_reservations(day,provider);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS project_pages(
 job TEXT NOT NULL REFERENCES production_requests(id), version INTEGER NOT NULL,
 fields TEXT NOT NULL, PRIMARY KEY(job,version)
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS reply_terms(
 job INTEGER PRIMARY KEY REFERENCES whatsapp_outbox(id) ON DELETE CASCADE,
 offer INTEGER REFERENCES agency_offers(id), text TEXT NOT NULL
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_chats(
 number TEXT PRIMARY KEY, owner TEXT NOT NULL, lead_key TEXT UNIQUE REFERENCES commercial_orders(lead_key),
 state TEXT NOT NULL, questions INTEGER NOT NULL DEFAULT 0, authorized_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS local_messages(
 id INTEGER PRIMARY KEY, number TEXT NOT NULL REFERENCES local_chats(number),
 kind TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL,
 provider_id TEXT UNIQUE, processed INTEGER
);
CREATE INDEX IF NOT EXISTS local_queue ON local_messages(state, id);
DROP INDEX IF EXISTS local_initial;
CREATE INDEX IF NOT EXISTS local_initial_recipient ON local_messages(number) WHERE kind='initial';
CREATE TABLE IF NOT EXISTS local_guard(singleton INTEGER PRIMARY KEY, next_at INTEGER NOT NULL);
INSERT OR IGNORE INTO local_guard VALUES(1,0);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS managed_sites(
 lead_key TEXT PRIMARY KEY REFERENCES commercial_orders(lead_key), job TEXT UNIQUE NOT NULL REFERENCES production_requests(id),
 version INTEGER NOT NULL, slug TEXT UNIQUE NOT NULL, state TEXT NOT NULL, site TEXT, deploy TEXT,
 acceptance TEXT NOT NULL REFERENCES local_messages(provider_id), created INTEGER NOT NULL, attempts INTEGER DEFAULT 0,
 updated INTEGER DEFAULT 0, note TEXT DEFAULT ''
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_sales (
 number TEXT PRIMARY KEY REFERENCES local_chats(number),
 services TEXT NOT NULL DEFAULT '', phase TEXT NOT NULL DEFAULT 'talk',
 closed_at INTEGER, job TEXT, reason TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS local_permissions (
 owner TEXT NOT NULL, number TEXT NOT NULL, proof TEXT NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY(owner,number)
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS web_greetings(
 lead_key TEXT PRIMARY KEY REFERENCES leads(lead_key) ON DELETE CASCADE,
 number TEXT NOT NULL, owner TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
 state TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS single_web_greeting ON web_greetings((1)) WHERE state='open';
CREATE TABLE IF NOT EXISTS web_preferences(id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL);
INSERT OR IGNORE INTO web_preferences VALUES(1,1);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_voice (
 provider_id TEXT PRIMARY KEY, owner TEXT NOT NULL, number TEXT NOT NULL,
 state TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS local_voice_output (
 job INTEGER PRIMARY KEY REFERENCES local_messages(id) ON DELETE CASCADE, state TEXT NOT NULL
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_briefs(
 number TEXT PRIMARY KEY REFERENCES local_chats(number) ON DELETE CASCADE, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS local_attention(
 id INTEGER PRIMARY KEY, number TEXT NOT NULL REFERENCES local_chats(number) ON DELETE CASCADE,
 kind TEXT NOT NULL, source TEXT NOT NULL, reason TEXT NOT NULL, summary TEXT NOT NULL,
 created INTEGER NOT NULL, acknowledged INTEGER, UNIQUE(number,kind,source)
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_preview_preferences(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), enabled INTEGER NOT NULL DEFAULT 0,
 monthly_limit INTEGER NOT NULL DEFAULT 10
);
INSERT OR IGNORE INTO local_preview_preferences VALUES(1,0,10);
CREATE TABLE IF NOT EXISTS local_preview_deploys(
 job INTEGER PRIMARY KEY REFERENCES local_messages(id) ON DELETE CASCADE,
 number TEXT NOT NULL REFERENCES local_chats(number) ON DELETE CASCADE,
 slug TEXT NOT NULL, site TEXT, deploy TEXT, state TEXT NOT NULL,
 digest TEXT NOT NULL, url TEXT, note TEXT NOT NULL DEFAULT '',
 content BLOB, checked INTEGER NOT NULL DEFAULT 0, link_job INTEGER,
 created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS local_preview_number ON local_preview_deploys(number,job);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_preview_quality(
 job INTEGER PRIMARY KEY REFERENCES local_messages(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending', attempt INTEGER NOT NULL DEFAULT 0,
 html TEXT, image TEXT, digest TEXT, image_digest TEXT, score INTEGER,
 note TEXT NOT NULL DEFAULT '', retry_at INTEGER NOT NULL DEFAULT 0,
 dispatched INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS local_preview_reviews(
 job INTEGER NOT NULL REFERENCES local_preview_quality(job) ON DELETE CASCADE,
 attempt INTEGER NOT NULL, verdict TEXT NOT NULL, evidence TEXT NOT NULL,
 created INTEGER NOT NULL DEFAULT (unixepoch()), PRIMARY KEY(job,attempt)
);
"""

AUTOMATION_SCHEMA += """
CREATE TABLE IF NOT EXISTS local_lookup_attempts(
 job INTEGER PRIMARY KEY REFERENCES local_messages(id) ON DELETE CASCADE,
 attempts INTEGER NOT NULL, next_at INTEGER NOT NULL,
 reason TEXT NOT NULL
);
"""
