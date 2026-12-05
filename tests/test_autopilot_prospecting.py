from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from leadflow_agent.api import create_app
from leadflow_agent.autopilot.prospecting import ProspectingStore, assess
from leadflow_agent.autopilot.store import TaskStore, TaskConflict, TaskMissing
from leadflow_agent.autopilot.worker import AutomationWorker
from leadflow_agent.config import Settings
from leadflow_agent.models import Lead, Evidence, WebsiteStatus, IdentityStatus, SearchGoal, QueryPlan, ResearchReport
from leadflow_agent.storage import LeadStore, DB_SCHEMA_VERSION
from leadflow_agent.local_installation import sqlite_metadata


class ProspectingTests(unittest.TestCase):
    def setUp(self):
        self.tmp=self.enterContext(tempfile.TemporaryDirectory())
        self.path=str(Path(self.tmp)/"base.sqlite")
        self.enterContext(patch.dict("os.environ", {"LEADFLOW_DB":self.path,"LEADFLOW_STATE_DIR":str(Path(self.tmp)/"state")}, clear=True))
        self.a=Lead("Empresa Alfa", city="Cidade", identity_status=IdentityStatus.MATCHED, identity_confidence=1,
                    website_status=WebsiteStatus.NOT_FOUND, rating=4.7, review_count=12,
                    evidence=[Evidence("investigation","website_not_found",target_field="website",detail="Busca sem site identificado"),
                              Evidence("local","local_search",url="https://example.test/alpha")])
        self.b=Lead("Empresa Beta", city="Cidade", identity_status=IdentityStatus.PROBABLE_MATCH, identity_confidence=.8, socials=["https://instagram.com/beta"])
        self.c=Lead("Empresa Gama", city="Cidade", identity_status=IdentityStatus.MISMATCH)
        self.d=Lead("Empresa Outra", city="Outra")
        with closing(LeadStore(self.path)) as store:
            def save(leads):
                return store.save_report(ResearchReport(goal=SearchGoal("teste","Cidade",limit=10), plan=QueryPlan([]), leads=leads,
                    queries_executed=[], local_results_seen=len(leads), duplicates_removed=0, started_at="a", finished_at="b", run_status="partial_results"))
            self.run=save([self.a,self.b,self.c])
            self.other=save([self.d])
            store.save_review(self.a.stored_key,"reviewed","Conferido")
        self.tasks=self.enterContext(closing(TaskStore(self.path)))
        self.store=ProspectingStore(self.tasks)
        self.a_key=self.a.stored_key; self.b_key=self.b.stored_key; self.c_key=self.c.stored_key

    def item(self,key):
        return next(i for i in self.store.view(self.run)["items"] if i["lead"]["lead_key"]==key)

    def test_scores_evidence_and_unknown_not_absence(self):
        self.assertEqual(self.item(self.a_key)["assessment"]["score"],30)
        self.assertEqual(self.item(self.b_key)["assessment"]["score"],0)
        self.assertEqual(self.item(self.b_key)["assessment"]["coverage"],0)
        self.assertTrue(self.item(self.a_key)["draft_eligible"])
        self.assertFalse(self.item(self.b_key)["draft_eligible"])
        self.assertFalse(self.item(self.c_key)["draft_eligible"])
        self.assertEqual(self.store.runs()[1]["lead_count"],3)
        self.assertEqual(self.store.runs()[1]["run_status"],"partial_results")

    def test_no_website_requires_investigator_evidence_and_identity(self):
        base=self.tasks.leads.get_lead(self.a_key)
        value={**base,"evidence":[]}
        self.assertEqual(assess(value,{}, {})["score"],0)
        value={**base,"identity":{"status":"mismatch"}}
        self.assertEqual(assess(value,{}, {})["score"],0)
        value={**base,"website":{"status":"unreachable","url":"https://test.example"}}
        self.assertEqual(assess(value,{}, {})["score"],0)

    def test_manual_observation_idempotent_versioned_and_stale(self):
        first=self.store.evaluate_run(self.run)
        self.assertEqual(first["counts"]["assessed"],3)
        self.store.evaluate_run(self.run)
        self.assertEqual(self.tasks.conn.execute("SELECT COUNT(*) FROM commercial_assessments").fetchone()[0],3)
        self.store.observe(self.a_key,"ads","confirmed","Observado na biblioteca de anúncios; fixture")
        self.store.observe(self.a_key,"ads","confirmed","Observado na biblioteca de anúncios; fixture")
        self.assertEqual(self.tasks.conn.execute("SELECT COUNT(*) FROM commercial_signals").fetchone()[0],1)
        item=self.item(self.a_key)
        self.assertEqual(item["assessment"]["score"],55)
        self.assertEqual(item["assessment_state"],"stale")
        self.assertEqual(self.store.batch_drafts(self.run,[self.a_key])["blocked"],1)
        self.store.evaluate_run(self.run)
        self.assertEqual(self.item(self.a_key)["assessment_state"],"saved")
        self.assertEqual(self.tasks.conn.execute("SELECT COUNT(*) FROM commercial_assessments").fetchone()[0],4)
        self.store.observe(self.a_key,"ads","unknown","")
        self.assertEqual(self.item(self.a_key)["assessment"]["score"],30)
        self.assertEqual(self.tasks.conn.execute("SELECT COUNT(*) FROM commercial_signals").fetchone()[0],2)

    def test_weights_threshold_and_negative_evidence_coverage(self):
        for key in ("ads", "digital_activity", "landing_fit", "new_business", "authorized_assets"):
            self.store.observe(self.a_key,key,"confirmed","Fixture explicit observation")
        item=self.item(self.a_key)["assessment"]
        self.assertEqual((item["score"],item["coverage"],item["band"]),(100,100,"high"))
        self.store.observe(self.a_key,"ads","absent","Fixture explicit negative observation")
        item=self.item(self.a_key)["assessment"]
        self.assertEqual((item["score"],item["coverage"],item["band"]),(75,100,"high"))
        self.store.observe(self.a_key,"digital_activity","unknown","")
        item=self.item(self.a_key)["assessment"]
        self.assertEqual((item["score"],item["coverage"],item["band"]),(60,85,"investigate"))

    def test_invalid_manual_observation_and_no_identity_no_points(self):
        for criterion,status,ref in [("no_website","confirmed","x"),("ads","confirmed",""),("ads","absent","   ")]:
            with self.assertRaises(TaskConflict):
                self.store.observe(self.a_key,criterion,status,ref)
        self.store.observe(self.c_key,"ads","confirmed","fixture")
        self.assertEqual(self.item(self.c_key)["assessment"]["score"],0)
        with self.assertRaises(TaskMissing):
            self.store.view(999999)

    def test_explicit_batch_gate_dedupe_persistence_and_no_side_effect(self):
        self.store.evaluate_run(self.run)
        result=self.store.batch_drafts(self.run,[self.a_key,self.b_key,self.c_key])
        self.assertEqual((result["created"],result["blocked"]),(1,2))
        self.assertTrue(self.tasks.settings()["paused"])
        again=self.store.batch_drafts(self.run,[self.a_key])
        self.assertEqual(again["existing"],1)
        self.assertEqual(result["items"][0]["task_id"],again["items"][0]["task_id"])
        self.tasks.update_settings(False,False,20)
        self.assertTrue(AutomationWorker().run_once(Settings(db_path=self.path)))
        self.assertEqual(self.store.view(self.run)["counts"]["drafts_succeeded"],1)
        with closing(TaskStore(self.path)) as reopened:
            self.assertEqual(reopened.get(result["items"][0]["task_id"])["state"],"succeeded")
            self.assertEqual(reopened.leads.list_queue(),[])
            self.assertEqual(reopened.leads.list_interactions(self.a_key),[])
            self.assertEqual(reopened.leads.get_lead(self.a_key)["lifecycle"]["status"],"new")
            self.assertEqual(ProspectingStore(reopened).view(self.run)["counts"]["assessed"],3)

    def test_batch_rechecks_review_and_run_membership(self):
        self.store.evaluate_run(self.run)
        for keys in [[self.d.stored_key],[self.a_key,self.a_key]]:
            with self.assertRaises(TaskConflict):
                self.store.batch_drafts(self.run,keys)
        with closing(LeadStore(self.path)) as leads:
            leads.save_review(self.a_key,"needs_more","Revogada")
        self.assertEqual(self.store.batch_drafts(self.run,[self.a_key])["blocked"],1)
        self.assertEqual(self.tasks.list(),[])

    def test_api_and_isolated_smoke(self):
        with TestClient(create_app()) as client:
            root="/api/v1/autopilot/prospecting"
            runs=client.get(root+"/runs").json()["items"]
            self.assertEqual(runs[0]["id"],self.other)
            self.assertEqual(client.post(root+f"/runs/{self.run}/evaluate",json={}).status_code,200)
            batch=client.post(root+f"/runs/{self.run}/drafts",json={"lead_keys":[self.a_key]})
            self.assertEqual(batch.json()["created"],1)
            self.assertEqual(client.post(root+f"/runs/{self.run}/drafts",json={"lead_keys":[self.a_key],"mode":"gemini"}).status_code,422)
            self.assertEqual(client.post(root+"/simulation-check",json={},headers={"Origin":"https://outside.example"}).status_code,403)
            before=self.tasks.conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0]
            tasks_before=len(self.tasks.list())
            smoke=client.post(root+"/simulation-check",json={}).json()
            self.assertTrue(smoke["ok"])
            self.assertEqual(smoke["network_calls"],0)
            self.assertEqual(self.tasks.conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0],before)
            self.assertEqual(len(self.tasks.list()),tasks_before)

    def test_schema_10_migration_preserves_tasks_and_backup(self):
        self.store.evaluate_run(self.run)
        result=self.store.batch_drafts(self.run,[self.a_key])
        task_id=result["items"][0]["task_id"]
        self.tasks.close()
        with sqlite3.connect(self.path) as con:
            con.execute("DROP TABLE commercial_assessments")
            con.execute("DROP TABLE commercial_signals")
            con.execute("PRAGMA user_version=10")
        with closing(TaskStore(self.path)) as migrated:
            self.assertEqual(sqlite_metadata(Path(self.path))["schema"],DB_SCHEMA_VERSION)
            self.assertEqual(migrated.get(task_id)["state"],"queued")
            self.assertEqual(ProspectingStore(migrated).view(self.run)["counts"]["assessed"],0)
        files=list((Path(self.tmp)/"state"/"backups").glob("*.sqlite3"))
        self.assertEqual(len(files),1)
        self.assertEqual(sqlite_metadata(files[0])["schema"],10)
