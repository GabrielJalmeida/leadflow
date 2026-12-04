from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from leadflow_agent.api import create_app
from leadflow_agent.models import Lead, QueryPlan, ResearchReport, SearchGoal
from leadflow_agent.storage import LeadStore


class CommercialPhaseTests(TestCase):
    def setUp(self):
        temporary = self.enterContext(TemporaryDirectory())
        self.db = str(Path(temporary) / "commercial.sqlite")
        self.enterContext(patch.dict("os.environ", {"LEADFLOW_DB": self.db}))
        store = LeadStore(self.db)
        try:
            leads = [
                Lead("Marcenaria Aurora", city="Praia Grande", state="SP", phone="13999991111"),
                Lead("Vidraçaria Horizonte", city="Praia Grande", state="SP", phone="13999992222"),
            ]
            store.save_report(ResearchReport(
                goal=SearchGoal("marcenaria", "Praia Grande"), plan=QueryPlan([]), leads=leads,
                queries_executed=[], local_results_seen=2, duplicates_removed=0, started_at="a", finished_at="b",
            ))
            store.update_lifecycle(leads[0].stored_key, "accepted", "Decisão comercial")
            # Simulate an installed base from Patch 04 before the additive upgrade.
            with store.conn:
                for table in ("lead_archives", "lead_reviews", "lead_briefs", "settings_versions"):
                    store.conn.execute(f"DROP TABLE {table}")
                store.conn.execute("PRAGMA user_version=8")
        finally:
            store.close()
        self.key = leads[0].stored_key
        self.url = f"/api/v1/leads/{self.key}"
        self.other = f"/api/v1/leads/{leads[1].stored_key}"

    def test_restore_preserves_stage_note_queue_and_history_across_restart(self):
        with TestClient(create_app()) as client:
            self.assertEqual(client.post(f"{self.url}/queue", json={"message": "Mensagem salva"}).status_code, 200)
            self.assertEqual(client.post(f"{self.url}/follow-up", json={"follow_up_at": "2026-12-08T10:00:00Z", "note": "Retornar"}).status_code, 200)
            self.assertEqual(client.post(f"{self.url}/interactions", json={"outcome": "Anotação"}).status_code, 200)
            archived = client.post(f"{self.url}/lifecycle", json={"status": "hidden"}).json()["lead"]
            self.assertEqual(archived["archive"]["previous_status"], "queued")
            self.assertEqual(client.get("/api/v1/queue").json()["count"], 0)
            self.assertEqual(client.post(f"{self.url}/queue", json={}).status_code, 409)

        with TestClient(create_app()) as client:
            archived = client.get("/api/v1/leads?status_filter=hidden").json()["leads"][0]
            restored = client.post(f"{self.url}/restore", json={"token": archived["archive"]["token"]})
            self.assertEqual(restored.status_code, 200)
            state = restored.json()["lead"]["lifecycle"]
            self.assertEqual(state["status"], "queued")
            self.assertEqual(state["note"], "Decisão comercial")
            self.assertEqual(state["follow_up_note"], "Retornar")
            self.assertEqual(client.get("/api/v1/queue").json()["items"][0]["message"], "Mensagem salva")
            self.assertEqual(client.get(f"{self.url}/interactions").json()["items"][0]["outcome"], "Anotação")
            self.assertEqual(client.post(f"{self.url}/restore", json={"token": archived["archive"]["token"]}).status_code, 409)

    def test_stale_undo_cannot_restore_a_newer_archive(self):
        with TestClient(create_app()) as client:
            first = client.post(f"{self.url}/lifecycle", json={"status": "ignored"}).json()["lead"]
            second = client.post(f"{self.url}/lifecycle", json={"status": "hidden"}).json()["lead"]
            self.assertNotEqual(first["archive"]["token"], second["archive"]["token"])
            self.assertEqual(client.post(f"{self.url}/restore", json={"token": first["archive"]["token"]}).status_code, 409)
            restored = client.post(f"{self.url}/restore", json={"token": second["archive"]["token"]})
            self.assertEqual(restored.json()["lead"]["lifecycle"]["status"], "accepted")

    def test_manual_review_separate_from_evidence_and_drafts_are_per_lead(self):
        with TestClient(create_app()) as client:
            result = client.put(f"{self.url}/review", json={"status": "reviewed", "note": "Conferi a empresa"})
            self.assertEqual(result.status_code, 200)
            lead = result.json()["lead"]
            self.assertEqual(lead["identity"]["status"], "unverified")
            self.assertEqual(lead["lifecycle"]["status"], "accepted")
            self.assertEqual(lead["review"]["note"], "Conferi a empresa")
            brief = {"objective": "Mostrar portfólio", "scope": "Catálogo e orçamento", "preview_url": "https://preview.example/aurora", "expected_revision": 0}
            saved = client.put(f"{self.url}/brief", json=brief)
            self.assertEqual(saved.status_code, 200)
            self.assertEqual(saved.json()["brief"]["revision"], 1)
            self.assertEqual(client.put(f"{self.url}/brief", json={**brief, "scope": "Alteração de outra aba"}).status_code, 409)
            for bad_url in ("ftp://example.net/site", "https://nome:senha@example.net/site"):
                self.assertEqual(client.put(f"{self.url}/brief", json={**brief, "preview_url": bad_url}).status_code, 422)
            self.assertEqual(client.get(f"{self.other}/brief").json(), {"brief": None})
            self.assertEqual(client.get(f"{self.url}/proposal").json(), {"proposal": None})
        with TestClient(create_app()) as client:
            self.assertEqual(client.get(f"{self.url}/brief").json()["brief"]["scope"], "Catálogo e orçamento")
            self.assertEqual(client.get("/api/v1/leads?status_filter=accepted").json()["leads"][0]["review"]["status"], "reviewed")

    def test_template_history_keeps_old_values_without_recording_provider_preferences(self):
        with TestClient(create_app()) as client:
            settings = client.get("/api/v1/settings").json()["settings"]
            self.assertEqual(client.get("/api/v1/settings/template-versions").json()["versions"], [])
            update = {**settings, "prototype_prompt_template": "Prototipe {{name}}", "prototype_ai": "lovable"}
            self.assertEqual(client.put("/api/v1/settings", json=update).status_code, 200)
            self.assertEqual(client.put("/api/v1/settings", json=update).status_code, 200)
            versions = client.get("/api/v1/settings/template-versions").json()["versions"]
            self.assertEqual(len(versions), 1)
            self.assertEqual(versions[0]["templates"]["prototype_prompt_template"], settings["prototype_prompt_template"])
            self.assertNotIn("prototype_ai", versions[0]["templates"])
