from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from leadflow_agent.api import create_app
from leadflow_agent.models import Lead, QueryPlan, ResearchReport, SearchGoal
from leadflow_agent.storage import LeadStore


class ProposalWorkflowTests(TestCase):
    def setUp(self):
        temp = self.enterContext(TemporaryDirectory())
        self.path = str(Path(temp) / "test.sqlite")
        self.enterContext(patch.dict("os.environ", {"LEADFLOW_DB": self.path}))
        store = LeadStore(self.path)
        lead = Lead("Empresa teste", city="Praia Grande", state="SP")
        store.save_report(ResearchReport(
            goal=SearchGoal("marcenaria", "Praia Grande"), plan=QueryPlan([]),
            leads=[lead], queries_executed=[], local_results_seen=1,
            duplicates_removed=0, started_at="a", finished_at="b",
        ))
        # Reopen a version 7 database with no proposal table.
        with store.conn:
            store.conn.execute("DROP TABLE lead_proposals")
            store.conn.execute("PRAGMA user_version=7")
        store.close()
        self.key = lead.stored_key
        self.url = f"/api/v1/leads/{self.key}/proposal"

    def test_proposal_persists_through_restart_and_conflicts_do_not_overwrite(self):
        with TestClient(create_app()) as client:
            self.assertIsNone(client.get(self.url).json()["proposal"])
            initial = {"offer_title": "Site institucional", "notes": "Uso interno", "expected_revision": 0}
            saved = client.put(self.url, json=initial)
            self.assertEqual(saved.status_code, 200)
            self.assertEqual(saved.json()["proposal"]["revision"], 1)
            self.assertEqual(client.put(self.url, json=initial).json(), saved.json())

        with TestClient(create_app()) as client:
            current = client.get(self.url).json()["proposal"]
            self.assertEqual(current["notes"], "Uso interno")
            conflict = client.put(self.url, json={"offer_title": "Uma aba antiga", "expected_revision": 0})
            self.assertEqual(conflict.status_code, 409)
            self.assertEqual(client.get(self.url).json()["proposal"], current)
            newer = client.put(self.url, json={"offer_title": "Nova oferta", "expected_revision": 1})
            self.assertEqual(newer.json()["proposal"]["revision"], 2)
            self.assertEqual(client.put("/api/v1/leads/ausente/proposal", json=initial).status_code, 404)
            self.assertEqual(client.put(self.url, json=initial, headers={"Origin": "https://example.invalid"}).status_code, 403)

    def test_due_follow_up_is_parsed_with_its_timezone(self):
        with TestClient(create_app()) as client:
            timezone_br = timezone(timedelta(hours=-3))
            date = datetime.now(timezone_br) - timedelta(minutes=2)
            result = client.post(f"/api/v1/leads/{self.key}/follow-up", json={"follow_up_at": date.isoformat()})
            self.assertEqual(result.status_code, 200)
            due = client.get("/api/v1/follow-ups?due_only=true").json()
            self.assertEqual(due["items"][0]["lead_key"], self.key)
