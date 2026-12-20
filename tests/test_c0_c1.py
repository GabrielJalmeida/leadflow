"""Acceptance scenarios C0/C1: isolated database and simulated providers."""
from contextlib import closing
from datetime import datetime
from unittest.mock import patch

from leadflow_agent.autopilot.calendar_service import Policy, budget
from leadflow_agent.autopilot.director import Director, Mission, schedule
from leadflow_agent.autopilot.store import TaskStore, stamp
from leadflow_agent.config import Settings
from leadflow_agent.contact import resolve_contact_route
from leadflow_agent.models import Evidence, IdentityStatus, Lead, QueryPlan, ResearchReport, SearchGoal, WebsiteStatus
from leadflow_agent.storage import LeadStore


def test_three_missions_and_restart_without_duplicate_or_overrun(tmp_path, monkeypatch):
    path = str(tmp_path / "isolated.db")
    monkeypatch.setenv("LEADFLOW_DB", path)
    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(tmp_path))
    settings = Settings(db_path=path, tavily_api_key="fixture", gemini_api_key="fixture")
    now = datetime(2026, 12, 21, 10)
    cities = [("Oficinas mecânicas", "Fortaleza", "CE"), ("Confeitarias", "Recife", "PE"),
              ("Barbearias", "Belém", "PA")]
    missions = [Mission(id=str(i)*32, segment=seg, city=city, state=uf, target=10, calls=30,
                        provider="tavily", ai=True, auto_queue=True)
                for i, (seg, city, uf) in enumerate(cities, 1)]

    def report(request, *, settings, cycle_id, **kwargs):
        idx = next(i for i, m in enumerate(missions, 1) if m.city == request.city)
        assert request.agency_qualification_target == 10
        assert request.budgets.max_search_calls == 30
        def lead(n, **overrides):
            return Lead(**dict(dict(name=f"Negócio fictício {idx}-{n}", city=request.city, state=request.state,
                    phone=f"8599{idx:02d}{n:05d}", identity_status=IdentityStatus.MATCHED,
                    website_status=WebsiteStatus.NOT_FOUND,
                    evidence=[Evidence("fixture", "website_not_found", target_field="website")]), **overrides))
        # Two missions reach the target. The third has six eligible leads
        # after a lab/historical route and three evidence failures.
        leads = [lead(n) for n in range(1, 13 if idx < 3 else 8)]
        if idx == 3:
            leads += [lead(21, website_status=WebsiteStatus.PRESENT, website="https://example.test"),
                      lead(22, identity_status=IdentityStatus.MISMATCH),
                      lead(23, phone=None)]
        with closing(LeadStore(path)) as store:
            store.save_report(ResearchReport(goal=SearchGoal(request.segment, request.city, state=request.state),
                plan=QueryPlan([]), leads=leads, queries_executed=[], local_results_seen=len(leads),
                duplicates_removed=0, started_at="a", finished_at="b"), cycle_id=cycle_id)

    with closing(TaskStore(path)) as tasks:
        with tasks.transaction():
            tasks.conn.execute("INSERT INTO mission_policy VALUES(1,?)", (Policy(tavily=90, gemini=90).model_dump_json(),))
            tasks.conn.execute("INSERT INTO local_chats(number,owner,state,authorized_at) VALUES(?,?,'test',0)",
                               ("5585990300001", "5513900000000"))
        for m in missions:
            schedule(tasks, m, settings)
        with patch("leadflow_agent.autopilot.director.execute_search", side_effect=report) as search:
            worker = Director()
            worker.tick(tasks, settings, now)
            assert search.call_count == 1
            with tasks.transaction():
                tasks.conn.execute("INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')")
            worker.tick(tasks, settings, now)
            assert search.call_count == 1
        # Close/reopen, preserve pause and resume from the saved result.
    with closing(TaskStore(path)) as tasks:
        worker = Director()
        assert tasks.agency_paused()
        with patch("leadflow_agent.autopilot.director.execute_search", side_effect=report) as search:
            worker.tick(tasks, settings, now)
            search.assert_not_called()
            with tasks.transaction():
                tasks.conn.execute("UPDATE app_settings SET value_json='false' WHERE key='agency_paused'")
            for _ in range(10):
                worker.tick(tasks, settings, now)
            assert search.call_count == 2
        cycles = tasks.conn.execute("SELECT id,state FROM agency_cycles ORDER BY id").fetchall()
        assert [x["state"] for x in cycles] == ["done"] * 3
        queued = [tasks.conn.execute("SELECT count(*) FROM agency_candidates WHERE cycle_id=? AND explanation LIKE '%Na fila de contato'", (c["id"],)).fetchone()[0] for c in cycles]
        assert queued == [10, 10, 6]
        numbers = [resolve_contact_route(row["lead"]).whatsapp_number for row in tasks.leads.list_queue()]
        assert len(numbers) == len(set(numbers)) == 26
        assert "5585990300001" not in numbers
        reasons = " ".join(r[0] for r in tasks.conn.execute("SELECT explanation FROM agency_candidates WHERE cycle_id=?", (cycles[2]["id"],)))
        assert "Número já vinculado" in reasons
        assert "Ausência de site sem evidência suficiente" in reasons
        assert "Aguardando evidência de identidade" in reasons
        assert "Sem rota de WhatsApp" in reasons
        assert budget(tasks)["used"]["tavily"] == 90
        # The fourth mission must fail without calling the provider.
        over = Mission(id="4"*32, segment="Estética", city="Natal", state="RN", target=10,
                       calls=30, provider="tavily", ai=True, auto_queue=True)
        schedule(tasks, over, settings)
        with patch("leadflow_agent.autopilot.director.execute_search") as search:
            worker.tick(tasks, settings, now)
            search.assert_not_called()
        assert "Cota diária insuficiente" in tasks.conn.execute("SELECT note FROM agency_cycles WHERE mission_id=?", (over.id,)).fetchone()[0]


def test_provider_failure_is_visible_and_not_replayed(tmp_path, monkeypatch):
    path = str(tmp_path / "isolated.db")
    monkeypatch.setenv("LEADFLOW_DB", path)
    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(tmp_path))
    settings = Settings(db_path=path, tavily_api_key="fixture", gemini_api_key="fixture")
    spec = Mission(id="f"*32, segment="Lojas", city="Natal", state="RN", target=10, calls=30,
                   provider="tavily", ai=True, auto_queue=True)
    with closing(TaskStore(path)) as tasks:
        schedule(tasks, spec, settings)
        with patch("leadflow_agent.autopilot.director.execute_search", side_effect=OSError("offline")) as search:
            for _ in range(3):
                Director().tick(tasks, settings, datetime(2026,12,21,10))
            assert search.call_count == 1
        row = tasks.conn.execute("SELECT state, note FROM agency_cycles").fetchone()
        assert row["state"] == "failed" and row["note"]
        assert not tasks.leads.list_queue()
        assert budget(tasks)["used"]["tavily"] == 30


def test_server_lifespan_runs_without_browser_and_recovers_interrupted_cycle(tmp_path, monkeypatch):
    import time
    from fastapi.testclient import TestClient
    from leadflow_agent.api import create_app
    from leadflow_agent.autopilot.whatsapp import WhatsAppWorker
    path = str(tmp_path / "isolated.db")
    monkeypatch.setenv("LEADFLOW_DB", path)
    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(tmp_path))
    monkeypatch.setenv("TAVILY_API_KEY", "fixture")
    monkeypatch.setenv("GEMINI_API_KEY", "fixture")
    settings = Settings(db_path=path, tavily_api_key="fixture", gemini_api_key="fixture")
    old = Mission(id="a"*32, segment="Lojas", city="Natal", state="RN", target=10, calls=30,
                  provider="tavily", ai=True, auto_queue=True)
    new = Mission(id="b"*32, segment="Confeitarias", city="Recife", state="PE", target=10, calls=30,
                  provider="tavily", ai=True, auto_queue=True)
    with closing(TaskStore(path)) as tasks:
        schedule(tasks, old, settings)
        schedule(tasks, new, settings)
        with tasks.transaction():
            tasks.conn.execute("INSERT INTO agency_cycles(mission_id,slot,state,started_at) VALUES(?,'once','searching',?)",
                               (old.id, stamp(tasks.clock())))
    def report(request, *, settings, cycle_id, **kwargs):
        assert request.city == new.city
        lead = Lead("Empresa fictícia", city=new.city, state=new.state, phone="81999000001",
                    identity_status=IdentityStatus.MATCHED, website_status=WebsiteStatus.NOT_FOUND,
                    evidence=[Evidence("fixture","website_not_found", target_field="website")])
        with closing(LeadStore(path)) as store:
            store.save_report(ResearchReport(goal=SearchGoal(new.segment,new.city,state=new.state),
                plan=QueryPlan([]),leads=[lead],queries_executed=[],local_results_seen=1,
                duplicates_removed=0,started_at="a",finished_at="b"), cycle_id=cycle_id)
    app = create_app()
    with patch.object(WhatsAppWorker, "start"), patch("leadflow_agent.autopilot.director.execute_search",side_effect=report) as search:
        with TestClient(app):  # No requests, frontend or browser.
            deadline = time.monotonic() + 12
            while time.monotonic() < deadline:
                with closing(TaskStore(path)) as tasks:
                    states = [r[0] for r in tasks.conn.execute("SELECT state FROM agency_cycles ORDER BY id")]
                if states == ["interrupted", "done"]:
                    break
                time.sleep(.05)
            assert states == ["interrupted", "done"], app.state.director.warning
            assert search.call_count == 1
        assert not app.state.director.thread.is_alive()
    with closing(TaskStore(path)) as tasks:
        assert len(tasks.leads.list_queue()) == 1
