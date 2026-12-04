from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import time
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from leadflow_agent.agent import LeadResearchAgent
from leadflow_agent.api import create_app
from leadflow_agent.models import Lead
from leadflow_agent.runtime import BudgetKind


class SearchProgressTests(TestCase):
    def wait_for_terminal(self, client, url):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            snapshot = client.get(url).json()
            if snapshot["status"] not in {"queued", "running", "cancelling"}:
                return snapshot
            time.sleep(0.01)
        self.fail("Run did not finish")

    def test_live_snapshot_and_final_counters(self):
        for cancel in (False, True):
            with self.subTest(cancel=cancel), TemporaryDirectory() as temp:
                self.check_run(str(Path(temp) / "progress.sqlite"), cancel)

    def check_run(self, db_path, cancel):
        entered = threading.Event()
        proceed = threading.Event()

        def build_agent(_settings, *, run_controller, **_kwargs):
            class Source:
                name = "fixture"

                def search_places(self, query, goal, *, count=20):
                    run_controller.consume(BudgetKind.SEARCH)
                    entered.set()
                    if not proceed.wait(4):
                        raise TimeoutError("fixture search was not released")
                    return [Lead("Marcenaria Teste", city=goal.city, state=goal.state, phone="13999991111")]

            return "fixture", LeadResearchAgent(local_search=Source(), run_controller=run_controller)

        with patch.dict("os.environ", {"LEADFLOW_DB": db_path}), patch(
            "leadflow_agent.search_service.build_agent", side_effect=build_agent
        ), TestClient(create_app()) as client:
            response = client.post("/api/v1/runs", json={
                "segment": "marcenaria", "city": "Praia Grande", "state": "SP",
                "raw_discovery": True, "limit": 3, "max_queries": 1, "fulfill_quota": False,
                "features": {"investigate": False, "audit_websites": False},
                "budgets": {"max_search_calls": 4},
            })
            self.assertEqual(response.status_code, 202)
            url = f"/api/v1/runs/{response.json()['id']}"
            try:
                self.assertTrue(entered.wait(2))
                snapshot = client.get(url).json()
                self.assertEqual(snapshot["status"], "running")
                self.assertEqual(snapshot["progress"]["stage"], "discovery")
                self.assertEqual(snapshot["progress"]["budget"]["search"], {"used": 1, "limit": 4})
                self.assertEqual(snapshot["progress"]["queries"], 0)
                self.assertIsNone(snapshot["progress"]["eligible"])
                if cancel:
                    self.assertEqual(client.post(f"{url}/cancel").json()["status"], "cancelling")
            finally:
                proceed.set()
            final = self.wait_for_terminal(client, url)
            self.assertEqual(final["status"], "cancelled" if cancel else "partial_results")
            self.assertEqual(final["progress"]["stage"], "saving")
            self.assertEqual(final["progress"]["queries"], 1)
            self.assertEqual(final["progress"]["candidates"], 1)
            self.assertEqual(final["progress"]["eligible"], 1)
            payload = client.get(f"{url}/result").json()["result"]
            self.assertEqual(payload["run"]["returned_results"], 1)
            self.assertEqual(payload["run"]["usage"]["search_calls"], 1)
