"""End-to-end local contract with synthetic businesses and a simulated transport."""
from contextlib import closing
from datetime import datetime
from pathlib import Path
import time
import json
from unittest.mock import patch

from fastapi.testclient import TestClient
from leadflow_agent.api import create_app
from leadflow_agent.config import Settings
from leadflow_agent.autopilot import local_wa, web_greetings
from leadflow_agent.autopilot.director import Director, Mission, schedule
from leadflow_agent.autopilot.local_queue import LocalQueue
from leadflow_agent.autopilot.store import TaskStore
from leadflow_agent.models import (Lead, Evidence, IdentityStatus, WebsiteStatus,
                                  SearchGoal, QueryPlan, ResearchReport)
from leadflow_agent.storage import LeadStore, DB_SCHEMA_VERSION
from leadflow_agent.local_installation import (InstallationPaths, adopt_desktop_database,
    runtime_config, activate_pending_data, schedule_data_change)
from test_local_wa import qualified, OWNER, BASE


def test_keep_database_and_start_fresh(tmp_path, monkeypatch):
    paths = InstallationPaths(tmp_path)
    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(paths.root))
    monkeypatch.delenv("LEADFLOW_DB", raising=False)
    original = tmp_path / "operacao-146-7b3c.db"
    with closing(LeadStore(str(original))) as old, old.conn:
        old.conn.execute("INSERT INTO app_settings(key,value_json) VALUES('contact_message_template',?)",
                         (json.dumps("Saudação personalizada"),))
        old.conn.execute("INSERT INTO app_settings(key,value_json) VALUES('wa_agent',?)",
                         (json.dumps({"ai":True,"instructions":"Oferta","limit":4}),))
        old.conn.execute("INSERT INTO app_settings(key,value_json) VALUES('wa_usage','{}')")
        old.conn.execute("INSERT INTO app_settings(key,value_json) VALUES('contact_cap','7')")
    adopt_desktop_database(paths)
    assert Settings.load().db_path == str(original)
    schedule_data_change(paths, mode="new", path="")
    new = activate_pending_data(paths, original, max_schema=DB_SCHEMA_VERSION)
    assert new != original and original.exists()
    adopt_desktop_database(paths)
    assert Settings.load().db_path == str(new)
    with closing(TaskStore(str(new))) as tasks:
        assert tasks.conn.execute("SELECT count(*) FROM leads").fetchone()[0] == 0
        assert tasks.leads.get_app_settings()["contact_message_template"] == "Saudação personalizada"
        assert tasks.agency_paused()
        assert tasks.leads.contact_usage()["limit"] == 7
        assert tasks.conn.execute("SELECT value_json FROM app_settings WHERE key='wa_agent'").fetchone()
        assert not tasks.conn.execute("SELECT 1 FROM app_settings WHERE key='wa_usage'").fetchone()
    schedule_data_change(paths, mode="select", path=str(original))
    assert activate_pending_data(paths, new, max_schema=DB_SCHEMA_VERSION) == original
    assert runtime_config(paths)["database"] == str(original)


def test_stale_review_does_not_block_active_mission(qualified):
    q,c = qualified
    assert web_greetings.tick(q)["item"]["lead_key"] == c["key"]
    with q.tasks.transaction():
        q.db.execute("UPDATE agency_missions SET state='paused'")
    assert not web_greetings.tick(q)["item"]
    with q.tasks.transaction():
        q.db.execute("UPDATE agency_missions SET state='active'")
    assert web_greetings.tick(q)["item"]["lead_key"] == c["key"]


def test_full_agency_workflow_from_search_to_closing(tmp_path, monkeypatch):
    path = str(tmp_path / "operation.db")
    monkeypatch.setenv("LEADFLOW_DB", path)
    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(tmp_path))
    now = datetime(2026,12,14,12)
    settings = Settings(tavily_api_key="fixture", gemini_api_key="fixture", db_path=path)
    lead = Lead("Barbearia Simulada", city="Santos", phone="13990000000",
                identity_status=IdentityStatus.MATCHED, identity_confidence=1,
                website_status=WebsiteStatus.NOT_FOUND, evidence=[
                    Evidence("investigation","website_not_found",target_field="website")])
    rejected = Lead("Empresa Incerta",city="Santos",phone="13990000001",
                    identity_status=IdentityStatus.MISMATCH)
    mission = Mission(id="1"*32,segment="barbearia",city="Santos",provider="tavily",
                      target=2,calls=12,ai=True,auto_queue=True,preview=True,min_score=0)
    def simulated_search(request, *, settings, cycle_id, **kwargs):
        assert request.features.investigate and request.max_queries < request.budgets.max_search_calls
        with closing(LeadStore(path)) as store:
            store.save_report(ResearchReport(goal=SearchGoal("barbearia","Santos"),
                plan=QueryPlan([]),leads=[lead,rejected],queries_executed=[],
                local_results_seen=2,duplicates_removed=0,started_at="a",finished_at="b"),
                cycle_id=cycle_id)
    with closing(TaskStore(path)) as t:
        schedule(t,mission,settings)
        director = Director()
        with patch("leadflow_agent.autopilot.director.execute_search", side_effect=simulated_search) as search:
            director.tick(t,settings,now)
            director.tick(t,settings,now)
            director.tick(t,settings,now)
            assert search.call_count == 1
        assert t.conn.execute("SELECT state FROM agency_cycles").fetchone()[0] == "done"
        assert len(t.leads.list_queue()) == 1
        assert "1 × Aguardando evidência de identidade" in local_wa.last_triage(t.conn)
        q = LocalQueue(t, OWNER)
        c = next(q.candidates())
        app = create_app()
        app.state.web_drafts=True
        client = TestClient(app)
        b=local_wa.Bridge()
        b.view=dict(state="ready",owner=OWNER,qr="")
        b.paused=False
        monkeypatch.setattr(local_wa,"bridge",b)
        monkeypatch.setattr(local_wa,"hours",lambda dt:True)
        monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda dt:True)
        snapshot=client.post(BASE+"web-draft",json={}).json()
        assert snapshot["item"]["name"]=="Barbearia Simulada"
        assert not q.claim()
        with patch("webbrowser.open_new_tab",return_value=True):
            response=client.post(BASE+"approve-greeting",json={**snapshot["item"],"confirmed":True})
            assert response.status_code==200,response.text
        from test_mission_voice_lab import quality_mocks
        from leadflow_agent.autopilot import preview_hosting, managed_sites
        render=quality_mocks(monkeypatch)
        monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
        monkeypatch.setattr(managed_sites,"api",lambda *a:"fake-id")
        monkeypatch.setattr(managed_sites,"verify",lambda *a:True)
        with t.transaction():
            preview_hosting.configure(t.conn,True)
        sent=[]
        def transport(route,data):
            if route=="render-preview": return render()
            if route!="send":
                return {}
            sent.append(data)
            if len(sent)==1:
                # Inbound response before the outgoing acknowledgement.
                with closing(TaskStore(path)) as incoming,incoming.transaction():
                    LocalQueue(incoming,OWNER).receive(c["number"],"Quanto custa?","fast-in",int(time.time()))
            return {"id":"out-"+str(len(sent))}
        with patch.object(b,"call",side_effect=transport):
            b.tick(OWNER)
            assert q.usage()["sent"]==1
            assert t.conn.execute("SELECT state FROM local_chats").fetchone()[0]=="active"
            assert t.conn.execute("SELECT state FROM local_messages WHERE provider_id='fast-in'").fetchone()[0]=="received"
            def pump():
                with t.transaction():
                    t.conn.execute("UPDATE local_guard SET next_at=0")
                b.tick(OWNER)
            pump()
            assert "99" in sent[-1]["text"]
            for i,body in enumerate(("Quero ver uma prévia","Serviços: Corte, barba"),1):
                with t.transaction():
                    q.receive(c["number"],body,"customer-"+str(i),int(time.time()))
                pump()
            assert sent[-1]["approved_image"] and "https://lf-preview-" in sent[-1]["text"]
            with t.transaction():
                q.receive(c["number"],"Quero fechar por R$ 99","close",int(time.time()))
            assert client.get(BASE+"closings").json()[0]["name"]==lead.name
            assert client.get(BASE+"closings").json()[0]["job"]
            assert not t.conn.execute("SELECT 1 FROM managed_sites").fetchone()
            pump()
            assert len(sent)==4
        # Handoff persists, even with transport offline.
        b.view=dict(state="off",owner="",qr="")
        assert client.get(BASE+"closings").json()[0]["number"]==c["number"]
        assert not t.conn.execute("SELECT 1 FROM local_messages WHERE state='queued'").fetchone()
        assert not t.conn.execute("PRAGMA foreign_key_check").fetchall()


def test_resume_requires_same_database_and_account_and_no_uncertainty(qualified):
    q,c = qualified
    state={"resume":True,"owner":OWNER,"database":local_wa.database_id()}
    assert local_wa.can_restore_queue(q.tasks,OWNER,state)
    assert not local_wa.can_restore_queue(q.tasks,"5513912345678",state)
    assert not local_wa.can_restore_queue(q.tasks,OWNER,{**state,"database":"old.db"})
    assert not local_wa.can_restore_queue(q.tasks,OWNER,{**state,"resume":False})
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        q.db.execute("UPDATE local_messages SET state='uncertain'")
    assert not local_wa.can_restore_queue(q.tasks,OWNER,state)


def test_same_greeting_is_not_a_duplicate_across_recipients(tmp_path, monkeypatch):
    path=str(tmp_path/"shared.db")
    monkeypatch.setenv("LEADFLOW_STATE_DIR",str(tmp_path))
    with closing(TaskStore(path)) as t,t.transaction():
        for number in ("5513990000000","5513990000001"):
            t.conn.execute("INSERT INTO local_chats VALUES(?,?,NULL,'test',0,unixepoch())",(number,OWNER))
            LocalQueue(t,OWNER).put(number,"initial","Olá! Tudo bem?")
        assert t.conn.execute("SELECT count(*) FROM local_messages").fetchone()[0]==2


def test_windows_denied_profile_does_not_block_startup(tmp_path, monkeypatch):
    monkeypatch.setenv("LEADFLOW_STATE_DIR",str(tmp_path))
    monkeypatch.setenv("LEADFLOW_DB",str(tmp_path/"test.db"))
    b=local_wa.Bridge()
    monkeypatch.setattr(local_wa,"bridge",b)
    original=Path.is_dir
    def denied(path):
        if path.name=="session" and path.parent.name=="whatsapp-local":
            raise PermissionError(13,"WinError 5")
        return original(path)
    monkeypatch.setattr(Path,"is_dir",denied)
    app=create_app()
    app.state.local_port=8765
    app.state.desktop_mode=True
    with TestClient(app) as client:
        b.restore_thread.join(5)
        assert client.get("/api/v1/health").status_code==200
        status=client.get(BASE+"status")
        assert status.status_code==200,status.text
        assert status.json()["state"]=="error"
        assert status.json()["reason"]=="session_access"
        assert status.json()["paused"]
        assert b.process is None
    assert not (tmp_path/"local-channel.json").exists()


def test_optional_connector_exception_does_not_block_app(tmp_path, monkeypatch):
    monkeypatch.setenv("LEADFLOW_STATE_DIR",str(tmp_path))
    monkeypatch.setenv("LEADFLOW_DB",str(tmp_path/"test.db"))
    b=local_wa.Bridge()
    monkeypatch.setattr(local_wa,"bridge",b)
    monkeypatch.setattr(b,"restore",lambda port: (_ for _ in ()).throw(PermissionError("denied")))
    app=create_app()
    app.state.local_port=8765
    with TestClient(app) as client:
        assert client.get("/api/v1/health").status_code==200
        assert client.get(BASE+"status").json()["state"]=="error"


def test_recovery_preserves_old_profile_and_pauses_new_session(tmp_path, monkeypatch):
    monkeypatch.setenv("LEADFLOW_STATE_DIR",str(tmp_path))
    monkeypatch.setenv("LEADFLOW_DB",str(tmp_path/"test.db"))
    old = tmp_path/"whatsapp-local"/"session"
    old.mkdir(parents=True)
    (old/"fixture").write_text("preserve")
    local_wa.save_session_preferences(connect=True,resume=True)
    b=local_wa.Bridge()
    b.startup_error("session_access")
    monkeypatch.setattr(local_wa,"bridge",b)
    def simulated_start(port,**kwargs):
        assert local_wa.profile_root() != old.parent
        assert not local_wa.session_preferences()["resume"]
    monkeypatch.setattr(b,"start",simulated_start)
    app=create_app()
    app.state.desktop_mode=True
    client=TestClient(app,base_url="http://127.0.0.1:8765")
    assert client.post(BASE+"recover-profile",json={"confirmed":False}).status_code==422
    assert client.post(BASE+"recover-profile",json={"confirmed":True}).status_code==200
    assert (old/"fixture").read_text()=="preserve"
    assert not local_wa.session_preferences()["resume"]


def test_lookup_retry_then_success_no_alert(qualified):
    from leadflow_agent.autopilot import attention
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        job=q.claim()
        q.lookup_failed(job,"lookup_failed")
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="active"
        assert not q.claim()
        assert not attention.pending(q.db)
        q.db.execute("UPDATE local_lookup_attempts SET next_at=0")
        again=q.claim()
        assert again["id"]==job["id"]
        q.finish(again,"confirmed")
        assert q.db.execute("SELECT state FROM local_messages WHERE id=?",(job["id"],)).fetchone()[0]=="sent"
        assert not attention.pending(q.db)


def test_lookup_exhaustion_inbound_recovers_without_resending(qualified):
    from leadflow_agent.autopilot import attention
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        for _ in range(3):
            job=q.claim()
            q.lookup_failed(job,"not_registered")
            q.db.execute("UPDATE local_lookup_attempts SET next_at=0")
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="lookup_hold"
        assert len(attention.pending(q.db))==1
        assert attention.pending(q.db)[0]["recoverable"]
        assert not q.claim()
        q.receive(c["number"],"Quanto custa?","real-in",int(time.time()))
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="active"
        assert not attention.pending(q.db)
        assert q.db.execute("SELECT state FROM local_messages WHERE kind='initial'").fetchone()[0]=="cancelled"
        assert q.claim()["kind"]!="initial"


def test_old_lookup_alert_can_return_after_manual_contact(qualified, monkeypatch):
    from leadflow_agent.autopilot import attention
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        job=q.claim()
        q.stop(c["number"])
        q.db.execute("UPDATE local_messages SET state='cancelled' WHERE id=?",(job["id"],))
        attention.record(q.db,c["number"],"delivery",job["id"],"O conector não conseguiu localizar o destinatário. Nenhum envio realizado.")
        alert=attention.pending(q.db)[0]
        assert alert["recoverable"]
        q.db.execute("UPDATE local_attention SET acknowledged=unixepoch()")
        assert attention.recoveries(q.db,OWNER)[0]["id"]==alert["id"]
    b=local_wa.Bridge();b.view={"state":"ready","owner":OWNER,"qr":""}
    monkeypatch.setattr(local_wa,"bridge",b)
    response=TestClient(create_app()).post(BASE+"attention/return",json={"id":alert["id"],"number":c["number"],"owner":OWNER,"confirmed":True,"mode":"manual_contact"})
    assert response.status_code==200,response.text
    with q.tasks.transaction():
        assert q.ops.row(c["key"])["contact_state"]=="contacted"
        assert not q.claim()
        q.receive(c["number"],"Quanto custa?","after-manual",int(time.time()))
        assert q.claim()["kind"]!="initial"
        assert q.db.execute("SELECT state FROM local_messages WHERE kind='initial'").fetchone()[0]=="cancelled"


def test_lookup_identity_mismatch_no_auto_resume_or_uncertain_retry(qualified, monkeypatch):
    from leadflow_agent.autopilot import attention
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        job=q.claim()
        q.lookup_failed(job,"identity_mismatch")
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="human"
        q.receive(c["number"],"Quanto custa?","unverified-in",int(time.time()))
        assert not q.claim()
        alert=attention.pending(q.db)[0]
        q.db.execute("UPDATE local_messages SET state='uncertain' WHERE id=?",(job["id"],))
    b=local_wa.Bridge();b.view={"state":"ready","owner":OWNER,"qr":""}
    monkeypatch.setattr(local_wa,"bridge",b)
    response=TestClient(create_app()).post(BASE+"attention/return",json={"id":alert["id"],"number":c["number"],"owner":OWNER,"confirmed":True,"mode":"retry_initial"})
    assert response.status_code==409
    assert q.db.execute("SELECT state FROM local_messages WHERE id=?",(job["id"],)).fetchone()[0]=="uncertain"


def test_inbound_during_lookup_retry_cancels_initial(qualified):
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        job=q.claim()
        q.lookup_failed(job,"lookup_failed")
        q.receive(c["number"],"Quanto custa?","during-retry",int(time.time()))
        assert q.db.execute("SELECT state FROM local_messages WHERE kind='initial'").fetchone()[0]=="cancelled"
        assert q.claim()["kind"]!="initial"


def test_lookup_retry_operator_and_migration_preserve_data(qualified, monkeypatch):
    from leadflow_agent.autopilot import attention
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        job=q.claim()
        q.lookup_failed(job,"identity_mismatch")
        alert=attention.pending(q.db)[0]
        q.db.execute("DROP TABLE local_lookup_attempts")
        q.db.execute("PRAGMA user_version=27")
    with closing(TaskStore(str(q.tasks.leads.path))) as t:
        assert t.conn.execute("PRAGMA user_version").fetchone()[0]==28
        assert t.conn.execute("SELECT count(*) FROM leads").fetchone()[0]==1
        assert t.conn.execute("SELECT count(*) FROM local_lookup_attempts").fetchone()[0]==0
        assert attention.recoveries(t.conn,OWNER)[0]["id"]==alert["id"]
    b=local_wa.Bridge();b.view={"state":"ready","owner":OWNER,"qr":""}
    monkeypatch.setattr(local_wa,"bridge",b)
    client=TestClient(create_app())
    response=client.post(BASE+"attention/return",json={"id":alert["id"],"number":c["number"],"owner":OWNER,"confirmed":True,"mode":"retry_initial"})
    assert response.status_code==200,response.text
    with q.tasks.transaction():
        retried=q.claim()
        assert retried["id"]==job["id"] and retried["kind"]=="initial"
        q.finish(retried,"retry-receipt")
        assert q.ops.row(c["key"])["contact_state"]=="contacted"
    assert client.post(BASE+"attention/return",json={"id":alert["id"],"number":c["number"],"owner":OWNER,"confirmed":True,"mode":"retry_initial"}).status_code==409


def test_lookup_hold_respects_refusal_and_manual_takeover(qualified):
    from leadflow_agent.autopilot import attention
    q,c=qualified
    with q.tasks.transaction():
        q.authorize(c["key"],c["number"],c["body"])
        for _ in range(3):
            q.lookup_failed(q.claim(),"lookup_failed")
            q.db.execute("UPDATE local_lookup_attempts SET next_at=0")
        q.receive(c["number"],"PARE","stop-msg",int(time.time()))
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="blocked"
        assert not attention.recoveries(q.db,OWNER)
        q.receive(c["number"],"Quanto custa?","later-msg",int(time.time()))
        assert not q.claim()
