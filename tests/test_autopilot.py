from contextlib import closing
from datetime import datetime, timedelta, timezone
from io import BytesIO
import struct
from zipfile import ZipFile
from zlib import compress, crc32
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

    def test_simulated_conversation_is_durable_idempotent_and_separate_from_sales(self):
        path = f"/api/v1/autopilot/conversations/{self.key}"
        with TestClient(create_app()) as client:
            self.assertEqual(client.get(path).json()["revision"], 0)
            payload = {"action": "reply", "text": "Quanto custa?", "revision": 0, "request_id": "price"}
            first = client.post(path, json=payload)
            self.assertEqual(first.status_code, 200, first.text)
            price = first.json()
            self.assertEqual(price["entries"][0]["intent"], "price")
            self.assertIn("R$ 99,00", price["entries"][0]["draft"])
            self.assertIn("R$ 49,00", price["entries"][0]["draft"])
            self.assertEqual(client.post(path, json=payload).json(), price)
            self.assertEqual(client.post(path, json={**payload, "text": "Outra pergunta"}).status_code, 409)
            self.assertEqual(client.post(path, json={**payload, "request_id": "new"}).status_code, 409)
            proposal = {"action": "proposal", "revision": price["revision"], "request_id": "proposal"}
            self.assertEqual(client.post(path, json=proposal).status_code, 409)

            def reply(message, current, request_id):
                response = client.post(path, json={
                    "action": "reply", "text": message, "revision": current["revision"], "request_id": request_id,
                })
                self.assertEqual(response.status_code, 200, response.text)
                return response.json()

            review = reply("Vocês garantem meu domínio amanhã?", price, "review")
            self.assertEqual(review["state"], "review")
            self.assertIsNone(review["entries"][-1]["draft"])
            interested = reply("Tenho interesse", review, "interest")
            self.assertEqual(interested["state"], "interested")
            drafted = client.post(path, json={**proposal, "revision": interested["revision"]}).json()
            self.assertIn("precisam ser confirmados", drafted["entries"][-1]["draft"])
            deferred = reply("Agora não, mais tarde", drafted, "later")
            self.assertEqual(deferred["state"], "deferred")
            self.assertEqual(client.post(path, json={
                "action": "follow_up", "revision": deferred["revision"], "request_id": "follow-up",
            }).status_code, 409)
            stopped = reply("Não me envie mais mensagens. Quanto custa?", deferred, "optout")
            self.assertEqual(stopped["state"], "opted_out")
            self.assertIsNone(stopped["entries"][-1]["draft"])
            self.assertEqual(client.post(path, json={
                **payload, "request_id": "after-optout", "revision": stopped["revision"],
            }).status_code, 409)

        with TestClient(create_app()) as reopened:
            self.assertEqual(reopened.get(path).json(), stopped)
        self.assertEqual(self.store.leads.get_lead(self.key)["lifecycle"]["status"], "new")
        self.assertEqual(self.store.leads.list_interactions(self.key), [])
        self.assertIsNone(self.store.leads.get_proposal(self.key))

    def test_conversation_schema_migration_preserves_existing_autopilot(self):
        task = self.create()
        with sqlite3.connect(self.path) as conn:
            conn.execute("DROP TABLE simulated_conversation_entries")
            conn.execute("PRAGMA user_version=11")
        with TestClient(create_app()) as client:
            path = f"/api/v1/autopilot/conversations/{self.key}"
            self.assertEqual(client.get(path).json()["entries"], [])
            self.assertEqual(client.get(f"/api/v1/autopilot/tasks/{task['id']}").json()["state"], "queued")
        self.assertEqual(sqlite_metadata(Path(self.path))["schema"], DB_SCHEMA_VERSION)
        backups = list((Path(self.tmp) / "state" / "backups").glob("*.sqlite3"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(sqlite_metadata(backups[0])["schema"], 11)

    def test_whatsapp_launch_uses_settings_without_registering_a_send(self):
        ops = f"/api/v1/autopilot/ops/leads/{self.key}"
        self.store.leads.set_app_settings({"contact_message_template": "Olá {{name}}, mensagem das configurações."})
        with TestClient(create_app()) as client:
            opened = client.post(ops + "/start-whatsapp", json={})
            self.assertEqual(opened.status_code, 200, opened.text)
            self.assertEqual(opened.json()["message"], "Olá Empresa Teste, mensagem das configurações.")
            self.assertEqual(client.post(ops + "/start-whatsapp", json={}).json(), opened.json())
            order = client.get(ops).json()["order"]
            self.assertEqual(order["contact_state"], "approved")
            self.assertEqual(self.store.leads.list_interactions(self.key), [])
            response = client.post(ops, json={"action": "reply", "revision": order["revision"], "text": "Tenho interesse"})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["operation"]["order"]["contact_state"], "interested")
            outcome = client.post(f"/api/v1/autopilot/production/leads/{self.key}",
                                  json={"kind": "site", "mode": "real", "sales_preview": True})
            self.assertEqual(outcome.status_code, 200, outcome.text)
            self.assertEqual(outcome.json()["context"]["brief_revision"], 0)

    def test_real_operation_keeps_its_own_approval_payment_and_delivery_history(self):
        ops = f"/api/v1/autopilot/ops/leads/{self.key}"
        jobs = f"/api/v1/autopilot/production/leads/{self.key}"
        simulation = f"/api/v1/autopilot/conversations/{self.key}"

        def route(job, next_step):
            return f"/api/v1/autopilot/production/requests/{job['id']}/{next_step}"

        def chunk(kind, data):
            return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc32(kind + data))

        png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0))
               + chunk(b"IDAT", compress(b"\x00\x80")) + chunk(b"IEND", b""))

        with TestClient(create_app()) as client:
            revision = 0

            def change(action, expected=200, **body):
                nonlocal revision
                response = client.post(ops, json={"revision": revision, "action": action, **body})
                self.assertEqual(response.status_code, expected, response.text)
                if expected == 200:
                    result = response.json()
                    revision = result["operation"]["order"]["revision"]
                    return result["operation"]

            def produce(job, content):
                received = client.put(route(job, f"artifact?revision={job['revision']}&source=local"), content=content,
                                      headers={"content-type": "application/octet-stream"})
                self.assertEqual(received.status_code, 200, received.text)
                reviewed = client.post(route(job, "review"), json={"revision": received.json()["revision"], "decision": "approve"})
                self.assertEqual(reviewed.status_code, 200, reviewed.text)
                return reviewed.json()

            self.store.leads.save_brief(self.key, {"objective": "Site comercial", "scope": "Portfólio"}, 0)
            self.assertEqual(client.get(ops + "/approach").status_code, 409)
            change("approve", 409, channel="whatsapp")
            change("approve", 422, channel="whatsapp", whatsapp_authorized="true")
            opened = change("approve", channel="whatsapp", website_review="none_verified", whatsapp_authorized=True)
            self.assertEqual(opened["order"]["website_review"], "none_verified")
            self.assertEqual(opened["order"]["website_reference"], "")
            self.assertIn("https://web.whatsapp.com/send?phone=5513999990000&", client.get(ops + "/approach").json()["url"])
            self.assertEqual(client.get("/api/v1/autopilot/ops/pending").json()["items"][0]["lead_key"], self.key)
            self.assertEqual(self.store.leads.list_interactions(self.key), [])
            change("sent", 422, sent_verified=False)
            change("sent", sent_verified=True)
            self.assertEqual(self.store.leads.get_lead(self.key)["lifecycle"]["status"], "contacted")
            self.assertEqual(client.post(ops, json={"action": "sent", "revision": revision - 1, "sent_verified": True}).status_code, 409)
            change("reply", text="Quanto custa?")
            self.assertEqual(client.get(ops).json()["events"][0]["data"]["intent"], "price")
            change("reply", text="Tenho interesse")
            self.assertEqual(client.post(jobs, json={"kind": "site", "mode": "real", "confirm_simulated_sale": True}).status_code, 409)
            self.assertEqual(client.get(simulation).json()["entries"], [])
            client.post(simulation, json={"action": "reply", "text": "Tenho interesse", "revision": 0, "request_id": "s"})
            simulated = client.post(jobs, json={"kind": "concept"}).json()
            real = client.post(jobs, json={"kind": "concept", "mode": "real"}).json()
            self.assertNotEqual(simulated["id"], real["id"])
            self.assertEqual(client.get(jobs).json()["items"], [simulated])
            self.assertEqual(client.get(jobs + "?mode=real").json()["items"], [real])
            produce(real, png)

            proposal = self.store.leads.save_proposal(self.key, {"offer_title": "Landing page", "proposal_text": "Portfólio",
                                                                 "price": "R$ 99", "delivery_time": "A combinar"}, 0)
            change("payment", 409, amount_minor=9900, reference="Banco", bank_verified=True)
            change("accept", 409, proposal_revision=proposal["revision"] + 1, amount_minor=9900, reference="Aceitou")
            change("accept", proposal_revision=proposal["revision"], amount_minor=9900, reference="Aceitou")
            change("payment", 409, amount_minor=4900, reference="Banco", bank_verified=True)
            site = client.post(jobs, json={"kind": "site", "mode": "real"}).json()
            self.assertEqual(site["parent_id"], real["id"])
            files = BytesIO()
            with ZipFile(files, "w") as archive:
                archive.writestr("index.html", "<html lang='pt-BR'><head><title>Teste</title></head><body><h1>Teste</h1></body></html>")
            args = {"artifact_version": 1, "url": "https://example.com/", "hosting_reference": "Provedor / Projeto", "published_verified": True}
            change("publish", 409, **args)
            change("payment", amount_minor=9900, reference="Banco", bank_verified=True)
            change("publish", 409, **args)
            produce(site, files.getvalue())
            change("publish", 422, **{**args, "url": "http://example.com"})
            first = change("publish", **args)["deployments"][0]
            self.assertEqual(first["artifact_version"], 1)
            change("publish", 409, **args)
            self.assertEqual(self.store.leads.get_lead(self.key)["lifecycle"]["status"], "won")
            change("maintenance", note="Atualizar portfólio")
            site = next(job for job in client.get(jobs + "?mode=real").json()["items"] if job["kind"] == "site")
            with ZipFile(BytesIO(client.get(route(site, "package")).content)) as archive:
                self.assertIn("Atualizar portfólio".encode(), archive.read("PROMPT.md"))
            produce(site, files.getvalue())
            change("publish", **{**args, "artifact_version": 2})
            result = change("rollback", deployment_id=first["id"], rollback_verified=True)
            self.assertEqual([(item["kind"], item["artifact_version"]) for item in result["deployments"]],
                             [("rollback", 1), ("publish", 2), ("publish", 1)])
            stopped = change("reply", text="Não me mande mensagens")
            self.assertEqual(stopped["order"]["contact_state"], "opted_out")
            change("outgoing", 409, note="Já enviei")
            self.assertEqual(client.get("/api/v1/autopilot/ops/pending").json()["items"], [])
            self.assertEqual(client.get(jobs).json()["items"], [simulated])

        with TestClient(create_app()) as reopened:
            view = reopened.get(ops).json()
            self.assertEqual(view["order"]["accepted_proposal"]["amount_minor"], 9900)
            self.assertEqual(view["deployments"][0]["kind"], "rollback")

    def test_production_packages_import_review_and_resume_without_commercial_effects(self):
        lead_path = f"/api/v1/autopilot/production/leads/{self.key}"
        conversation_path = f"/api/v1/autopilot/conversations/{self.key}"

        def route(job, tail):
            return f"/api/v1/autopilot/production/requests/{job['id']}/{tail}"

        def chunk(kind, data):
            return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc32(kind + data))

        def png(value):
            return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0)) +
                    chunk(b"IDAT", compress(bytes([0, value]))) + chunk(b"IEND", b""))

        def site_zip(extra=None):
            buffer = BytesIO()
            with ZipFile(buffer, "w") as archive:
                archive.writestr("index.html", """
                    <html lang="pt-BR"><head><meta name="viewport" content="width=device-width">
                    <title>Portfólio</title><link rel="stylesheet" href="assets/style.css"></head>
                    <body><h1>Empresa Teste</h1><img src="assets/foto.png"><img src="ausente.jpg" alt="">
                    <script>console.log('exemplo');</script>
                    <a href="https://example.invalid">Contato</a><form><input name="email"></form></body></html>
                """)
                archive.writestr("assets/style.css", "h1 { color: navy; }")
                archive.writestr("assets/foto.png", png(2))
                if extra:
                    archive.writestr(extra, "invalid member")
            return buffer.getvalue()

        def upload(client, job, contents):
            return client.put(route(job, f"artifact?revision={job['revision']}&source=chatgpt"),
                              content=contents, headers={"Content-Type": "application/octet-stream"})

        def review(client, job, decision, note=""):
            return client.post(route(job, "review"), json={"revision": job["revision"], "decision": decision, "note": note})

        with TestClient(create_app()) as client:
            self.assertEqual(client.post(lead_path, json={"kind": "concept"}).status_code, 409)
            reply = client.post(conversation_path, json={"action": "reply", "text": "Tenho interesse",
                                                       "revision": 0, "request_id": "interest"})
            self.assertEqual(reply.status_code, 200, reply.text)
            self.assertEqual(client.post(lead_path, json={"kind": "concept"}).status_code, 409)
            self.store.leads.save_brief(self.key, {"objective": "Exibir portfólio", "scope": "Uma página",
                                                 "preview_url": "https://example.org/local-preview"}, 0)
            self.assertEqual(client.post(lead_path, json={"kind": "site", "confirm_simulated_sale": True}).status_code, 409)
            with sqlite3.connect(self.path) as conn:
                conn.execute("DROP TABLE production_artifacts")
                conn.execute("DROP TABLE production_requests")
                conn.execute("PRAGMA user_version=12")
            created = client.post(lead_path, json={"kind": "concept"})
            self.assertEqual(created.status_code, 200, created.text)
            backup, = (Path(self.tmp) / "state" / "backups").glob("*.sqlite3")
            self.assertEqual(sqlite_metadata(backup)["schema"], 12)
            concept = created.json()
            self.assertEqual(concept["state"], "waiting_human")
            self.assertEqual(client.post(lead_path, json={"kind": "concept"}).json()["id"], concept["id"])
            package = client.get(route(concept, "package"))
            self.assertIn("attachment", package.headers["content-disposition"])
            with ZipFile(BytesIO(package.content)) as archive:
                self.assertEqual(set(archive.namelist()), {"BRIEFING.json", "PROMPT.md", "SKILL.md"})
                brief = archive.read("BRIEFING.json")
                self.assertIn("Exibir portfólio".encode(), brief)
                self.assertNotIn(b"13999990000", brief)
                self.assertNotIn(b"example.org", brief)

            self.assertEqual(upload(client, concept, b"not PNG").status_code, 422)
            self.assertEqual(upload(client, concept, b"x" * (4 * 1024 * 1024 + 1)).status_code, 413)
            first = upload(client, concept, png(1))
            self.assertEqual(first.status_code, 200, first.text)
            material = first.json()
            self.assertEqual(material["state"], "in_review")
            self.assertEqual(upload(client, concept, png(1)).json(), material)
            self.assertEqual(upload(client, concept, png(2)).status_code, 409)
            self.assertEqual(review(client, material, "changes").status_code, 409)
            changes = review(client, material, "changes", "Aumentar contraste").json()
            self.assertEqual(changes["state"], "revision_requested")
            with ZipFile(BytesIO(client.get(route(changes, "package")).content)) as archive:
                self.assertIn(b"Aumentar contraste", archive.read("PROMPT.md"))

        with TestClient(create_app()) as reopened:
            self.assertEqual(reopened.get(lead_path).json()["items"], [changes])
            self.assertEqual(reopened.get("/api/v1/autopilot/production/pending").json()["items"][0]["id"], concept["id"])
            second = upload(reopened, changes, png(2)).json()
            approved = review(reopened, second, "approve").json()
            self.assertEqual(approved["state"], "approved")
            self.assertEqual([item["version"] for item in approved["artifacts"]], [2, 1])
            self.assertEqual(reopened.post(lead_path, json={"kind": "site"}).status_code, 409)
            site = reopened.post(lead_path, json={"kind": "site", "confirm_simulated_sale": True}).json()
            with sqlite3.connect(self.path) as conn:
                conn.execute("DROP TABLE site_specs")
                conn.execute("PRAGMA user_version=13")
            spec_path = route(site, "site-spec")
            default = reopened.get(spec_path)
            self.assertEqual(default.status_code, 200, default.text)
            self.assertEqual(default.json()["revision"], 0)
            self.assertIn(13, [sqlite_metadata(path)["schema"]
                               for path in (Path(self.tmp) / "state" / "backups").glob("*.sqlite3")])
            fields = {"revision": 0, "headline": "Portfólio Teste", "intro": "Projetos selecionados",
                      "accent": "#123456", "section": "portfolio"}
            saved = reopened.put(spec_path, json=fields)
            self.assertEqual(saved.status_code, 200, saved.text)
            self.assertEqual(saved.json()["sections"], ["hero", "portfolio", "footer"])
            self.assertEqual(reopened.put(spec_path, json=fields).json(), saved.json())
            self.assertEqual(reopened.put(spec_path, json={**fields, "headline": "Desatualizado"}).status_code, 409)
            with ZipFile(BytesIO(reopened.get(route(site, "package")).content)) as archive:
                self.assertEqual(archive.read("conceito-aprovado.png"), png(2))
                self.assertEqual(json.loads(archive.read("SITE_SPEC.json"))["revision"], 1)
            with ZipFile(BytesIO(reopened.get(route(site, "site-draft")).content)) as archive:
                self.assertIn(b"<h1>Portf", archive.read("index.html"))
                self.assertEqual(json.loads(archive.read("SITE_SPEC.json"))["settings"]["accent"], "#123456")
            next_spec = reopened.put(spec_path, json={**fields, "revision": 1, "intro": "Nova apresentação"})
            self.assertEqual(next_spec.status_code, 200, next_spec.text)
            with sqlite3.connect(self.path) as conn:
                revisions = conn.execute("SELECT revision FROM site_specs WHERE request_id=? ORDER BY revision", (site["id"],))
                self.assertEqual(revisions.fetchall(), [(1,), (2,)])
            for entry in ("../escaped.html", "setup.exe", "assets/site.svg", "nested/site.zip"):
                self.assertEqual(upload(reopened, site, site_zip(entry)).status_code, 422, entry)
            site_bytes = site_zip()
            website = upload(reopened, site, site_bytes).json()
            self.assertEqual(website["state"], "in_review")
            self.assertEqual(reopened.put(spec_path, json={**fields, "revision": 2}).status_code, 409)
            self.assertEqual(reopened.get(spec_path).json()["revision"], 2)
            preview = reopened.get(route(website, "site-preview?version=1"))
            self.assertEqual(preview.status_code, 200, preview.text[:140])
            self.assertIn("sandbox;", preview.headers["content-security-policy"])
            self.assertIn("default-src 'none'", preview.headers["content-security-policy"])
            self.assertIn("image/png;base64", preview.text)
            self.assertIn("color: navy", preview.text)
            self.assertNotIn("<script", preview.text)
            self.assertNotIn("example.invalid", preview.text)
            self.assertNotIn("<form", preview.text)
            report = reopened.get(route(website, "site-report?version=1")).json()
            self.assertEqual(report["title"], "Portfólio")
            self.assertEqual(report["h1_count"], 1)
            self.assertEqual(report["images_without_alt"], 1)
            self.assertEqual(report["missing_local_paths"], ["ausente.jpg"])
            artifact = reopened.get(route(website, "artifacts/1"))
            self.assertEqual(artifact.headers["content-type"], "application/octet-stream")
            self.assertEqual(artifact.content, site_bytes)
            closed = reopened.post(conversation_path, json={
                "action": "reply", "text": "Não me envie mensagens",
                "revision": reply.json()["revision"], "request_id": "close-production",
            })
            self.assertEqual(closed.status_code, 200, closed.text)
            self.assertEqual(review(reopened, website, "approve").status_code, 409)
            self.assertEqual(reopened.get(route(site, "package")).status_code, 409)
            self.assertEqual(reopened.get("/api/v1/autopilot/production/pending").json()["items"], [])

        self.assertEqual(self.store.leads.get_lead(self.key)["lifecycle"]["status"], "new")
        self.assertEqual(self.store.leads.list_interactions(self.key), [])
        self.assertIsNone(self.store.leads.get_proposal(self.key))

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
