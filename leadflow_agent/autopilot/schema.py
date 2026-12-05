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
