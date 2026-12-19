"""Local integration tests. No real provider or customer traffic."""
import os
import unittest
from contextlib import closing
from tempfile import TemporaryDirectory
from unittest.mock import patch
from fastapi.testclient import TestClient
from leadflow_agent.api import create_app
from leadflow_agent.autopilot.director import Mission, prioritize
from leadflow_agent.autopilot.store import TaskStore
from leadflow_agent.autopilot.whatsapp import WhatsAppWorker, WhatsAppConfig
from leadflow_agent.autopilot.conversation import classify
from leadflow_agent.autopilot.wa_connection import signals
from leadflow_agent.models import Lead, Evidence, WebsiteStatus, IdentityStatus, SearchGoal, QueryPlan, ResearchReport
from leadflow_agent.storage import LeadStore

BASE='/api/v1/whatsapp/connection/'
MODULE='leadflow_agent.autopilot.wa_installer.'
LOCAL='/api/v1/autopilot/control'


class IntegrationTests(unittest.TestCase):
    def setUp(self):
        d=self.enterContext(TemporaryDirectory())
        self.path=d+'/test.sqlite'
        self.enterContext(patch.dict(os.environ,dict(LEADFLOW_DB=self.path,LEADFLOW_STATE_DIR=d,
            LEADFLOW_WA_PHONE_ID='123',LEADFLOW_WA_API_VERSION='v27.0',LEADFLOW_WA_TOKEN='example-private',
            LEADFLOW_WA_APP_SECRET='example-signature',LEADFLOW_WA_VERIFY_TOKEN='example-verify'),clear=True))
        self.enterContext(patch.object(WhatsAppWorker,'start'))
        self.enterContext(patch.dict(signals,{},clear=True))
        self.client=self.enterContext(TestClient(create_app()))
        self.graph=self.enterContext(patch(MODULE+'graph'))
        self.number=self.enterContext(patch(MODULE+'verify_number'))
        self.graph.return_value={'data':[{'id':'123','display_phone_number':'Test'}]}

    def test_no_credentials_returned_or_changed(self):
        before=WhatsAppConfig.load()
        response=self.client.post(BASE+'discover',json={'waba':'234'})
        self.assertEqual(response.json()['options'][0]['phone'],'123')
        self.assertNotIn('example-private',response.text)
        self.assertEqual(before,WhatsAppConfig.load())

    def test_discovery_rejects_cross_site(self):
        result=self.client.post(BASE+'discover',json={},headers={'sec-fetch-site':'cross-site'})
        self.assertEqual(result.status_code,403)
        self.graph.assert_not_called()

    def test_validation_masks_credentials(self):
        r=self.client.post(BASE+'prepare',json={'token':'example-private','waba':'wrong'})
        self.assertEqual(r.status_code,422)
        self.assertNotIn('example-private',r.text)

    def test_account_mismatch_cannot_replace_connection(self):
        self.graph.side_effect=[{'id':'999'},{'data':[{'id':'123'}]}]
        with patch('leadflow_agent.autopilot.whatsapp_api.replace_connection') as replace:
            r=self.client.post(BASE+'prepare',json={'token':'new','secret':'new','waba':'234','phone':'999','previous':'123'})
            self.assertEqual(r.status_code,409)
            replace.assert_not_called()

    def test_check_does_not_save_or_rotate_credentials(self):
        self.graph.side_effect=[{'id':'123'},{'data':[{'id':'123'}]}]
        with patch('leadflow_agent.autopilot.whatsapp_api.replace_connection') as replace:
            r=self.client.post(BASE+'prepare',json={'waba':'234','phone':'123','previous':'123'})
            self.assertEqual(r.status_code,200,r.text)
            self.assertNotIn('example-verify',r.text)
            replace.assert_not_called()

    def test_no_remote_write_without_confirmation_or_stale_tunnel(self):
        data=dict(waba='234',phone='123',url='https://old.trycloudflare.com/webhooks/whatsapp')
        self.assertEqual(self.client.post(BASE+'route',json=data).status_code,422)
        self.assertEqual(self.client.post(BASE+'route',json=dict(data,confirmed=True)).status_code,409)
        self.assertFalse(any('payload' in c.kwargs for c in self.graph.call_args_list))

    def test_confirmed_route_is_not_an_incoming_message(self):
        url='https://test.trycloudflare.com/webhooks/whatsapp'
        self.graph.side_effect=[self.graph.return_value,{'success':True}]
        with patch(MODULE+'tunnel.status',return_value=dict(running=True,url=url)):
            r=self.client.post(BASE+'route',json=dict(phone='123',waba='234',url=url,confirmed=True))
        self.assertEqual(r.status_code,200)
        self.assertEqual(self.graph.call_args.kwargs['payload']['override_callback_uri'],url)
        self.assertIn('subscribed',signals)
        self.assertNotIn('incoming',signals)

    def test_local_diagnosis(self):
        r=self.client.post(BASE+'diagnose',json={'issue':'existing'})
        self.assertEqual(r.json(),{'ai':False,'action':'coexist'})

    def test_pause_survives_reopen(self):
        self.assertFalse(self.client.get(LOCAL).json()['paused'])
        self.assertEqual(self.client.put(LOCAL,json={'paused':'false'}).status_code,422)
        self.assertTrue(self.client.put(LOCAL,json={'paused':True}).json()['paused'])
        with closing(TaskStore(self.path)) as store:
            self.assertTrue(store.agency_paused())
            self.assertNotIn('agency_paused',store.leads.get_app_settings())
        self.assertFalse(self.client.put(LOCAL,json={'paused':False}).json()['paused'])

    def test_stop(self):
        for text in ['pare','sair','remover','não quero!']:
            self.assertEqual(classify(text),'opt_out')

    def test_prioritize_enqueues_only_eligible_once(self):
        a=Lead('Loja A',city='Santos',phone='13990000000',identity_status=IdentityStatus.MATCHED,identity_confidence=1,
               website_status=WebsiteStatus.NOT_FOUND,evidence=[Evidence('investigation','website_not_found',target_field='website')])
        b=Lead('Loja B',city='Santos',phone='13990000001',identity_status=IdentityStatus.MISMATCH)
        with closing(LeadStore(self.path)) as storage:
            run=storage.save_report(ResearchReport(goal=SearchGoal('teste','Santos'),plan=QueryPlan([]),leads=[a,b],
                queries_executed=[],local_results_seen=2,duplicates_removed=0,started_at='a',finished_at='b'))
        mission=Mission(id='a'*32,segment='lojas',city='Santos',target=2,calls=2,provider='brave',auto_queue=True)
        with closing(TaskStore(self.path)) as tasks:
            with tasks.transaction():
                tasks.conn.execute("INSERT INTO agency_missions VALUES(?,?,'paused','a')",(mission.id,mission.model_dump_json()))
                tasks.conn.execute("INSERT INTO agency_cycles VALUES(1,?,'x','assessing',?,'a','')",(mission.id,run))
            for _ in range(2):
                prioritize(tasks,dict(id=1,run_id=run),mission)
            from leadflow_agent.autopilot.local_wa import last_triage
            report = last_triage(tasks.conn)
            self.assertIn("1 × Na fila de contato", report)
            self.assertIn("1 × Aguardando evidência de identidade", report)
            self.assertNotIn("139900", report)
            self.assertEqual([i['lead_key'] for i in tasks.leads.list_queue()],[a.stored_key])
            from leadflow_agent.autopilot.operations import OperationsStore
            ops=OperationsStore(tasks)
            self.assertTrue(ops.checked_for_manual_chat(tasks.leads.get_lead(a.stored_key)))
            self.assertFalse(ops.checked_for_manual_chat(tasks.leads.get_lead(b.stored_key)))
            self.assertEqual(ops.start_whatsapp(a.stored_key)['channel'],'whatsapp')
            self.assertIsNone(tasks.leads.get_lead(a.stored_key)['review'])
            self.assertEqual(ops.row(a.stored_key)['permission_reference'],'')
            self.assertEqual(tasks.conn.execute('SELECT COUNT(*) FROM whatsapp_outbox').fetchone()[0],0)

    def test_ui_palette(self):
        import re
        from pathlib import Path
        src=Path(__file__).resolve().parents[1]/"frontend"/"src"
        self.assertTrue((src/"styles"/"tokens.css").is_file())
        for css in src.rglob("*.css"):
            if css.name!="tokens.css":
                self.assertIsNone(re.search(r"#[a-f0-9]{3,8}\b",css.read_text(encoding="utf-8"),re.I),css.name)

    def test_upgrade_preserves_queue_and_table_structure(self):
        import sqlite3
        from leadflow_agent.storage import DB_SCHEMA_VERSION
        path=self.path+".legacy"
        with closing(LeadStore(path)) as db:
            lead=Lead('Loja Legada',city='Santos',phone='13990000000')
            db.save_report(ResearchReport(goal=SearchGoal('teste','Santos'),plan=QueryPlan([]),leads=[lead],
                queries_executed=[],local_results_seen=1,duplicates_removed=0,started_at='a',finished_at='b'))
            db.enqueue_contact(lead.stored_key,'Mensagem preservada')
            db.conn.execute('DROP TABLE app_settings')
            db.conn.execute('DROP TABLE lead_interactions')
            db.conn.execute(f'PRAGMA user_version={DB_SCHEMA_VERSION-1}')
            db.conn.commit()
        with closing(LeadStore(path)) as upgraded, closing(LeadStore(self.path)) as fresh:
            self.assertEqual(upgraded.list_queue()[0]['message'],'Mensagem preservada')
            for name in ('contact_queue','app_settings','lead_interactions'):
                sql=f'PRAGMA table_info({name})'
                self.assertEqual(upgraded.conn.execute(sql).fetchall(),fresh.conn.execute(sql).fetchall())
