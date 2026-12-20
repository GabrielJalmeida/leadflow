from fastapi import HTTPException
import time
from datetime import datetime
from contextlib import closing
from unittest.mock import patch
import pytest
from fastapi.testclient import TestClient
from leadflow_agent.api import create_app
from leadflow_agent.autopilot.director import Mission, prioritize
from leadflow_agent.autopilot.store import TaskStore, TaskConflict
from leadflow_agent.autopilot.local_queue import LocalQueue, hours
from leadflow_agent.autopilot.local_wa import Bridge, bridge
from leadflow_agent.models import (
    Lead,
    Evidence,
    WebsiteStatus,
    IdentityStatus,
    SearchGoal,
    QueryPlan,
    ResearchReport,
)
from leadflow_agent.storage import LeadStore

OWNER = "5513900000000"
BASE = "/api/v1/whatsapp/local/"


@pytest.fixture
def qualified(tmp_path, monkeypatch):
    path = str(tmp_path / "test.db")
    monkeypatch.setenv("LEADFLOW_DB", path)
    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(tmp_path))
    lead = Lead(
        "Loja A",
        city="Santos",
        phone="13990000000",
        identity_status=IdentityStatus.MATCHED,
        identity_confidence=1,
        website_status=WebsiteStatus.NOT_FOUND,
        evidence=[
            Evidence("investigation", "website_not_found", target_field="website")
        ],
    )
    with closing(LeadStore(path)) as storage:
        run = storage.save_report(
            ResearchReport(
                goal=SearchGoal("teste", "Santos"),
                plan=QueryPlan([]),
                leads=[lead],
                queries_executed=[],
                local_results_seen=1,
                duplicates_removed=0,
                started_at="a",
                finished_at="b",
            )
        )
    mission = Mission(
        id="a" * 32,
        segment="lojas",
        city="Santos",
        target=2,
        calls=2,
        provider="brave",
        auto_queue=True,
    )
    with (
        closing(TaskStore(path)) as tasks,
        patch("leadflow_agent.autopilot.local_queue.hours", return_value=True),
    ):
        with tasks.transaction():
            tasks.conn.execute(
                "INSERT INTO agency_missions VALUES(?,?,'active','a')",
                (mission.id, mission.model_dump_json()),
            )
            tasks.conn.execute(
                "INSERT INTO agency_cycles VALUES(1,?,'x','assessing',?,'a','')",
                (mission.id, run),
            )
        prioritize(tasks, dict(id=1, run_id=run), mission)
        q = LocalQueue(tasks, OWNER)
        c = next(q.candidates())
        assert "Loja A" in c["body"] and "lojas" in c["body"]
        yield q, c


@pytest.fixture
def queue(qualified):
    q, c = qualified
    with q.tasks.transaction():
        q.authorize(c["key"], c["number"], c["body"])
    return q


def test_hours():
    assert hours(datetime(2026, 12, 11, 9))
    assert not hours(datetime(2026, 12, 11, 18))
    assert hours(datetime(2026, 12, 12, 11, 59))
    assert not hours(datetime(2026, 12, 12, 12))
    assert not hours(datetime(2026, 12, 13, 10))


def test_refusal_and_duplicate(queue):
    q = queue
    with q.tasks.transaction():
        j = q.claim()
        q.finish(j, "sent")
        assert 59 <= q.usage()["next"] - int(time.time()) <= 180
        assert q.usage()["sent"] == 1
        for _ in range(2):
            q.receive(j["number"], "Quanto custa?", "msg1", int(time.time()))
        assert (
            q.db.execute(
                "SELECT count(*) FROM local_messages WHERE state='queued'"
            ).fetchone()[0]
            == 1
        )
        assert not q.claim()
        q.receive(j["number"], "Por favor, pare de enviar", "msg2", int(time.time()))
        assert q.tasks.leads.get_lead(j["lead_key"])["lifecycle"]["status"] == "ignored"
        assert q.ops.row(j["lead_key"])["contact_state"] == "opted_out"
        assert not q.db.execute(
            "SELECT 1 FROM local_messages WHERE state='queued'"
        ).fetchone()
        assert not list(q.candidates())
        with pytest.raises(TaskConflict):
            q.test(j["number"])


def test_cap_and_pause(queue):
    q = queue
    assert q.usage()["limit"] == 20
    with q.tasks.transaction():
        q.db.execute(
            "INSERT INTO app_settings(key,value_json) VALUES('contact_cap','1')"
        )
        q.db.execute(
            "INSERT INTO lead_interactions(lead_key,occurred_at,kind,channel,outcome) SELECT lead_key,datetime('now'),'contact','whatsapp','sent' FROM local_chats"
        )
        assert not q.claim()
        q.db.execute("DELETE FROM lead_interactions")
        q.db.execute(
            "INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')"
        )
        assert not q.claim()
    b = Bridge()
    with patch.object(b, "call") as call:
        b.tick(OWNER)
        assert [c.args[0] for c in call.call_args_list] == ["watch"]


def test_failure(queue):
    b = Bridge()
    b.paused = False
    with (
        patch("leadflow_agent.autopilot.local_wa.hours", return_value=True),
        patch.object(b, "call", side_effect=[{}, OSError()]),
        pytest.raises(HTTPException),
    ):
        b.tick(OWNER)
    assert (
        queue.db.execute("SELECT state FROM local_messages").fetchone()[0]
        == "uncertain"
    )
    assert not queue.claim()


def test_handoff(queue):
    with queue.tasks.transaction():
        j = queue.claim()
        queue.finish(j, "sent")
        queue.receive(j["number"], "Qual o prazo?", "m", int(time.time()))
        assert (
            "prazo"
            in queue.db.execute(
                "SELECT body FROM local_messages WHERE state='queued'"
            ).fetchone()[0]
        )
        queue.receive(j["number"], "atendente", "m2", int(time.time()))
        assert (
            queue.db.execute("SELECT state FROM local_chats").fetchone()[0] == "human"
        )


def test_loopback(queue, monkeypatch):
    monkeypatch.setattr(bridge, "view", dict(owner=OWNER, state="ready", qr=""))
    monkeypatch.setattr(bridge, "token", "secret-test")
    monkeypatch.setattr(bridge, "paused", False)
    client = TestClient(create_app())
    r = client.get(BASE + "status")
    assert (
        r.status_code == 200
        and "secret-test" not in r.text
        and r.headers["cache-control"] == "no-store"
    )
    assert client.post(BASE + "pause", json={}).is_success and bridge.paused
    assert (
        client.get(
            BASE + "status", headers={"Origin": "https://foreign.invalid"}
        ).status_code
        == 403
    )
    body = dict(
        number=r.json()["messages"][0]["number"],
        owner=OWNER,
        id="msg",
        text="pare",
        at=int(time.time()),
    )
    assert client.post(BASE + "event", json=body).status_code == 403
    assert client.post(
        BASE + "event", json=body, headers={"Authorization": "Bearer secret-test"}
    ).is_success
    assert client.get(BASE + "status").json()["messages"][0]["chat"] == "blocked"


def test_bridge_loopback_with_fake_client(queue, tmp_path, monkeypatch):
    """Run real HTTP on both sides with a fake in place of WhatsApp Web."""
    import json
    import shutil
    import socket
    import threading
    from pathlib import Path
    import uvicorn
    from leadflow_agent.autopilot import local_wa

    src = local_wa.folder()
    if not shutil.which("node") or not (src / "node_modules/qrcode").is_dir():
        pytest.skip("Install the optional connector to run loopback")
    fake = tmp_path / "connector"
    fake.mkdir()
    (fake / "node_modules/whatsapp-web.js").mkdir(parents=True)
    (fake / "node_modules/whatsapp-web.js/index.js").write_text("""
    const fs=require('fs')
    class LocalAuth { constructor(opts){ this.dir=opts.dataPath } }
    class Client extends require('events').EventEmitter {
      constructor(opts){super();this.dir=opts.authStrategy.dir;this.info={wid:{user:'5513900000000'}}}
      async initialize(){
        const file=this.dir+'/mock'
        if(!fs.existsSync(file)) {fs.writeFileSync(file,'fixture');this.emit('qr','fake')}
        this.emit('ready')
      }
      async getNumberId(n){return {_serialized:n+'@c.us'}}
      async sendMessage(from){
        setTimeout(()=>this.emit('message',{from,type:'chat',timestamp:Math.floor(Date.now()/1000),
           body:'pare',id:{_serialized:'fake-in'}}),250)
        return {id:{_serialized:'fake-out'}}
      }
      async destroy(){}
    }
    module.exports={Client,LocalAuth}
    """)
    code = (
        (src / "index.cjs")
        .read_text()
        .replace("'qrcode'", json.dumps(str(src / "node_modules/qrcode")))
    )
    (fake / "index.cjs").write_text(code)
    monkeypatch.setattr(local_wa, "folder", lambda: fake)
    monkeypatch.setattr(local_wa,"prepare_connector",lambda root:shutil.which("node"))
    monkeypatch.setattr(local_wa,"runtime_connector",lambda root:root)
    monkeypatch.setattr(local_wa, "hours", lambda dt: True)
    monkeypatch.setattr(local_wa, "bridge", Bridge())
    b = local_wa.bridge
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(
            uvicorn.Config(create_app(), log_level="error", lifespan="off")
        )
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()

        def wait(predicate):
            for _ in range(160):
                if predicate():
                    return
                time.sleep(0.05)
            raise AssertionError(b.view["state"])

        try:
            wait(lambda: server.started)
            # Pause the whole agency so resume cannot send until the restart is verified.
            with queue.tasks.transaction():
                queue.db.execute("INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')")
            b.start(sock.getsockname()[1], persistent=True)
            wait(lambda: b.view["state"] == "ready")
            assert b.paused and b.view["owner"] == OWNER
            b.resume()
            b.close()
            b.restore(sock.getsockname()[1])
            wait(lambda: b.view["state"] == "ready" and not b.paused)
            assert b.view["owner"] == OWNER
            assert local_wa.session_preferences()["resume"] is True
            with queue.tasks.transaction():
                queue.db.execute("DELETE FROM app_settings WHERE key='agency_paused'")
            wait(
                lambda: queue.db.execute("SELECT state FROM local_chats").fetchone()[0]
                == "blocked"
            )
            assert [
                m[0]
                for m in queue.db.execute(
                    "SELECT provider_id FROM local_messages ORDER BY id"
                )
            ] == ["fake-out", "fake-in"]
        finally:
            b.close()
            server.should_exit = True
            thread.join(4)


def test_reservation_at_limit(queue):
    with queue.tasks.transaction():
        queue.db.execute(
            "INSERT INTO app_settings(key,value_json) VALUES('contact_cap','1')"
        )
        j = queue.claim()
        assert queue.usage()["reserved"] == 1
        assert queue.claim(j["id"])["id"] == j["id"]
        queue.finish(j, None)
        assert queue.usage()["reserved"] == 1


def test_user_takes_over(queue):
    with queue.tasks.transaction():
        number = queue.db.execute("SELECT number FROM local_chats").fetchone()[0]
        queue.stop(number)
        assert not queue.claim()
        queue.receive(number, "sim", "abc", int(time.time()))
        assert not queue.claim()


def test_upgrade_18_to_19(tmp_path, monkeypatch):
    from leadflow_agent.storage import DB_SCHEMA_VERSION

    monkeypatch.setenv("LEADFLOW_STATE_DIR", str(tmp_path))
    path = tmp_path / "old.db"
    with closing(LeadStore(path)) as db:
        for table in ("local_preview_deploys", "local_preview_preferences", "local_messages", "local_chats", "local_guard"):
            db.conn.execute("DROP TABLE " + table)
        db.conn.execute(
            "INSERT INTO app_settings(key,value_json) VALUES('contact_cap','7')"
        )
        db.conn.execute("PRAGMA user_version=18")
        db.conn.commit()
    with closing(LeadStore(path)) as up:
        assert up.conn.execute("PRAGMA user_version").fetchone()[0] == DB_SCHEMA_VERSION
        assert up.contact_usage() == dict(sent=0, reserved=0, limit=7)
        assert not up.conn.execute("PRAGMA foreign_key_check").fetchall()
        assert next((tmp_path / "backups").glob("leadflow-pre-migracao*.sqlite3"))


def test_legacy_offer_handoff_without_publication(qualified, monkeypatch):
    from leadflow_agent.autopilot.local_queue import INVITE, ACCEPT
    from leadflow_agent.autopilot.managed_sites import advance
    q, c = qualified
    with q.tasks.transaction():
        now = int(time.time())
        assert not q.claim()
        q.receive(c["number"], "oi", "a", now)
        q.receive("5511988888888", "Olá!", "b", now)
        q.receive(c["number"], INVITE, "expired", now - 90000)
        assert not q.claim()
        q.authorize(c["key"], c["number"], c["body"], "Pedido recebido pelo WhatsApp · histórico legado")
        q.db.execute("UPDATE local_messages SET body=body||? WHERE kind='initial'", (ACCEPT,))
        job = q.claim()
        assert job["kind"] == "initial" and ACCEPT in job["body"]
        q.finish(job, "first")
        for _ in range(2):
            q.receive(c["number"], ACCEPT + "Cortes, Barba", "yes-explicit", int(time.time()))
        assert q.ops.row(c["key"])["payment_state"] == "none"
        assert not q.db.execute("SELECT 1 FROM managed_sites").fetchone()
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0] == "human"
        assert q.db.execute("SELECT phase FROM local_sales").fetchone()[0] == "closed"
        assert q.db.execute("SELECT count(*) FROM local_attention WHERE kind='purchase'").fetchone()[0] == 1
        assert q.db.execute("SELECT count(*) FROM commercial_order_events WHERE kind='sale_handoff'").fetchone()[0] == 1
    monkeypatch.setenv("LEADFLOW_NETLIFY_TOKEN", "fake-only")
    with patch("leadflow_agent.autopilot.managed_sites.api") as api:
        advance(q.tasks)
        api.assert_not_called()


def test_no_assumed_acceptance(queue):
    q = queue
    with q.tasks.transaction():
        job = q.claim()
        q.finish(job, "first")
        q.receive(
            job["number"],
            "Se eu disser ACEITO SITE 99, tem contrato?",
            "maybe",
            int(time.time()),
        )
        assert q.ops.row(job["lead_key"])["payment_state"] == "none"


@pytest.mark.parametrize("old_state", ["prepared", "created", "checking", "working", "uncertain"])
def test_legacy_publication_stops_preserving_history(queue, monkeypatch, old_state):
    from leadflow_agent.autopilot.managed_sites import advance, prepare
    q = queue
    with q.tasks.transaction():
        job = q.claim()
        q.finish(job, "first")
        q.receive(job["number"], "Quero ver a prévia", "accept", int(time.time()))
        # Construct the persisted state generated by the old release.
        prepare(q.tasks, job["lead_key"], job["number"], "Cortes", "accept")
        q.stop(job["number"], "building")
        q.db.execute("UPDATE managed_sites SET state=?,site='site-id',deploy='deploy-id'", (old_state,))
        q.db.execute("INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')")
    monkeypatch.setenv("LEADFLOW_NETLIFY_TOKEN", "fake")
    with patch("leadflow_agent.autopilot.managed_sites.api") as api, patch("leadflow_agent.autopilot.managed_sites.verify") as verify:
        advance(q.tasks)
        advance(q.tasks)
        api.assert_not_called()
        verify.assert_not_called()
    saved = q.db.execute("SELECT * FROM managed_sites").fetchone()
    assert (saved["state"], saved["site"], saved["deploy"]) == ("uncertain", "site-id", "deploy-id")
    assert q.db.execute("SELECT state FROM local_chats").fetchone()[0] == "human"
    assert q.db.execute("SELECT count(*) FROM local_attention WHERE kind='purchase'").fetchone()[0] == 1
    assert q.ops.row(job["lead_key"])["payment_state"] == "none"


def test_hosting_does_not_echo_secret(queue):
    client = TestClient(create_app())
    with patch(
        "leadflow_agent.autopilot.managed_sites.configure",
        side_effect=ValueError("sensitive-test"),
    ):
        r = client.post(
            BASE + "hosting", json={"token": "sensitive-test", "confirmed": True}
        )
        assert r.status_code == 409 and "sensitive-test" not in r.text


def test_sales_preview_to_handoff(queue, monkeypatch):
    from leadflow_agent.autopilot.local_sales import preview, schedule, CLOSE

    q = queue
    with q.tasks.transaction():
        first = q.claim()
        n = first["number"]
        q.finish(first, "first")

        def exchange(body, i):
            q.receive(n, body, "customer" + str(i), int(time.time()))
            q.db.execute("UPDATE local_guard SET next_at=0")
            j = q.claim()
            assert j
            if j["kind"] == "preview":
                assert "Loja A" in preview(q, j)
                assert "Corte" in preview(q, j)
            q.finish(j, "bot" + str(i))
            return j

        exchange("Quanto custa?", 1)
        exchange("Está caro", 2)
        exchange("Qual o prazo?", 3)
        exchange("Quero ver uma prévia", 4)
        assert exchange("Corte, Barba", 5)["kind"] == "preview"
        assert exchange("Serviços: Corte, Luzes", 6)["kind"] == "preview"
        q.db.execute(
            "UPDATE local_messages SET processed=unixepoch()-15000 WHERE kind='preview'"
        )
        schedule(q)
        schedule(q)
        assert (
            q.db.execute(
                "SELECT count(*) FROM local_messages WHERE kind='follow'"
            ).fetchone()[0]
            == 1
        )
        exchange("sim", 7)
        exchange("Quero fechar por R$ 99?", 8)
        assert not q.db.execute("SELECT job FROM local_sales").fetchone()[0]
        q.receive(n, CLOSE, "deal", int(time.time()))
        q.receive(n, CLOSE, "deal", int(time.time()))
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0] == "human"
        assert q.db.execute(
            "SELECT job FROM local_sales WHERE phase='closed'"
        ).fetchone()[0]
        assert not q.db.execute("SELECT 1 FROM managed_sites").fetchone()
        assert q.ops.row(first["lead_key"])["payment_state"] == "none"
        assert not q.db.execute(
            "SELECT 1 FROM local_messages WHERE state='queued'"
        ).fetchone()

    monkeypatch.setattr(bridge, "view", dict(owner=OWNER, state="ready", qr=""))
    client = TestClient(create_app())
    assert client.get(BASE + "signal").json()["closed"] == 1
    with patch.object(bridge, "view", dict(owner="", state="off", qr="")):
        assert client.get(BASE + "closings").json()[0]["number"] == n
    assert client.get(BASE + "status").json()["deals"][0]["number"] == n
    assert client.post(BASE + "assumed", json=dict(number=n, owner=OWNER)).is_success
    assert client.get(BASE + "signal").json()["closed"] == 0
    assert client.get(BASE + "closings").json() == []


def test_permission_match(qualified):
    from leadflow_agent.autopilot.local_sales import enroll_permissions

    q, c = qualified
    with q.tasks.transaction():
        enroll_permissions(q)
        assert not q.claim()
        q.db.execute(
            "INSERT INTO local_permissions VALUES(?,?,?,unixepoch()+100)",
            (OWNER, c["number"], "form 1234"),
        )
        enroll_permissions(q)
        enroll_permissions(q)
        assert q.db.execute("SELECT count(*) FROM local_messages").fetchone()[0] == 1
        j = q.claim()
        assert j and j["number"] == c["number"]
        q.db.execute("DELETE FROM local_permissions")
        assert not q.claim(j["id"])


def test_ambiguous_question_uses_optional_gemini(queue):
    from leadflow_agent.autopilot import local_sales, wa_agent
    from leadflow_agent.config import Settings

    q = queue
    with q.tasks.transaction():
        wa_agent.write_value(q.db, "agent", dict(ai=True, limit=1, instructions=""))
        first = q.claim()
        q.finish(first, "hello")
        q.receive(first["number"], "Como funciona isso?", "doubt", int(time.time()))
        q.db.execute("UPDATE local_guard SET next_at=0")
        j = q.claim()
        assert j["kind"] == "assist"
    with (
        patch.object(Settings, "load") as settings,
        patch.object(wa_agent, "choose", return_value="goal") as choose,
    ):
        settings.return_value.gemini_api_key = "fake"
        local_sales.refine(q, j)
        local_sales.refine(q, j)
        assert choose.call_count == 1
    assert "objetivo" in j["body"]
    assert not q.db.execute("SELECT 1 FROM local_sales WHERE phase='closed'").fetchone()


def test_external_import_and_revoke(qualified, monkeypatch):
    from leadflow_agent.autopilot.local_sales import enroll_permissions

    q, c = qualified
    monkeypatch.setattr(bridge, "view", dict(owner=OWNER, state="ready", qr=""))
    client = TestClient(create_app())
    data = dict(
        owner=OWNER,
        confirmed=True,
        entries=[dict(number=c["number"], proof="form 184")],
    )
    assert client.post(BASE + "permissions", json=data).is_success
    with q.tasks.transaction():
        enroll_permissions(q)
        assert q.claim()
    assert client.post(
        BASE + "revoke", json=dict(owner=OWNER, number=c["number"])
    ).json()["removed"]
    assert not q.claim(1)
    assert client.get(BASE + "status").json()["permissions"] == 0


def test_web_auto_open_and_connector_sync(qualified, monkeypatch):
    from urllib.parse import urlsplit, parse_qs
    from leadflow_agent.autopilot import web_greetings

    q, c = qualified
    app = create_app()
    app.state.web_drafts = True
    client = TestClient(app)
    monkeypatch.setattr(bridge, "view", dict(owner=OWNER, state="ready", qr=""))
    monkeypatch.setattr(bridge, "token", "secret-test")
    with patch.object(
        web_greetings.webbrowser, "open_new_tab", return_value=True
    ) as open_tab:
        assert (
            client.post(BASE + "web-draft", json={"command": "disable"}).json()["item"]
            is None
        )
        assert not open_tab.called
        item = client.post(BASE + "web-draft", json={"command": "enable"}).json()[
            "item"
        ]
        assert client.post(BASE + "web-draft", json={}).json()["item"] == item
        assert not open_tab.called
        assert client.post(
            BASE + "web-draft", json={"command": "retry", "key": c["key"]}
        ).is_success
        assert open_tab.call_count == 1
        link = urlsplit(open_tab.call_args.args[0])
        assert link.netloc == "web.whatsapp.com" and link.path == "/send"
        params = parse_qs(link.query)
        assert params["phone"] == [c["number"]] and "Loja A" in params["text"][0]
        assert not q.ops.row(c["key"]) and q.usage()["sent"] == 0 and not q.claim()
        receipt = dict(
            web_greetings.target(q.db, OWNER),
            at=int(time.time()),
            owner=OWNER,
            id="out1",
        )
        headers = {"Authorization": "Bearer secret-test"}
        assert not client.post(
            BASE + "web-receipt", json={**receipt, "digest": "b" * 64}, headers=headers
        ).json()["accepted"]
        assert client.post(BASE + "web-receipt", json=receipt, headers=headers).json()[
            "accepted"
        ]
        assert not client.post(
            BASE + "web-receipt", json=receipt, headers=headers
        ).json()["accepted"]
        assert q.usage()["sent"] == 1
        assert client.post(BASE + "web-draft", json={}).json()["item"] is None
        with q.tasks.transaction():
            q.receive(c["number"], "Quanto custa?", "in1", int(time.time()))
            assert "99" in q.claim()["body"]


def test_web_manual_confirmation_and_pause(qualified):
    from leadflow_agent.autopilot import web_greetings as web

    q, c = qualified
    with patch.object(web.webbrowser, "open_new_tab", return_value=True) as opened:
        with q.tasks.transaction():
            q.db.execute(
                "INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')"
            )
        assert not web.tick(q)["item"] and not opened.called
        with q.tasks.transaction():
            q.db.execute("DELETE FROM app_settings WHERE key='agency_paused'")
        assert web.tick(q)["item"]
        assert not web.confirm(q.tasks, c["key"])
        web.tick(q, "retry", c["key"])
        assert web.confirm(q.tasks, c["key"])
        assert q.usage()["sent"] == 1
        assert not web.tick(q)["item"]


def test_web_skip_never_sends_or_reopens(qualified):
    from leadflow_agent.autopilot import web_greetings as web

    q, c = qualified
    with patch.object(web.webbrowser, "open_new_tab", return_value=False) as launch:
        assert web.tick(q)["item"]["state"] == "review"
        assert not web.tick(q, "skip", c["key"])["item"]
        assert not web.tick(q)["item"]
        assert launch.call_count == 0 and not q.ops.row(c["key"])
        assert q.usage()["sent"] == 0 and not q.claim()


def test_personalized_authorized_send_without_web(qualified):
    import json
    from leadflow_agent.autopilot import web_greetings

    q, c = qualified
    with q.tasks.transaction():
        q.db.execute(
            "INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('contact_message_template',?)",
            (json.dumps("Olá, {{name}}! Tudo bem em {{city}}?"),),
        )
        q.db.execute(
            "INSERT INTO local_permissions VALUES(?,?,?,unixepoch()+100)",
            (OWNER, c["number"], "form 45"),
        )
    b = Bridge()
    b.paused = False
    sent = []

    def fake_call(path, data):
        if path == "send":
            sent.append(data)
            return {"id": "confirmed-1"}
        return {}

    with (
        patch.object(web_greetings.webbrowser, "open_new_tab") as launch,
        patch.object(b, "call", side_effect=fake_call),
        patch("leadflow_agent.autopilot.local_wa.hours", return_value=True),
    ):
        assert not web_greetings.tick(LocalQueue(q.tasks, ""))["item"]
        assert not web_greetings.tick(q)["item"]
        b.tick(OWNER)
        b.tick(OWNER)
        assert not launch.called
    assert len(sent) == 1 and sent[0]["number"] == c["number"]
    assert sent[0]["text"] == "Olá, Loja A! Tudo bem em Santos?"
    assert q.usage()["sent"] == 1


def test_desktop_consent_dialog(qualified, monkeypatch):
    q, c = qualified
    app = create_app()
    app.state.web_drafts = True
    client = TestClient(app)
    monkeypatch.setattr(bridge, "view", dict(owner=OWNER, state="ready", qr=""))
    monkeypatch.setattr(bridge, "paused", False)
    with patch("webbrowser.open_new_tab", return_value=True) as launch:
        item = client.post(BASE + "web-draft", json={}).json()["item"]
        assert not launch.called and not q.claim()
        send = lambda **kw: client.post(
            BASE + "approve-greeting", json={**item, "confirmed": True, **kw}
        )
        assert send(confirmed=False).status_code == 422
        assert send(number="5513911111111").status_code == 409
        assert send(body="texto alterado").status_code == 409
        assert not launch.called and not q.claim()
        assert send().json() == {"queued": True, "opened": True}
        assert send().status_code == 409
        assert launch.call_count == 1 and "text=" not in launch.call_args.args[0]
        assert q.usage()["sent"] == 0
        with q.tasks.transaction():
            j = q.claim()
            assert j["body"] == item["body"] and j["number"] == item["number"]
            q.finish(j, "first")
            q.receive(j["number"], "Quanto custa?", "in-1", int(time.time()))
            assert (
                q.db.execute(
                    "select count(*) from local_messages where kind='reply'"
                ).fetchone()[0]
                == 1
            )


def test_connector_auto_setup(tmp_path):
    from leadflow_agent.autopilot.local_wa import prepare_connector
    from subprocess import CompletedProcess
    (tmp_path/"index.cjs").touch()
    (tmp_path/"package-lock.json").touch()
    ok=CompletedProcess([],0)
    fail=CompletedProcess([],1)
    with patch("shutil.which",side_effect=lambda tool:tool), patch("subprocess.run",side_effect=[ok,fail,ok,ok,ok,ok]) as runner:
        assert prepare_connector(tmp_path)=="node"
        assert prepare_connector(tmp_path)=="node"
        installs=[a for a in runner.call_args_list if "ci" in a.args[0]]
        assert len(installs)==1 and "--ignore-scripts" in installs[0].args[0]
        assert installs[0].kwargs["cwd"]==tmp_path
    with patch("shutil.which",return_value=None),pytest.raises(HTTPException,match="Node.js"):
        prepare_connector(tmp_path)


@pytest.mark.parametrize("state", ["queued", "sending", "uncertain", "sent", "cancelled"])
def test_manual_open_preserves_local_binding_with_meta_configured(queue, monkeypatch, state):
    from leadflow_agent.autopilot.wa_connection import WhatsAppConfig
    q = queue
    key, number = q.db.execute("SELECT lead_key,number FROM local_chats").fetchone()
    with q.tasks.transaction():
        q.db.execute("UPDATE local_messages SET state=? WHERE kind='initial'", (state,))
        if state in ("uncertain", "cancelled"):
            q.db.execute("UPDATE local_chats SET state='human'")
    monkeypatch.setattr(WhatsAppConfig, "load", classmethod(lambda cls: cls("123", "v25.0", "token", "secret", "verify")))
    client = TestClient(create_app())
    response = client.post(f"/api/v1/autopilot/ops/leads/{key}/start-whatsapp", json={})
    assert response.status_code == 200, response.text
    data = response.json()
    if state == "cancelled":
        assert "text=" in data["url"]
        assert data.get("mode") != "inspect_local"
    else:
        assert data["mode"] == "inspect_local"
        assert data["local_state"] == state
        assert data["url"] == f"https://web.whatsapp.com/send?phone={number}"
    assert q.db.execute("SELECT phone_id FROM whatsapp_threads").fetchone()[0] == "local:" + OWNER
    assert q.db.execute("SELECT count(*) FROM local_messages").fetchone()[0] == 1
    assert q.db.execute("SELECT state FROM local_messages").fetchone()[0] == state
    assert q.ops.row(key)["contact_state"] == "approved"


def test_office_reports_actual_first_contact_and_no_remaining_candidates(queue, monkeypatch):
    q = queue
    key = q.db.execute("SELECT lead_key FROM local_chats").fetchone()[0]
    app = create_app()
    app.state.web_drafts = True
    monkeypatch.setattr(bridge, "view", dict(owner=OWNER, state="ready", qr=""))
    monkeypatch.setattr(bridge, "paused", False)
    client = TestClient(app)
    result = client.post(BASE + "web-draft", json={}).json()
    assert result["candidates"] == 0
    assert result["waiting"] == 1
    assert result["recentInitial"]["state"] == "queued"
    with q.tasks.transaction():
        q.stop(q.db.execute("SELECT number FROM local_chats").fetchone()[0])
        q.ops.record_event(key, "local_unreachable", {"reason": "Número não localizado"}, "2026-12-14")
    result = client.post(BASE + "web-draft", json={}).json()
    assert result["waiting"] == 0
    assert result["recentInitial"]["state"] == "cancelled"
    assert result["recentInitial"]["event"] == "local_unreachable"


def test_manual_open_rejects_actual_recipient_change(queue):
    q = queue
    key = q.db.execute("SELECT lead_key FROM local_chats").fetchone()[0]
    with q.tasks.transaction():
        q.db.execute("UPDATE whatsapp_threads SET recipient='5513999999999'")
    response = TestClient(create_app()).post(f"/api/v1/autopilot/ops/leads/{key}/start-whatsapp", json={})
    assert response.status_code == 409
    assert "vínculo local mudou" in response.json()["detail"]
    assert q.db.execute("SELECT state FROM local_messages").fetchone()[0] == "queued"


def test_linked_commercial_reply_clock_skew_does_not_change_permissions(queue):
    q=queue
    with q.tasks.transaction():
        first=q.claim()
        q.finish(first,"clock-first")
        n=first["number"]
        q.receive(n,"Quanto custa?","clock-in",int(time.time())+180)
        q.db.execute("UPDATE local_guard SET next_at=0")
        job=q.claim()
        assert job and "R$ 99" in job["body"]
        q.finish(job,"clock-reply")
        assert q.usage()["sent"]==1
        assert q.ops.row(first["lead_key"])["payment_state"]=="none"


def test_real_voice_purchase_persists_handoff_and_never_charges(queue, monkeypatch):
    from leadflow_agent.autopilot import local_voice, attention, local_sales
    from leadflow_agent.config import Settings
    q=queue
    with q.tasks.transaction():
        first=q.claim()
        n=first["number"]
        q.finish(first,"real-initial")
        q.receive(n,"Quero ver a prévia","real-preview-request",int(time.time()))
        q.db.execute("UPDATE local_guard SET next_at=0")
        q.finish(q.claim(),"real-ask")
        q.receive(n,"Serviços: corte, barba","real-items",int(time.time()))
        q.db.execute("UPDATE local_guard SET next_at=0")
        preview=q.claim()
        assert preview["kind"]=="preview" and "data:image/jpeg" in local_sales.preview(q,preview)
        q.finish(preview,"real-preview")
    monkeypatch.setattr(local_voice.Settings,"load",classmethod(lambda cls:Settings(gemini_api_key="fake",db_path=str(q.tasks.leads.path))))
    monkeypatch.setattr(local_voice,"transcribe",lambda *_:"Então, eu quero fechar o negócio. Eu quero comprar o serviço por R$ 99. Como é que eu faço?")
    local_voice.ingest(q.tasks,q.owner,n,"real-voice-deal",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    with q.tasks.transaction():
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="human"
        assert q.db.execute("SELECT phase FROM local_sales").fetchone()[0]=="closed"
        assert q.ops.row(first["lead_key"])["payment_state"]=="none"
        assert not q.db.execute("SELECT 1 FROM managed_sites").fetchone()
        assert any(a["kind"]=="purchase" and not a["test"] for a in attention.pending(q.db))
    monkeypatch.setattr(bridge,"view",dict(owner="",state="off",qr=""))
    client=TestClient(create_app())
    assert client.get(BASE+"closings").json()[0]["number"]==n
    alerts=client.get(BASE+"attention").json()
    assert alerts[0]["kind"]=="purchase"
    assert client.post(BASE+"assumed",json={"number":n,"owner":q.owner}).is_success
    assert client.get(BASE+"attention").json()==[]


@pytest.mark.parametrize("body", [
    "Oi", "Boa noite", "Você tem o link do site?", "Quero ajuda com meu site que caiu",
    "Não quero um site", "Preciso recuperar a senha do site", "Quero o site de vocês",
])
def test_new_inbound_ignores_unrelated(qualified, body):
    q, _ = qualified
    count = q.tasks.leads.count_leads()
    with q.tasks.transaction():
        q.receive("5511988888888",body,"unrelated",int(time.time()))
        assert q.tasks.leads.count_leads()==count
        assert not q.db.execute("SELECT 1 FROM local_messages").fetchone()


@pytest.mark.parametrize("body", [
    "Olá, quero um site para minha empresa", "Quanto custa criar um site?",
    "Gostaria de um orçamento de site", "Você sabe se vocês fazem sites?",
    "Quero receber pelo WhatsApp a proposta de criação de site por R$ 99",
])
def test_new_inbound_without_mission(qualified, body):
    q, _ = qualified
    number="5511988888888"
    now=int(time.time())
    count=q.tasks.leads.count_leads()
    usage=q.usage()
    with q.tasks.transaction():
        q.receive(number,body,"expired-direct",now-90000)
        assert q.tasks.leads.count_leads()==count
        q.receive(number,body,"direct-request",now)
        q.receive(number,body,"direct-request",now)
        chat=q.db.execute("SELECT * FROM local_chats WHERE number=?",(number,)).fetchone()
        assert chat and q.valid(chat)
        lead=q.tasks.leads.get_lead(chat["lead_key"])
        assert lead["website"]["status"]=="unknown" and lead["name"]=="Contato recebido pelo WhatsApp"
        assert q.tasks.leads.count_leads()==count+1
        assert q.ops.row(chat["lead_key"])["permission_reference"].endswith("direct-request")
        assert q.db.execute("SELECT count(*) FROM local_messages WHERE kind='in'").fetchone()[0]==1
        assert not q.db.execute("SELECT 1 FROM local_messages WHERE kind='initial'").fetchone()
        job=q.claim()
        assert job and job["number"]==number and job["kind"] in {"reply","assist"}
        q.finish(job,"direct-reply")
        assert q.usage()["sent"]==usage["sent"] and q.usage()["reserved"]==usage["reserved"]
        q.receive(number,"PARE","direct-stop",now)
        q.receive(number,"Quero um site","direct-again",now)
        assert q.db.execute("SELECT state FROM local_chats WHERE number=?",(number,)).fetchone()[0]=="blocked"
        assert not q.claim()


def test_candidate_inbound_reuses_lead_without_initial(qualified):
    q,c=qualified
    count=q.tasks.leads.count_leads()
    with q.tasks.transaction():
        q.receive(c["number"],"Quero um site", "known-request",int(time.time()))
        assert q.tasks.leads.count_leads()==count
        assert q.db.execute("SELECT lead_key FROM local_chats").fetchone()[0]==c["key"]
        assert not q.db.execute("SELECT 1 FROM local_messages WHERE kind='initial'").fetchone()
