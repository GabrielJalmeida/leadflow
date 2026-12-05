from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from leadflow_agent.api import create_app
from leadflow_agent.autopilot.model import GeminiGateway, ModelFailure, ModelResult, SimulationGateway, render
from leadflow_agent.autopilot.store import TaskStore, TaskConflict
from leadflow_agent.autopilot.worker import AutomationWorker
from leadflow_agent.config import Settings
from leadflow_agent.http import HTTPError
from leadflow_agent.models import IdentityStatus, Lead, QueryPlan, ResearchReport, SearchGoal
from leadflow_agent.storage import DB_SCHEMA_VERSION, LeadStore
from leadflow_agent.local_installation import InstallationError, sqlite_metadata


class AutopilotTests(unittest.TestCase):
    def setUp(self):
        self.tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.path = str(Path(self.tmp) / "db.sqlite")
        self.enterContext(patch.dict("os.environ", {"LEADFLOW_DB": self.path, "LEADFLOW_STATE_DIR": str(Path(self.tmp)/"state")}))
        self.now = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)
        lead = Lead("Empresa Teste", city="Teste", phone="13999990000", identity_status=IdentityStatus.MATCHED, identity_confidence=1)
        with closing(LeadStore(self.path)) as store:
            store.save_report(ResearchReport(goal=SearchGoal("teste", "Teste"), plan=QueryPlan([]), leads=[lead],
                queries_executed=[], local_results_seen=1, duplicates_removed=0, started_at="a", finished_at="b"))
            self.key = lead.stored_key
            store.save_review(self.key, "reviewed", "Conferido")
        self.settings = Settings(db_path=self.path, gemini_api_key="test-key")
        self.store = self.enterContext(closing(TaskStore(self.path, lambda: self.now)))

    def create(self, request="r1", mode="simulation", generation=0):
        return self.store.create(self.key, request, mode, "deterministic-v1" if mode == "simulation" else self.settings.gemini_model, generation)[0]

    def claim(self):
        return self.store.claim(self.settings.gemini_model, True)

    def complete(self, claim):
        facts = json.loads(claim["input_json"])
        usage = SimulationGateway().generate(facts, claim["model"])
        return self.store.finish(claim, render(facts, usage), usage, 1)

    def test_dedupe_pause_and_persistence_without_commercial_effects(self):
        task = self.create()
        self.assertIsNone(self.claim())
        self.assertEqual(task["id"], self.create("r2")["id"])
        self.assertEqual(task["id"], self.create("r2")["id"])
        with self.assertRaises(TaskConflict):
            self.create("r2", "gemini")
        self.store.update_settings(False, False, 20)
        self.assertTrue(AutomationWorker().run_once(self.settings))
        with closing(TaskStore(self.path)) as reopened:
            saved = reopened.get(task["id"])
            self.assertEqual(saved["state"], "succeeded")
            self.assertIn("R$ 99", saved["result"]["message"])
            self.assertIn("R$ 49/mês", saved["result"]["message"])
            self.assertIsNone(saved["invocations"][0]["cost_minor"])
            self.assertEqual(reopened.leads.get_lead(self.key)["lifecycle"]["status"], "new")
            self.assertEqual(reopened.leads.list_queue(), [])
            self.assertEqual(reopened.leads.list_interactions(self.key), [])
            self.assertIsNone(reopened.leads.get_proposal(self.key))
            self.assertIsNone(reopened.leads.get_brief(self.key))

    def test_recovery_and_fencing(self):
        task = self.create()
        self.store.update_settings(False, False, 20)
        old = self.claim()
        self.assertIsNotNone(old)
        self.assertIsNone(self.claim())
        self.now += timedelta(seconds=121)
        fresh = self.claim()
        self.assertEqual(fresh["attempts"], 2)
        self.assertFalse(self.complete(old))
        self.assertTrue(self.complete(fresh))
        saved = self.store.get(task["id"])
        self.assertEqual([x["status"] for x in saved["invocations"]], ["unknown", "succeeded"])
        self.assertEqual(saved["state"], "succeeded")

    def test_real_opt_in_budget_and_reservation_recovery(self):
        task = self.create(mode="gemini")
        self.store.update_settings(False, False, 1)
        self.assertIsNone(self.claim())
        self.assertEqual(self.store.get(task["id"])["error_code"], "real_disabled")
        self.store.update_settings(False, True, 1)
        self.store.release(task["id"], self.store.get(task["id"])["revision"])
        self.assertIsNotNone(self.claim())
        self.now += timedelta(seconds=121)
        self.assertIsNone(self.claim())
        saved = self.store.get(task["id"])
        self.assertEqual(saved["error_code"], "budget_exhausted")
        self.assertEqual(saved["invocations"][0]["status"], "unknown")

    def test_cancel_running_discards_result(self):
        task = self.create()
        self.store.update_settings(False, False, 20)
        claim = self.claim()
        current = self.store.get(task["id"])
        self.store.cancel(task["id"], current["revision"])
        self.assertTrue(self.complete(claim))
        saved = self.store.get(task["id"])
        self.assertEqual(saved["state"], "cancelled")
        self.assertIsNone(saved["result"])

    def test_stale_review_blocks_before_finalize(self):
        task = self.create()
        self.store.update_settings(False, False, 20)
        claim = self.claim()
        with closing(LeadStore(self.path)) as leads:
            leads.save_review(self.key, "needs_more", "incomplete")
        self.assertTrue(self.complete(claim))
        self.assertEqual(self.store.get(task["id"])["error_code"], "stale_context")
        with self.assertRaises(TaskConflict):
            self.create("another", generation=1)

    def test_parallel_creation_and_claim(self):
        self.store.update_settings(False, False, 20)
        barrier = threading.Barrier(2)
        results, claims, errors = [], [], []
        def worker(i):
            try:
                with closing(TaskStore(self.path, lambda: self.now)) as store:
                    barrier.wait(timeout=3)
                    results.append(store.create(self.key, f"r{i}", "simulation", "deterministic-v1")[0]["id"])
                    claims.append(store.claim(self.settings.gemini_model, True))
            except Exception as exc:
                errors.append(exc)
        threads = [threading.Thread(target=worker, args=(i,)) for i in range(2)]
        for t in threads: t.start()
        for t in threads: t.join(5)
        self.assertFalse(errors)
        self.assertEqual(len(set(results)), 1)
        self.assertEqual(sum(c is not None for c in claims), 1)

    def test_simulated_api_worker_lifecycle(self):
        with TestClient(create_app()) as client:
            policy = client.get("/api/v1/autopilot/settings").json()
            self.assertTrue(policy["paused"])
            self.assertFalse(policy["real_enabled"])
            self.assertEqual(client.put("/api/v1/autopilot/settings", json={"paused": False, "real_enabled": False, "daily_limit": 20}).status_code, 200)
            body = {"lead_key": self.key, "request_id": "api-test"}
            response = client.post("/api/v1/autopilot/tasks", json=body)
            self.assertEqual(response.status_code, 202)
            task_id = response.json()["id"]
            self.assertEqual(client.post("/api/v1/autopilot/tasks", json=body).status_code, 200)
            self.assertEqual(client.post("/api/v1/autopilot/tasks", json=body, headers={"Origin": "https://outside.example"}).status_code, 403)
            deadline = time.monotonic()+4
            while time.monotonic()<deadline:
                saved = client.get("/api/v1/autopilot/tasks/"+task_id).json()
                if saved["state"] == "succeeded": break
                time.sleep(.05)
            self.assertEqual(saved["state"], "succeeded")
            self.assertEqual(saved["mode"], "simulation")

    def test_invalid_model_output_and_retry(self):
        task = self.create()
        self.store.update_settings(False, False, 20)
        claim = self.claim()
        facts = json.loads(claim["input_json"])
        for invalid in (
            {"angle":"explore_interest", "message_style":"friendly", "evidence_ids":["invented"]},
            {"angle":"explore_interest", "message_style":"friendly", "evidence_ids":[], "price":1},
            {"angle":"improve_existing_presence", "message_style":"friendly", "evidence_ids":[]},
        ):
            with self.assertRaises(ModelFailure):
                render(facts, ModelResult(invalid))
        self.store.finish(claim, None, None, 1, "provider_rate_limit", True)
        self.assertEqual(self.store.get(task["id"])["state"], "retry_scheduled")
        self.assertIsNone(self.claim())
        self.now += timedelta(seconds=20)
        retry = self.claim()
        self.store.finish(retry, None, None, 1, "provider_rate_limit", True)
        self.assertEqual(self.store.get(task["id"])["state"], "failed")

    def test_gemini_adapter_no_raw_contact_and_single_http_request(self):
        claim = self.create()
        facts = json.loads(self.store._row(claim["id"])["input_json"])
        class FakeHttp:
            calls = 0
            def post_json(self, url, **kwargs):
                self.calls += 1
                payload = json.dumps(kwargs["payload"])
                assert "13999990000" not in payload and "Empresa Teste" not in payload
                return {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":json.dumps({"angle":"explore_interest","message_style":"direct","evidence_ids":[]})}]}}],"usageMetadata":{"totalTokenCount":15}}
        http = FakeHttp()
        result = GeminiGateway("test-key", http).generate(facts, self.settings.gemini_model)
        self.assertEqual(http.calls, 1)
        self.assertEqual(result.total_tokens, 15)
        self.assertIn("R$ 99", render(facts, result)["message"])

    def test_migration_backup_and_future_schema_rejection(self):
        self.store.close()
        with sqlite3.connect(self.path) as conn:
            for table in ("automation_requests", "model_invocations", "automation_events", "automation_tasks", "automation_settings"):
                conn.execute(f"DROP TABLE {table}")
            conn.execute("PRAGMA user_version=9")
        with closing(LeadStore(self.path)) as migrated:
            self.assertEqual(migrated.conn.execute("PRAGMA user_version").fetchone()[0], DB_SCHEMA_VERSION)
            self.assertEqual(migrated.get_lead(self.key)["review"]["status"], "reviewed")
        backups = list((Path(self.tmp)/"state"/"backups").glob("*.sqlite3"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(sqlite_metadata(backups[0])["schema"], 9)
        with sqlite3.connect(self.path) as conn:
            conn.execute("PRAGMA user_version=99")
        with self.assertRaises(InstallationError):
            LeadStore(self.path)
        with sqlite3.connect(self.path) as conn:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 99)
