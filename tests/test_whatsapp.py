from contextlib import closing
import hashlib
import hmac
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.error import URLError

from fastapi.testclient import TestClient

from leadflow_agent.api import create_app
from leadflow_agent.autopilot.whatsapp import WhatsAppConfig, WhatsAppWorker, deliver
from leadflow_agent.autopilot.store import TaskStore
from leadflow_agent.config import Settings
from leadflow_agent.models import Lead, QueryPlan, ResearchReport, SearchGoal
from leadflow_agent.storage import LeadStore

PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108000000003a7e9b550000000a"
    "49444154789c636000000002000148afa4710000000049454e44ae426082"
)


class WhatsAppTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.env = {"LEADFLOW_DB": str(self.folder / "test.db"), "LEADFLOW_STATE_DIR": str(self.folder),
                    "LEADFLOW_WA_PHONE_ID": "123", "LEADFLOW_WA_API_VERSION": "v27.0",
                    "LEADFLOW_WA_TOKEN": "placeholder", "LEADFLOW_WA_APP_SECRET": "test-signature",
                    "LEADFLOW_WA_VERIFY_TOKEN": "verify-example"}
        self.enterContext(patch.dict(os.environ, self.env))
        self.enterContext(patch.object(WhatsAppWorker, "start"))
        lead = Lead("Estúdio teste", city="Santos", phone="13990000000")
        with closing(LeadStore(self.env["LEADFLOW_DB"])) as store:
            store.save_report(ResearchReport(goal=SearchGoal("Fotografia", "Santos"), plan=QueryPlan([]),
                                             leads=[lead], queries_executed=[], local_results_seen=1,
                                             duplicates_removed=0, started_at="a", finished_at="b"))
            self.key = lead.stored_key
            store.save_review(self.key, "reviewed", "Conferido")
        self.client = self.enterContext(TestClient(create_app()))
        self.autopilot = f"/api/v1/autopilot/ops/leads/{self.key}"
        self.whatsapp = f"/api/v1/whatsapp/leads/{self.key}"
        self.deliveries = []

    def preferences(self, enabled=True):
        result = self.client.put("/api/v1/whatsapp/settings", json={
            "enabled": enabled, "offer": "A criação custa R$ 99,00.", "template_name": "oferta_sites",
        })
        self.assertEqual(result.status_code, 200, result.text)

    def message(self, identifier, text, *, signing_key=b"test-signature", phone_id="123"):
        data = json.dumps({"object": "whatsapp_business_account", "entry": [{"changes": [{"field": "messages",
            "value": {"metadata": {"phone_number_id": phone_id}, "messages": [{"from": "5513990000000",
                "id": identifier, "timestamp": str(int(time.time())), "text": {"body": text}}]}}]}]}).encode()
        signature = hmac.new(signing_key, data, hashlib.sha256).hexdigest()
        return self.client.post("/webhooks/whatsapp", content=data, headers={"x-hub-signature-256": "sha256=" + signature})

    def deliver(self, config, job):
        self.deliveries.append(job)
        return "wamid.fake"

    def flush(self, sender=None):
        with closing(TaskStore(self.env["LEADFLOW_DB"])) as tasks, tasks.transaction():
            tasks.conn.execute("UPDATE whatsapp_outbox SET send_after=0")
        WhatsAppWorker.run_once(Settings.load(), WhatsAppConfig.load(), sender or self.deliver)

    def test_pause_cancels_responses_and_does_not_replay_after_resume(self):
        self.preferences()
        path="/api/v1/autopilot/control"
        self.assertEqual(self.client.post(self.autopilot+"/start-whatsapp",json={}).status_code,200)
        self.message("q1","Quanto custa?")
        self.assertTrue(self.client.put(path,json={"paused":True}).json()["paused"])
        self.message("q2","Tenho interesse")
        self.flush()
        self.assertFalse(self.client.put(path,json={"paused":False}).json()["paused"])
        self.flush()
        self.assertFalse(self.deliveries)
        self.assertTrue(self.client.get(self.whatsapp).json()["paused"])

    def test_queue_confirm_keeps_message_and_daily_limit(self):
        cap="/api/v1/autopilot/contact-cap"
        self.assertEqual(self.client.put(cap,json={"limit":0}).status_code,422)
        self.assertEqual(self.client.put(cap,json={"limit":1}).status_code,200)
        self.assertEqual(self.client.post(f"/api/v1/leads/{self.key}/queue",json={}).status_code,200)
        self.assertEqual(self.client.post(self.autopilot+"/start-whatsapp",json={}).status_code,200)
        self.assertEqual(self.client.get("/api/v1/queue").json()["count"],1)
        data={"action":"sent","sent_verified":True,"message":"Olá, teste","revision":1}
        response=self.client.post(self.autopilot,json=data)
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(self.client.post(self.autopilot,json=data).status_code,409)
        queue=self.client.get("/api/v1/queue").json()
        self.assertEqual(queue["count"],0)
        self.assertEqual(queue["usage"],dict(limit=1,reserved=0,sent=1))
        with closing(TaskStore(self.env["LEADFLOW_DB"])) as tasks:
            self.assertEqual(tasks.conn.execute("SELECT note FROM lead_interactions WHERE outcome='sent'").fetchone()[0],"Olá, teste")
        self.assertIn("Limite",self.client.post(self.autopilot+"/start-whatsapp",json={}).text)

    def test_reply_only_for_linked_lead_and_deduplicates_webhook(self):
        self.preferences()
        test = self.client.get("/webhooks/whatsapp", params={
            "hub.mode": "subscribe", "hub.challenge": "42", "hub.verify_token": "verify-example",
        })
        self.assertEqual(test.text, "42")
        self.assertEqual(self.message("unlinked", "Quanto custa?").status_code, 200)
        self.flush()
        self.assertEqual(self.deliveries, [])
        self.assertEqual(self.client.post(self.autopilot + "/start-whatsapp", json={}).status_code, 200)
        self.assertEqual(self.message("invalid", "Quanto custa?", signing_key=b"wrong").status_code, 403)
        self.assertEqual(self.message("other-account", "Quanto custa?", phone_id="999").status_code, 200)
        self.assertEqual(self.message("price", "Quanto custa?").status_code, 200)
        self.assertEqual(self.message("price", "Quanto custa?").status_code, 200)
        self.flush()
        self.flush()
        self.assertEqual(len(self.deliveries), 1)
        self.assertIn("R$ 99,00", json.loads(self.deliveries[0]["payload_json"])["text"])
        self.assertEqual(self.message("interest", "Tenho interesse").status_code, 200)
        self.flush()
        order = self.client.get(self.autopilot).json()
        self.assertEqual(order["order"]["contact_state"], "interested")
        self.assertEqual(sum(event["kind"] == "reply" for event in order["events"]), 2)
        self.assertEqual(self.message("human", "Quero falar com um atendente").status_code, 200)
        self.assertTrue(self.client.get(self.whatsapp).json()["paused"])
        self.assertEqual(self.message("after-human", "Quanto custa?").status_code, 200)
        self.flush()
        self.assertEqual(len(self.deliveries), 2)

    def test_manual_flyer_uses_one_approved_template_and_preserves_image_snapshot(self):
        self.preferences(enabled=False)
        put = self.client.put("/api/v1/whatsapp/flyer", content=PNG, headers={"Content-Type": "image/png"})
        self.assertEqual(put.status_code, 200, put.text)
        self.assertEqual(self.client.get("/api/v1/whatsapp/flyer").content, PNG)
        self.assertEqual(self.client.post(self.whatsapp + "/flyer", json={"authorized": False}).status_code, 422)
        for _ in range(2):
            res = self.client.post(self.whatsapp + "/flyer", json={"authorized": True})
            self.assertEqual(res.status_code, 200, res.text)
        self.client.delete("/api/v1/whatsapp/flyer", headers={"Content-Type": "application/json"})
        self.flush()
        self.flush()
        self.assertEqual(len(self.deliveries), 1)
        self.assertEqual(self.deliveries[0]["flyer"], PNG)
        self.assertEqual(json.loads(self.deliveries[0]["payload_json"])["name"], "oferta_sites")
        self.assertEqual(self.client.get(self.whatsapp).json()["flyer_status"], "sent")

    def test_graph_template_payload_contains_uploaded_image_in_the_header(self):
        with patch("leadflow_agent.autopilot.whatsapp.graph_call", side_effect=[
            {"id": "media-123"}, {"messages": [{"id": "wamid.accepted"}]},
        ]) as graph:
            result = deliver(WhatsAppConfig.load(), {
                "kind": "flyer", "recipient": "5513990000000", "flyer_type": "image/png", "flyer": PNG,
                "payload_json": '{"name":"oferta_sites","language":"pt_BR"}',
            })
        self.assertEqual(result, "wamid.accepted")
        self.assertIn(PNG, graph.call_args_list[0].args[2])
        payload = json.loads(graph.call_args_list[1].args[2])
        self.assertEqual(payload["type"], "template")
        self.assertEqual(payload["template"]["components"][0]["parameters"][0]["image"]["id"], "media-123")

    def test_unknown_transport_result_does_not_retry(self):
        self.preferences()
        self.client.post(self.autopilot + "/start-whatsapp", json={})
        self.message("price", "Quanto custa?")
        def uncertain(config, job):
            self.deliveries.append(job)
            raise URLError("simulated timeout")
        self.flush(uncertain)
        self.flush(uncertain)
        self.assertEqual(len(self.deliveries), 1)
        self.assertIn("Conferir envio", self.client.get(self.whatsapp).json()["notice"])

    def test_campaign_policy_does_not_use_draft_policy(self):
        base = '/api/v1/autopilot'
        saved = self.client.put(base + '/mission-policy', json={'tavily': 3, 'gemini': 0})
        self.assertEqual(saved.status_code, 200, saved.text)
        snapshot = self.client.get(base + '/agency').json()
        self.assertEqual(snapshot['budget']['policy']['tavily'], 3)
        self.assertEqual(snapshot['budget']['policy']['gemini'], 0)

    def test_project_terms_and_private_notes_stay_out_of_public_site(self):
        from io import BytesIO
        from zipfile import ZipFile

        self.preferences()
        root = '/api/v1/autopilot/projects'
        path = root + '/client/' + self.key
        offer = dict(revision=0, title='Página única', terms='Apresentação comercial',
                     price='R$ 99', deadline='A combinar', contextual=True)
        self.assertEqual(self.client.put(root + '/offer', json=offer).status_code, 200)
        self.assertEqual(self.client.put(root + '/offer', json=offer).status_code, 409)
        self.client.post(self.autopilot + '/start-whatsapp', json={})
        for i, text in enumerate(['Quanto custa? Já tenho domínio.', 'Tenho interesse',
                                  'Quero vender mais', 'Vendo bolos']):
            self.message('msg-' + str(i), text)
            self.flush()
        self.assertEqual(len(self.deliveries), 4)
        detail = self.client.get(path).json()
        self.assertIn('goal', detail['hints'])
        self.assertIn('services', detail['hints'])
        self.assertEqual(detail['events'][0]['data']['offer_version'], 1)
        brief = dict(detail['brief'], approved=True, services='Bolos', goal='Pedidos',
                     concept='Confeitaria', objections='anotação privada', offer=1)
        self.assertEqual(self.client.put(path + '/brief', json=brief).status_code, 200)
        self.assertEqual(self.client.put(path + '/brief', json=brief).status_code, 409)
        page = dict(revision=1, job_revision=0, headline='Bolos especiais', intro='Confeitaria artesanal.',
                    services='Doces\nBolos <script>', phone='5513999999999', palette='forest', confirmed=True)
        result = self.client.post(path + '/site', json=page)
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(self.client.post(path + '/site', json=page).status_code, 409)
        self.assertEqual(self.client.get(path + '/delivery/1').status_code, 409)
        url = '/api/v1/autopilot/production/requests/' + result.json()['job'] + '/artifacts/1'
        with ZipFile(BytesIO(self.client.get(url).content)) as archive:
            self.assertEqual(archive.namelist(), ['index.html'])
            html = archive.read('index.html').decode()
            self.assertNotIn('anotação privada', html)
            self.assertNotIn('<script>', html)
            self.assertIn('wa.me', html)
