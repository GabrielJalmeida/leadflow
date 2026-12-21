import base64
import io
import time
import wave
from contextlib import closing
from unittest.mock import patch
import pytest
from leadflow_agent.autopilot import local_voice, local_sales, mission_command, wa_agent
from leadflow_agent.autopilot.local_queue import LocalQueue
from leadflow_agent.autopilot.store import TaskStore, TaskConflict
from leadflow_agent.config import Settings
from leadflow_agent.models import Lead, SearchGoal, QueryPlan, ResearchReport, IdentityStatus, WebsiteStatus
from leadflow_agent.storage import LeadStore
from leadflow_agent.agent import _build_web_discovery_query
from leadflow_agent.autopilot.director import Mission

OWNER="5513900000000"
NUMBER="5513900000001"

@pytest.mark.parametrize("command",["Buscar 10 Oficinas mecanicas em Fortaleza CE","10 Oficina mecanica Fortaleza CE","Buscar 10 Oficinas mecânicas em Fortaleza/CE","Busque 10 Oficinas mecânicas em Fortaleza, CE"])
def test_command_examples(command):
    result=mission_command.interpret(mission_command.Command(message=command),Settings(gemini_api_key=""))
    assert result["draft"]["target"]==10
    assert result["draft"]["city"]=="Fortaleza"
    assert result["draft"]["state"]=="CE"
    assert "oficina" in result["draft"]["segment"].casefold()

def test_command_followup_and_model_failure(monkeypatch):
    draft=mission_command.Draft(segment="Barbearias",city="Santos",state="SP",target=5)
    monkeypatch.setattr(mission_command.JsonHttpClient,"post_json",lambda *a,**k: (_ for _ in ()).throw(OSError()))
    result=mission_command.interpret(mission_command.Command(message="em Fortaleza CE",draft=draft),Settings(gemini_api_key="fake"))
    assert result["draft"]==dict(segment="Barbearias",city="Fortaleza",state="CE",target=5,instagram=False,no_site=True)
    assert result["source"]=="local"

def test_gemini_structured_command(monkeypatch):
    import json
    output=dict(segment="Oficinas mecânicas",city="Fortaleza",state="CE",target=12,instagram=False,no_site=True)
    monkeypatch.setattr(mission_command.JsonHttpClient,"post_json",lambda *a,**k:{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":json.dumps(output)}]}}]})
    result=mission_command.interpret(mission_command.Command(message="Quero doze oficinas da capital cearense"),Settings(gemini_api_key="fake"))
    assert result["source"]=="gemini" and result["draft"]==output

def test_retry_old_unqualified_without_duplicate(tmp_path):
    def lead(name,num,website=None):
        return Lead(name,city="Fortaleza",state="CE",phone=num,website=website,identity_status=IdentityStatus.MATCHED)
    items=[lead("Oficina Alpha","85999000001"),lead("Oficina Beta","85999000002"),lead("Oficina Gama","85999000003","https://gama.example")]
    with closing(LeadStore(str(tmp_path/"db"))) as store:
        report=ResearchReport(goal=SearchGoal("oficinas","Fortaleza"),plan=QueryPlan([]),leads=items,queries_executed=[],local_results_seen=3,duplicates_removed=0,started_at="a",finished_at="b")
        store.save_report(report)
        store.conn.execute("UPDATE leads SET lifecycle_status='contacted' WHERE name='Oficina Beta'")
        store.conn.commit()
        index=store.identity_index(retry_unqualified=True)
        assert index.match(items[0]) is None
        assert index.match(items[1]) and index.match(items[2])
        key=items[0].stored_key
        items[0].website_status=WebsiteStatus.NOT_FOUND
        report.leads=[items[0]]
        store.save_report(report)
        assert items[0].stored_key==key and store.count_leads()==3
        assert store.conn.execute("SELECT lifecycle_status FROM leads WHERE name='Oficina Beta'").fetchone()[0]=="contacted"

def test_discovery_uses_separate_terms_and_budget():
    goal=SearchGoal("oficinas mecânicas","Fortaleza",state="CE")
    assert '"oficinas mecânicas WhatsApp"' not in _build_web_discovery_query("oficinas mecânicas WhatsApp",goal,commercial=True)
    assert '"Fortaleza" CE' in _build_web_discovery_query("oficinas mecânicas WhatsApp",goal,commercial=True)
    mission=Mission(id="1"*32,segment=goal.segment,city=goal.city,state="CE",target=10,calls=40,provider="tavily",auto_queue=True,ai=True)
    req=mission.request(Settings(tavily_api_key="fake",gemini_api_key="fake"))
    assert req.features.investigation_limit>=15 and req.budgets.max_search_calls==40
    assert req.budgets.max_llm_calls==mission.llm_budget()

@pytest.fixture
def lab(tmp_path,monkeypatch):
    monkeypatch.setenv("LEADFLOW_DB",str(tmp_path/"lab.db"))
    monkeypatch.setenv("LEADFLOW_STATE_DIR",str(tmp_path))
    with closing(TaskStore(str(tmp_path/"lab.db"))) as t:
        yield LocalQueue(t,OWNER)

def sent(q, prefix="out"):
    job=q.claim()
    assert job
    q.finish(job,prefix+str(job["id"]))
    return job

def inbound(q,body,n):
    q.receive(NUMBER,body,"in"+str(n),int(time.time()))

def test_complete_isolated_sales_even_outside_hours(lab,monkeypatch):
    q=lab
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:False)
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        assert sent(q)["kind"]=="test"
        inbound(q,"Quanto custa?",1)
        assert "R$ 99" in sent(q)["body"]
        inbound(q,"Quero ver a prévia",2)
        assert "serviços" in sent(q)["body"]
        inbound(q,"Serviços: corte, barba",3)
        job=q.claim()
        assert job["kind"]=="preview" and "Empresa de teste LeadFlow" in local_sales.preview(q,job)
        q.finish(job,"preview1")
        inbound(q,"Quero fechar por R$ 99",4)
        assert "TESTE CONCLUÍDO" in sent(q)["body"]
        assert q.db.execute("SELECT phase FROM local_sales").fetchone()[0]=="closed"
        assert q.db.execute("SELECT count(*) FROM commercial_orders").fetchone()[0]==0
        assert q.db.execute("SELECT count(*) FROM managed_sites").fetchone()[0]==0
        assert q.usage()["sent"]==0 and q.usage()["next"]==0
        q.test(NUMBER,commercial=True)
        assert sent(q)["kind"]=="test"
        with pytest.raises(TaskConflict):
            q.test(OWNER,commercial=True)

def test_audio_transcript_and_text_reply(lab,monkeypatch):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        assert local_voice.enabled(q.db)  # No manual activation in the default flow.
        assert wa_agent.read_value(q.db,"voice",None) is None
    monkeypatch.setattr(local_voice.Settings,"load",classmethod(lambda cls:Settings(gemini_api_key="fake")))
    monkeypatch.setattr(local_voice,"transcribe",lambda settings,media:"Quanto custa?")
    local_voice.ingest(q.tasks,OWNER,NUMBER,"voice1",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    local_voice.ingest(q.tasks,OWNER,NUMBER,"voice1",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    assert q.db.execute("SELECT count(*) FROM local_messages WHERE provider_id='voice1'").fetchone()[0]==1
    assert q.db.execute("SELECT state FROM local_voice").fetchone()[0]=="transcribed"
    with q.tasks.transaction():
        job=q.claim()
    assert "R$ 99" in job["body"]
    monkeypatch.setattr(local_voice,"speak",lambda *a:pytest.fail("TTS must not be called"))
    assert local_voice.prepare(q,job) is None
    assert not q.db.execute("SELECT 1 FROM local_voice_output WHERE job=?",(job["id"],)).fetchone()


def test_no_audio_processing_for_unlinked_or_disabled(lab,monkeypatch):
    q=lab
    monkeypatch.setattr(local_voice,"transcribe",lambda *a:pytest.fail("must not send audio"))
    local_voice.ingest(q.tasks,OWNER,NUMBER,"unknown",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    assert not q.db.execute("SELECT 1 FROM local_voice").fetchone()
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        wa_agent.write_value(q.db,"voice",False)
    local_voice.ingest(q.tasks,OWNER,NUMBER,"disabled",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    assert q.db.execute("SELECT state FROM local_voice").fetchone()[0]=="unavailable"
    assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="human"

def test_audio_provider_payloads_and_wav_validation(monkeypatch):
    wav=io.BytesIO()
    with wave.open(wav,"wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(b"\0"*480)
    data=base64.b64encode(wav.getvalue()).decode()
    def response(self,url,**kw):
        if url.endswith(":generateContent"):
            assert kw["payload"]["contents"][0]["parts"][1]["inlineData"]["mimeType"]=="audio/ogg"
            return {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"Olá"}]}}]}
        assert kw["payload"]["response_format"]=={"type":"audio"}
        return {"steps":[{"type":"model_output","content":[{"type":"audio","data":data}]}]}
    monkeypatch.setattr(local_voice.JsonHttpClient,"post_json",response)
    settings=Settings(gemini_api_key="fake")
    assert local_voice.transcribe(settings,{"mime":"audio/ogg","data":"AAAA"})=="Olá"
    assert local_voice.speak(settings,"Olá")["data"]==data

def test_lab_challenge_requires_matching_code_and_stays_isolated(lab,monkeypatch):
    q=lab
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:False)
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True,from_phone=True)
        challenge=q.test_watch()["challenge"]
        assert challenge.startswith("LEADFLOW TESTE ")
        assert q.claim() is None
        inbound(q,"Quanto custa?",11)
        inbound(q,"LEADFLOW TESTE 000000000000",12)
        assert q.claim() is None
        assert q.db.execute("SELECT count(*) FROM local_messages").fetchone()[0]==0
        q.receive(NUMBER,challenge,"old",q.test_watch()["authorized_at"]-1)
        assert q.claim() is None
        inbound(q,challenge,13)
        assert q.test_watch()["challenge"] is None
        assert sent(q)["kind"]=="test"
        inbound(q,"Quanto custa?",14)
        assert "R$ 99" in sent(q)["body"]
        assert q.usage()["sent"]==0 and q.usage()["next"]==0
        assert q.db.execute("SELECT count(*) FROM commercial_orders").fetchone()[0]==0

def test_lab_failed_lookup_reports_reason_and_can_restart(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa
    q=lab
    monkeypatch.setattr(local_wa,"hours",lambda _:False)
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:False)
    b=local_wa.Bridge()
    b.paused=False
    b.view=dict(state="ready",qr="",owner=OWNER)
    monkeypatch.setattr(local_wa,"bridge",b)
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
    calls=[]
    def call(path,data):
        calls.append((path,data))
        return {"unreachable":True,"reason":"identity_mismatch"} if path=="send" else {}
    monkeypatch.setattr(b,"call",call)
    b.tick(OWNER)
    assert calls[-1][0]=="send" and calls[-1][1]["number"]==NUMBER
    assert q.db.execute("SELECT state FROM local_messages").fetchone()[0]=="cancelled"
    status=local_wa.status()
    assert status["test_session"]["phase"]=="send_error"
    assert "identificação diferente" in status["test_session"]["reason"]
    assert "Nenhum envio realizado" in status["test_session"]["reason"]
    assert not status["paused"]
    assert q.usage()["sent"]==0
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True,from_phone=True)
        inbound(q,q.test_watch()["challenge"],15)
        assert sent(q)["kind"]=="test"

def test_lab_rapid_response_does_not_cancel_greeting(lab,monkeypatch):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        inbound(q,"Quanto custa?",16)
        assert sent(q)["kind"]=="test"
        assert "R$ 99" in sent(q)["body"]


def test_lab_legacy_id_real_loopback(lab,tmp_path,monkeypatch):
    """Exercise queue → local HTTP → mock WhatsApp → incoming reply → queue."""
    import json
    import shutil
    import socket
    import threading
    import uvicorn
    from leadflow_agent.api import create_app
    from leadflow_agent.autopilot import local_wa
    q=lab
    # Use a distinct, synthetic Brazilian mobile identity with ninth digit.
    number="5513999999999"
    src=local_wa.folder()
    if not shutil.which("node") or not (src/"node_modules/qrcode").is_dir():
        pytest.skip("Install the optional connector to run loopback")
    fake=tmp_path/"connector"
    fake.mkdir()
    (fake/"node_modules/whatsapp-web.js").mkdir(parents=True)
    (fake/"node_modules/whatsapp-web.js/index.js").write_text("""
    class LocalAuth { constructor(opts){ this.dir=opts.dataPath } }
    class Client extends require('events').EventEmitter {
      constructor(opts){super();this.info={wid:{user:'5513900000000'}};this.sends=0}
      async initialize(){this.emit('ready')}
      async getNumberId(n){
        if(n!=='5513999999999') throw Error('Unexpected lookup')
        return {_serialized:'551399999999@c.us'}
      }
      async sendMessage(to,body){
        if(to!=='551399999999@c.us') throw Error('Unexpected recipient')
        this.sends++
        if(this.sends===1) setTimeout(()=>this.emit('message',{from:to,type:'chat',
          timestamp:Math.floor(Date.now()/1000)+180,body:'Quanto custa?',id:{_serialized:'mock-lab-in'}}),250)
        return {id:{_serialized:'mock-lab-out-'+this.sends}}
      }
      async destroy(){}
    }
    module.exports={Client,LocalAuth}
    """)
    (fake/"index.cjs").write_text((src/"index.cjs").read_text().replace("'qrcode'",json.dumps(str(src/"node_modules/qrcode"))))
    monkeypatch.setattr(local_wa,"folder",lambda:fake)
    monkeypatch.setattr(local_wa,"prepare_connector",lambda root:shutil.which("node"))
    monkeypatch.setattr(local_wa,"runtime_connector",lambda root:root)
    monkeypatch.setattr(local_wa,"hours",lambda _:False)
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:False)
    b=local_wa.Bridge()
    monkeypatch.setattr(local_wa,"bridge",b)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        server=uvicorn.Server(uvicorn.Config(create_app(),log_level="error",lifespan="off"))
        thread=threading.Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
        thread.start()
        def wait(predicate):
            for _ in range(240):
                if predicate():return
                time.sleep(.05)
            raise AssertionError("Timed out: "+str(b.view))
        try:
            wait(lambda:server.started)
            b.start(sock.getsockname()[1],persistent=True)
            wait(lambda:b.view["state"]=="ready")
            b.resume()
            with q.tasks.transaction():
                q.test(number,commercial=True)
            wait(lambda:bool(q.db.execute("SELECT 1 FROM local_messages WHERE provider_id='mock-lab-out-2' AND state='sent'").fetchone()))
            rows=q.db.execute("SELECT number,kind,state,body FROM local_messages ORDER BY id").fetchall()
            assert [(r["kind"],r["state"]) for r in rows]==[("test","sent"),("in","received"),("reply","sent")]
            assert all(r["number"]==number for r in rows)
            assert "R$ 99" in rows[-1]["body"]
            assert q.usage()["sent"]==0
        finally:
            b.close()
            server.should_exit=True
            thread.join(4)

def test_clock_skew_reproduces_screenshot_then_replies(lab,monkeypatch):
    q=lab
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:False)
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        pc=int(time.time())
        q.receive(NUMBER,"Boa noite","skew1",pc+180)
        q.receive(NUMBER,"Quanto custa?","skew2",pc+209)
        # Both live events must be recognized despite a few minutes' drift.
        assert q.db.execute("SELECT count(*) FROM local_messages WHERE kind='in' AND state='received'").fetchone()[0]==2
        assert q.db.execute("SELECT max(created) FROM local_messages WHERE kind='in'").fetchone()[0]<=int(time.time())
        assert "R$ 99" in sent(q)["body"]
        assert q.claim() is None
        q.receive(NUMBER,"Quanto custa?","skew2",pc+209)
        assert q.claim() is None
        assert q.usage()["sent"]==0

def test_clock_outside_bound_is_visible_and_does_not_unlock_queue(lab):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        now=int(time.time())
        q.receive(NUMBER,"Quanto custa?","huge-future",now+3600)
        assert q.claim() is None
        assert "Sincronize" in q.db.execute("SELECT reason FROM local_sales").fetchone()[0]
        ignored=q.db.execute("SELECT kind,state FROM local_messages WHERE provider_id='huge-future'").fetchone()
        assert tuple(ignored)==("ignored","ignored_clock")
        q.put(NUMBER,"reply","Blocked: no valid input")
        assert q.claim() is None
        q.receive(NUMBER,"Quanto custa?","valid",now)
        assert "R$ 99" in sent(q)["body"]
        assert q.db.execute("SELECT reason FROM local_sales").fetchone()[0]==""

def test_challenge_with_clock_skew_remains_bound_to_number(lab):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True,from_phone=True)
        challenge=q.test_watch()["challenge"]
        q.receive(NUMBER,"wrong","wrong-skew",int(time.time())+180)
        assert q.claim() is None
        q.receive(NUMBER,challenge,"skew-challenge",int(time.time())+180)
        assert sent(q)["kind"]=="test"

def test_voice_with_clock_skew(lab,monkeypatch):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        wa_agent.write_value(q.db,"voice",True)
    monkeypatch.setattr(local_voice.Settings,"load",classmethod(lambda cls:Settings(gemini_api_key="fake")))
    monkeypatch.setattr(local_voice,"transcribe",lambda settings,media:"Quanto custa?")
    local_voice.ingest(q.tasks,OWNER,NUMBER,"skew-voice",int(time.time())+180,{"mime":"audio/ogg","data":"AAAA"})
    with q.tasks.transaction():
        assert "R$ 99" in sent(q)["body"]

def test_voice_not_suppressed_by_old_skewed_history(lab,monkeypatch):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        # A prior version recorded the raw future time without replying.
        q.db.execute("INSERT INTO local_messages(number,kind,body,state,created,provider_id) VALUES(?,'in','Boa noite','received',?,'old-skew')",(NUMBER,int(time.time())+300))
        wa_agent.write_value(q.db,"voice",True)
    monkeypatch.setattr(local_voice.Settings,"load",classmethod(lambda cls:Settings(gemini_api_key="fake")))
    monkeypatch.setattr(local_voice,"transcribe",lambda settings,media:"Quanto custa?")
    monkeypatch.setattr(local_voice,"speak",lambda settings,text:{"mime":"audio/wav","data":"AAAA"})
    local_voice.ingest(q.tasks,OWNER,NUMBER,"new-voice",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    with q.tasks.transaction():
        job=q.claim()
    assert job and "R$ 99" in job["body"]
    assert local_voice.prepare(q,job) is None


def test_voice_default_on_and_explicit_opt_out_persist(lab,monkeypatch):
    from fastapi.testclient import TestClient
    from leadflow_agent.api import create_app
    from leadflow_agent.autopilot import local_wa
    q=lab
    b=local_wa.Bridge()
    b.view=dict(state="ready",owner=OWNER,qr="")
    monkeypatch.setattr(local_wa,"bridge",b)
    client=TestClient(create_app())
    path="/api/v1/whatsapp/local/"
    assert wa_agent.read_value(q.db,"voice",None) is None
    assert client.get(path+"status").json()["voice"] is True
    assert client.post(path+"voice",json={"enabled":False}).json()["enabled"] is False
    with closing(TaskStore(Settings.load().db_path)) as reopened:
        assert not local_voice.enabled(reopened.conn)
    assert client.get(path+"status").json()["voice"] is False
    assert client.post(path+"voice",json={"enabled":True}).json()["enabled"] is True
    assert client.get(path+"status").json()["voice"] is True


def test_teddy_store_natural_brief_and_voice_handoff_even_if_audio_delivery_uncertain(lab,monkeypatch):
    from leadflow_agent.autopilot import sales_brief, attention
    from leadflow_agent.autopilot.site_preview import inspect_html
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Boa noite",1)
        greeting=sent(q)
        assert "Boa noite" in greeting["body"] and "corte" not in greeting["body"]
        inbound(q,"Quero ver a prévia, eu tenho uma loja de ursinhos de pelúcia",2)
        response=sent(q)
        assert response["kind"]=="preview" and "corte" not in response["body"]
        inbound(q,"Quero destacar o cuidado e atenção a cada detalhe",3)
        job=q.claim()
        assert job["kind"]=="preview"
        html=local_sales.preview(q,job)
        assert "Um abraço em forma de presente" in html
        assert "Loja de ursinhos de pelúcia" in html
        assert "<h2>Produtos</h2>" in html and "<h2>Nosso diferencial</h2>" in html
        assert "cuidado e atenção a cada detalhe" in html.casefold()
        assert sales_brief.read(q.db,NUMBER)["items"]==["ursinhos de pelúcia"]
        assert "data:image/jpeg;base64," in html
        safe,checks=inspect_html(html)
        assert "data:image/jpeg;base64," in safe and checks["h1_count"]==1
        assert checks["images_without_alt"]==0 and not checks["limited_assets"]
        q.finish(job,"teddy-preview")
    monkeypatch.setattr(local_voice.Settings,"load",classmethod(lambda cls:Settings(gemini_api_key="fake")))
    monkeypatch.setattr(local_voice,"transcribe",lambda *_:"Então, eu quero fechar o negócio. Eu quero comprar o serviço por R$ 99. Como é que eu faço?")
    local_voice.ingest(q.tasks,OWNER,NUMBER,"voice-deal",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    with q.tasks.transaction():
        assert q.db.execute("SELECT phase FROM local_sales").fetchone()[0]=="closed"
        assert any(a["kind"]=="purchase" and a["test"] for a in attention.pending(q.db))
        job=q.claim()
        assert job and "TESTE CONCLUÍDO" in job["body"]
        q.finish(job,None)  # no receipt, no repeat, purchase alert survives
        alerts=attention.pending(q.db)
        assert {a["kind"] for a in alerts}=={"purchase","delivery"}
        assert q.db.execute("SELECT phase FROM local_sales").fetchone()[0]=="closed"
        assert q.claim() is None
        assert q.db.execute("SELECT count(*) FROM commercial_orders").fetchone()[0]==0
        q.test(NUMBER,commercial=True,ack_uncertain=True)
        assert q.db.execute("SELECT count(*) FROM local_messages WHERE state='reconciled'").fetchone()[0]==1
        assert q.claim()["kind"]=="test"


@pytest.mark.parametrize("text",["Não quero fechar","Quero fechar por R$ 99?","Se eu quiser fechar, como faço?","Quero comprar um ursinho","Talvez eu queira fechar"])
def test_purchase_intent_not_false_positive(text):
    from leadflow_agent.autopilot.sales_brief import purchase_intent
    assert not purchase_intent(text)


def test_invalid_audio_persists_human_attention(lab,monkeypatch):
    from leadflow_agent.autopilot import attention
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
    monkeypatch.setattr(local_voice.Settings,"load",classmethod(lambda cls:Settings(gemini_api_key="fake")))
    monkeypatch.setattr(local_voice,"transcribe",lambda *_: (_ for _ in ()).throw(ValueError("inaudível")))
    local_voice.ingest(q.tasks,OWNER,NUMBER,"unreadable",int(time.time()),{"mime":"audio/ogg","data":"AAAA"})
    with q.tasks.transaction():
        alerts=attention.pending(q.db)
        assert len(alerts)==1 and alerts[0]["kind"]=="human"
        assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="human"
        q.db.execute("UPDATE local_attention SET acknowledged=unixepoch()")
        assert not attention.pending(q.db)


def test_all_design_profiles_have_offline_images_and_distinct_headlines():
    from leadflow_agent.autopilot.managed_sites import site_form
    from leadflow_agent.autopilot.site_delivery import page
    from leadflow_agent.autopilot.site_preview import inspect_html
    profiles=[("loja de ursinhos de pelúcia","Pelúcias","toys"),("Barbearia","Corte","barber"),("Confeitaria","Bolos","bakery"),
              ("Oficina mecânica","Revisão","auto"),("Estética","Limpeza de pele","beauty"),("Consultoria","Consultoria","professional")]
    headlines=set()
    for name,items,kind in profiles:
        form=site_form(name,"demo",NUMBER,items)
        assert form.category==kind
        headlines.add(form.headline)
        html=page(name,form)
        safe,checks=inspect_html(html)
        assert "data:image/jpeg;base64," in safe and "Imagem ilustrativa" in html
        assert checks["h1_count"]==1 and checks["viewport_declared"] and checks["images_without_alt"]==0
        assert len(html.encode())<512*1024
    assert len(headlines)==6


def test_natural_rewrite_preserves_pricing_and_rejects_invented_terms():
    fallback="A criação custa R$ 99 e inclui apresentação e botão de WhatsApp. Quer ver a ideia?"
    assert wa_agent.validate_rewrite(fallback,"O site sai por R$ 99, com contato pelo WhatsApp. Posso te mostrar uma ideia?")!=fallback
    for invented in ["Fica por R$ 59. Quer ver?", "O site custa R$ 99, inclui WhatsApp e 100% de garantia. Quer?", "O site custa R$ 99 e leva 2 dias. Quer?"]:
        assert wa_agent.validate_rewrite(fallback,invented)==fallback


def test_previous_uncertain_audio_is_recovered_without_replaying(lab):
    from leadflow_agent.autopilot import attention
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quanto custa?",1)
        first=q.claim()
        q.db.execute("INSERT INTO local_voice VALUES(?,?,?,'transcribed',unixepoch())",("old-voice",OWNER,NUMBER))
        q.db.execute("INSERT INTO local_messages(number,kind,body,state,created,provider_id) VALUES(?,'in',?,'received',unixepoch(),'old-voice')",(NUMBER,"Quero fechar o negócio. Quero comprar o serviço por R$ 99."))
        q.db.execute("UPDATE local_messages SET state='cancelled' WHERE id=?",(first["id"],))
        q.put(NUMBER,"reply","Responda a frase exata")
        outgoing=q.claim()
        q.finish(outgoing,None)
        q.db.execute("DELETE FROM local_attention")
        alerts=attention.pending(q.db)
        assert {a["kind"] for a in alerts}=={"delivery","purchase"}
        q.db.execute("UPDATE local_attention SET acknowledged=unixepoch()")
        assert attention.pending(q.db)==[]
        assert q.claim() is None

def test_natural_requested_preview_produces_without_extra_message(lab):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Sim quero uma prévia, eu vendo ursinhos de pelúcia",900)
        job=q.claim()
        assert job["kind"]=="preview"
        assert "ursinhos de pelúcia" in local_sales.preview(q,job).casefold()
        q.finish(job,"natural-preview")
        inbound(q,"Meu serviço é feito todo artesanalmente, eu uso produtos de qualidade e também faço produtos personalizados",901)
        job=q.claim()
        assert job["kind"]=="preview"
        html=local_sales.preview(q,job)
        assert "artesanalmente" in html and "ursinhos de pelúcia" in html.casefold()

def test_lab_one_proactive_reminder_outside_hours_and_no_more(lab,monkeypatch):
    q=lab
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:False)
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        local_sales.schedule(q,commercial_time=False)
        assert q.claim() is None
        inbound(q,"Quanto custa?",910)
        sent(q)
        q.db.execute("UPDATE local_messages SET processed=unixepoch()-100 WHERE kind='reply'")
        local_sales.schedule(q,commercial_time=False)
        local_sales.schedule(q,commercial_time=False)
        assert sent(q)["kind"]=="follow"
        q.db.execute("UPDATE local_messages SET processed=unixepoch()-1000 WHERE kind='follow'")
        local_sales.schedule(q,commercial_time=False)
        assert q.claim() is None
        inbound(q,"PARE",911)
        local_sales.schedule(q,commercial_time=False)
        assert q.claim() is None


def quality_mocks(monkeypatch):
    from leadflow_agent.autopilot import preview_quality as qa
    monkeypatch.setenv("GEMINI_API_KEY","fake")
    monkeypatch.setattr(wa_agent,"preferences",lambda db:{"ai":False,"instructions":"","limit":20})
    sample=base64.b64encode((qa.ROOT/"assets/toys.jpg").read_bytes()).decode()
    def render():
        return {"desktop":sample,"mobile":sample,"metrics":[dict(width=w,height=1000,overflow=False,h1=1,
          broken_images=0,broken_anchors=0,cta=True,contrast=True) for w in (1080,390)]}
    def generate(settings,role,schema,parts):
        if role=="design":
            facts=__import__("json").loads(parts[0]["text"])["briefing"]
            return dict(headline=facts["products_services"].splitlines()[0].capitalize(),intro="Conheça o que oferecemos e consulte disponibilidade.",layout="editorial",palette="segment",type="serif",photo=True,items=facts["products_services"].splitlines(),differential=facts["differential"])
        return dict(verdict="approve",aesthetic=9,critique="Composição profissional e fiel.",issues=[],**{k:94 for k in qa.DIMENSIONS})
    monkeypatch.setattr(qa,"generate",generate)
    return render

def test_netlify_immediate_verified_link_and_image(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_hosting, managed_sites
    from zipfile import ZipFile
    q=lab
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    api_calls=[]
    def api(token,path,body,mime):
        api_calls.append(path)
        if path.endswith("/deploys"):
            with ZipFile(io.BytesIO(body)) as z:
                html=z.read("index.html").decode()
                assert NUMBER not in html and "https://wa.me/" not in html
                assert "noindex" in html and "ursinhos" in html.casefold()
        return "fake-id"
    monkeypatch.setattr(managed_sites,"api",api)
    monkeypatch.setattr(managed_sites,"verify",lambda url,body:True)
    b=local_wa.Bridge()
    b.paused=False
    payloads=[]
    render=quality_mocks(monkeypatch)
    def transport(path,data):
        if path=="render-preview": return render()
        if path=="send":
            payloads.append(data)
            return {"id":"netlify-out-"+str(len(payloads))}
        return {}
    monkeypatch.setattr(b,"call",transport)
    with q.tasks.transaction():
        preview_hosting.configure(q.db,True,10)
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Sim quero uma prévia, eu vendo ursinhos de pelúcia",920)
    b.tick(OWNER)
    assert len(payloads)==1 and len(api_calls)==2
    assert "https://lf-preview-" in payloads[0]["text"]
    assert payloads[0]["approved_image"].startswith("/9j/")
    assert "preview" not in payloads[0]
    row=q.db.execute("SELECT * FROM local_preview_deploys").fetchone()
    assert row["state"]=="ready" and row["url"] in payloads[0]["text"]
    b.tick(OWNER)
    assert len(api_calls)==2 and len(payloads)==1

def test_netlify_slow_https_waits_then_sends_both(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_hosting, managed_sites
    q=lab
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    api_calls=[]
    monkeypatch.setattr(managed_sites,"api",lambda *a:api_calls.append(a[1]) or "fake-id")
    ready=False
    monkeypatch.setattr(managed_sites,"verify",lambda *a:ready)
    b=local_wa.Bridge()
    b.paused=False
    sent_payloads=[]
    render=quality_mocks(monkeypatch)
    monkeypatch.setattr(b,"call",lambda path,data: (sent_payloads.append(data) or {"id":"slow-out-"+str(len(sent_payloads))}) if path=="send" else render() if path=="render-preview" else {})
    with q.tasks.transaction():
        preview_hosting.configure(q.db,True,10)
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quero ver a prévia. Eu vendo ursinhos de pelúcia.",930)
    b.tick(OWNER)
    assert not sent_payloads
    assert q.db.execute("SELECT state FROM local_preview_deploys").fetchone()[0]=="checking"
    ready=True
    with q.tasks.transaction():
        q.db.execute("UPDATE local_preview_deploys SET checked=unixepoch()-30")
        q.db.execute("UPDATE local_preview_quality SET retry_at=0")
    b.tick(OWNER)
    b.tick(OWNER)
    assert len(api_calls)==2 and len(sent_payloads)==1
    assert "https://lf-preview-" in sent_payloads[0]["text"] and sent_payloads[0]["approved_image"]
    assert q.db.execute("SELECT count(*) FROM local_messages WHERE kind='preview_link'").fetchone()[0]==0

def test_preview_no_token_or_disabled_preserves_image(lab,monkeypatch):
    from leadflow_agent.autopilot import preview_hosting, managed_sites
    q=lab
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    monkeypatch.setattr(managed_sites,"api",lambda *a:pytest.fail("Unexpected external call"))
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quero ver a prévia, eu vendo ursinhos de pelúcia",940)
        job=q.claim()
    html=local_sales.preview(q,job,hosted=True)
    assert preview_hosting.publish(q,job,html) is None
    assert q.db.execute("SELECT count(*) FROM local_preview_deploys").fetchone()[0]==0

def test_rewrite_cannot_claim_unqueued_production():
    assert wa_agent.validate_rewrite("Que produto você vende?","Já estou finalizando a prévia, qual produto você vende?")=="Que produto você vende?"

def test_preview_keeps_working_despite_unrelated_customer_message(lab):
    q=lab
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quero ver a prévia, vendo ursinhos de pelúcia",950)
        inbound(q,"Obrigado",951)
        assert q.db.execute("SELECT count(*) FROM local_messages WHERE kind='preview' AND state='queued'").fetchone()[0]==1
        assert q.claim()["kind"]=="preview"

def test_netlify_optout_before_delayed_link(lab,monkeypatch):
    from leadflow_agent.autopilot import preview_hosting, managed_sites, local_wa
    q=lab
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    monkeypatch.setattr(managed_sites,"api",lambda *x:"mock-id")
    ready=False
    monkeypatch.setattr(managed_sites,"verify",lambda *x:ready)
    b=local_wa.Bridge()
    b.paused=False
    render=quality_mocks(monkeypatch)
    monkeypatch.setattr(b,"call",lambda path,data: pytest.fail("must not send") if path=="send" else render() if path=="render-preview" else {})
    with q.tasks.transaction():
        preview_hosting.configure(q.db,True,10)
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quero uma prévia, vendo ursinhos de pelúcia",960)
    b.tick(OWNER)
    with q.tasks.transaction():
        inbound(q,"PARE",961)
        q.db.execute("UPDATE local_preview_deploys SET checked=unixepoch()-30")
        q.db.execute("UPDATE local_preview_quality SET retry_at=0")
    ready=True
    b.tick(OWNER)
    assert q.db.execute("SELECT count(*) FROM local_messages WHERE kind='preview_link'").fetchone()[0]==0
    assert q.db.execute("SELECT state FROM local_chats").fetchone()[0]=="blocked"

def test_25_to_28_preserves_existing_lab_and_brief(lab):
    q=lab
    path=q.tasks.leads.path
    with q.tasks.transaction():
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quero ver uma prévia, eu vendo ursinhos de pelúcia",970)
        q.db.execute("DROP TABLE local_preview_deploys")
        q.db.execute("DROP TABLE local_preview_preferences")
        q.db.execute("PRAGMA user_version=25")
    with closing(TaskStore(str(path))) as migrated:
        assert migrated.conn.execute("PRAGMA user_version").fetchone()[0]==28
        assert migrated.conn.execute("SELECT count(*) FROM local_briefs").fetchone()[0]==1
        assert migrated.conn.execute("SELECT kind FROM local_messages WHERE state='queued'").fetchone()[0]=="preview"
        assert migrated.conn.execute("SELECT enabled FROM local_preview_preferences").fetchone()[0]==0
        assert not migrated.conn.execute("PRAGMA foreign_key_check").fetchall()

def test_netlify_failed_post_blocks_photo_and_never_retries(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_hosting, managed_sites
    q=lab
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    calls=[]
    def fail(*args):
        calls.append(args[1])
        raise OSError("fake network timeout")
    monkeypatch.setattr(managed_sites,"api",fail)
    b=local_wa.Bridge()
    b.paused=False
    outputs=[]
    render=quality_mocks(monkeypatch)
    monkeypatch.setattr(b,"call",lambda route,data: (outputs.append(data) or {"id":"fallback-image-"+str(len(outputs))}) if route=="send" else render() if route=="render-preview" else {})
    with q.tasks.transaction():
        preview_hosting.configure(q.db,True,1)
        q.test(NUMBER,commercial=True)
        sent(q)
        inbound(q,"Quero ver a prévia. Vendo ursinhos de pelúcia.",980)
    b.tick(OWNER)
    assert len(calls)==1 and not outputs
    assert q.db.execute("SELECT state FROM local_preview_deploys").fetchone()[0]=="error"
    b.tick(OWNER)
    assert len(calls)==1
    with q.tasks.transaction():
        inbound(q,"Produtos: Ursinhos personalizados, chaveiros",981)
    b.tick(OWNER)
    assert len(calls)==1 and not outputs


def test_quality_rejects_then_approves_exact_image_and_link(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_quality as qa, preview_hosting, managed_sites
    render=quality_mocks(monkeypatch)
    original=qa.generate
    designs=[];reviews=[]
    def generate(settings,role,schema,parts):
        value=original(settings,role,schema,parts)
        if role=="design":
            designs.append(parts)
        else:
            reviews.append(parts)
            assert sum("inlineData" in p for p in parts)==4
            if len(reviews)==1:
                value.update(verdict="approve",relevance=84,critique="Imagem incompatível")
        return value
    monkeypatch.setattr(qa,"generate",generate)
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    posts=[]; outputs=[]
    monkeypatch.setattr(managed_sites,"api",lambda *a:posts.append(a[1]) or "id")
    monkeypatch.setattr(managed_sites,"verify",lambda *a:True)
    bridge=local_wa.Bridge(); bridge.paused=False
    def transport(path,data):
        if path=="render-preview":
            assert "abacate" in data["html"].casefold()
            assert NUMBER not in data["html"]
            return render()
        if path=="send":
            outputs.append(data)
            with closing(TaskStore(str(lab.tasks.leads.path))) as t,t.transaction():
                q=LocalQueue(t,OWNER); j=q.claim(data["job"])
                assert qa.permit(q,j,qa.sha(qa.jpeg(data["approved_image"])),data["text"])
                assert not qa.permit(q,j,"0"*64,data["text"])
                assert not qa.permit(q,j,qa.sha(qa.jpeg(data["approved_image"])),"link errado")
            return {"id":"approved-out"}
        return {}
    monkeypatch.setattr(bridge,"call",transport)
    with lab.tasks.transaction():
        preview_hosting.configure(lab.db,True)
        lab.test(NUMBER,commercial=True); sent(lab)
        inbound(lab,"Quero uma prévia. Eu vendo abacates selecionados, frescos e entrego na cidade com taxa grátis",1001)
    bridge.tick(OWNER)
    assert not posts and not outputs
    with lab.tasks.transaction():
        lab.db.execute("UPDATE local_preview_quality SET retry_at=0")
    bridge.tick(OWNER)
    assert len(posts)==2 and len(outputs)==1
    assert "https://lf-preview-" in outputs[0]["text"] and outputs[0]["approved_image"]
    assert "Imagem incompatível" in designs[1][0]["text"]
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert qa.approved(row) and row["attempt"]==2
    assert len(lab.db.execute("SELECT * FROM local_preview_reviews").fetchall())==2
    assert qa.references("produce",1)[0][0].startswith("produce")

def test_quality_exhaustion_blocks_and_alerts(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_quality as qa, managed_sites
    render=quality_mocks(monkeypatch)
    original=qa.generate
    def reject(settings,role,schema,parts):
        result=original(settings,role,schema,parts)
        if role=="quality": result.update(verdict="reject",issues=["Composição genérica"],critique="Refazer composição")
        return result
    monkeypatch.setattr(qa,"generate",reject)
    monkeypatch.setattr(managed_sites,"api",lambda *a:pytest.fail("Nenhuma publicação"))
    b=local_wa.Bridge();b.paused=False
    monkeypatch.setattr(b,"call",lambda route,data:render() if route=="render-preview" else pytest.fail("Nenhum envio") if route=="send" else {})
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True);sent(lab);inbound(lab,"Quero uma prévia, vendo ursinhos de pelúcia",1002)
    for _ in range(qa.MAX_ATTEMPTS):
        b.tick(OWNER)
        with lab.tasks.transaction(): lab.db.execute("UPDATE local_preview_quality SET retry_at=0")
    b.tick(OWNER)
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert row["state"]=="rejected" and row["attempt"]==6 and not row["image"]
    assert lab.db.execute("SELECT 1 FROM local_attention WHERE kind='quality'").fetchone()
    assert not lab.db.execute("SELECT 1 FROM local_preview_deploys").fetchone()
    b.view={"state":"ready","owner":OWNER,"qr":""}
    monkeypatch.setattr(local_wa,"bridge",b)
    assert local_wa.quality_retry(local_wa.QualityRetry(job=row["job"]))=={"ok":True}
    assert lab.db.execute("SELECT count(*) FROM local_preview_reviews WHERE job=?",(row["job"],)).fetchone()[0]==6
    assert lab.db.execute("SELECT state FROM local_messages WHERE id=?",(row["job"],)).fetchone()[0]=="cancelled"
    assert lab.db.execute("SELECT id FROM local_messages WHERE kind='preview' AND state='queued'").fetchone()[0]!=row["job"]

def test_quality_missing_netlify_waits_with_no_partial_message(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_quality as qa, preview_hosting, managed_sites
    render=quality_mocks(monkeypatch); b=local_wa.Bridge(); b.paused=False
    monkeypatch.setattr(managed_sites,"token_value",lambda:"")
    monkeypatch.setattr(b,"call",lambda path,data:render() if path=="render-preview" else pytest.fail("no send") if path=="send" else {})
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True);sent(lab);inbound(lab,"Quero uma prévia, vendo ursinhos de pelúcia",1003)
    b.tick(OWNER)
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert qa.approved(row)
    assert "Netlify" in row["note"]
    assert lab.db.execute("SELECT state FROM local_messages WHERE id=?",(row["job"],)).fetchone()[0]=="queued"
    assert not lab.db.execute("SELECT 1 FROM local_preview_deploys").fetchone()

def test_quality_bad_metrics_and_invalid_json_do_not_approve(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_quality as qa
    render=quality_mocks(monkeypatch)
    original=qa.generate
    calls=[]
    def generate(settings,role,schema,parts):
        calls.append(role)
        return original(settings,role,schema,parts) if role=="design" else {"verdict":"approve"}
    monkeypatch.setattr(qa,"generate",generate)
    bad=render();bad["metrics"][1]["overflow"]=True
    b=local_wa.Bridge();b.paused=False
    monkeypatch.setattr(b,"call",lambda route,data:bad if route=="render-preview" else pytest.fail("no send") if route=="send" else {})
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True);sent(lab);inbound(lab,"Quero uma prévia, vendo ursinhos de pelúcia",1004)
    b.tick(OWNER)
    assert calls==["design"]
    with lab.tasks.transaction(): lab.db.execute("UPDATE local_preview_quality SET retry_at=0")
    bad["metrics"][1]["overflow"]=False
    b.tick(OWNER)
    assert calls==["design","design","quality"]
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert row["state"]=="pending" and not qa.approved(row)

def test_avocado_brief_and_no_unrequested_owner_name(lab):
    from leadflow_agent.autopilot import sales_brief
    brief=sales_brief.update({},"Eu vendo abacates selecionados, frescos e entrego na cidade com taxa grátis")
    assert brief["items"]==["abacates selecionados"]
    assert "entrego" in brief["differential"] and sales_brief.category(brief)=="produce"
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True);sent(lab)
        inbound(lab,"Como faço o pagamento?",1005)
        assert "Gabriel" not in sent(lab)["body"]
        inbound(lab,"Quem é o dono da empresa?",1006)
        assert "Gabriel" in sent(lab)["body"]
    assert wa_agent.validate_rewrite("A equipe responde sua dúvida.","Gabriel responde sua dúvida.")=="A equipe responde sua dúvida."

def test_26_to_28_preserves_hosting_preference_and_pending_job(lab):
    from leadflow_agent.autopilot import preview_hosting
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True)
        sent(lab)
        inbound(lab,"Quero a prévia, vendo abacates",1026)
        preview_hosting.configure(lab.db,True)
        lab.db.execute("DROP TABLE local_preview_reviews")
        lab.db.execute("DROP TABLE local_preview_quality")
        lab.db.execute("PRAGMA user_version=26")
    with closing(TaskStore(str(lab.tasks.leads.path))) as t:
        assert t.conn.execute("PRAGMA user_version").fetchone()[0]==28
        assert preview_hosting.preferences(t.conn)["enabled"]
        assert t.conn.execute("SELECT count(*) FROM local_messages WHERE kind='preview' AND state='queued'").fetchone()[0]==1
        assert t.conn.execute("SELECT count(*) FROM local_preview_reviews").fetchone()[0]==0
        assert not t.conn.execute("PRAGMA foreign_key_check").fetchall()


def test_quality_explicit_esthetic_veto_and_shared_budget(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_quality as qa, managed_sites
    from unittest.mock import Mock
    render=quality_mocks(monkeypatch)
    original=qa.generate
    def generate(settings,role,schema,parts):
        result=original(settings,role,schema,parts)
        if role=="quality": result["aesthetic"]=7
        return result
    monkeypatch.setattr(qa,"generate",generate)
    remote=Mock()
    monkeypatch.setattr(managed_sites,"api",remote)
    b=local_wa.Bridge(); b.paused=False
    transport=Mock(side_effect=lambda path,data: render() if path=="render-preview" else {})
    monkeypatch.setattr(b,"call",transport)
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True); sent(lab)
        inbound(lab,"Quero uma prévia. Vendo ursinhos de pelúcia.",1200)
    b.tick(OWNER)
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert row["state"]=="pending" and row["attempt"]==1
    assert wa_agent.usage(lab.tasks)["calls"]==2
    assert not any(call.args[0]=="send" for call in transport.call_args_list)
    remote.assert_not_called()
    with lab.tasks.transaction():
        lab.db.execute("UPDATE local_preview_quality SET retry_at=0")
        quota=wa_agent.usage(lab.tasks); quota["calls"]=19; wa_agent.write_value(lab.db,"usage",quota)
    b.tick(OWNER)
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert row["state"]=="blocked" and row["attempt"]==1
    assert wa_agent.usage(lab.tasks)["calls"]==19
    assert lab.db.execute("SELECT 1 FROM local_attention WHERE kind='quality'").fetchone()


def test_slow_preview_does_not_block_second_chat(lab,monkeypatch):
    from leadflow_agent.autopilot import local_wa, preview_quality as qa
    from threading import Event, current_thread
    from unittest.mock import Mock
    started,release=Event(),Event()
    b=local_wa.Bridge(); b.paused=False
    b.worker=current_thread() # exercise actual asynchronous runtime branch
    monkeypatch.setattr("leadflow_agent.autopilot.local_queue.hours",lambda _:True)
    monkeypatch.setattr(local_wa,"hours",lambda _:True)
    monkeypatch.setattr(wa_agent,"preferences",lambda db:{"ai":False,"limit":20,"instructions":""})
    def slow(q,job,render,**kwargs):
        started.set()
        assert release.wait(5)
        qa.defer(q,job,"pending","Teste de produção lenta",delay=30)
        return None
    monkeypatch.setattr(qa,"prepare",slow)
    transport=Mock(side_effect=lambda route,data: {"id":"second-chat-response"} if route=="send" else {})
    monkeypatch.setattr(b,"call",transport)
    other="5511981234567"
    with lab.tasks.transaction():
        lab.test(NUMBER,commercial=True); sent(lab)
        inbound(lab,"Quero uma prévia. Vendo ursinhos de pelúcia.",1300)
        lab.receive(other,"Quanto custa criar um site?", "second-chat",int(time.time()))
    try:
        b.tick(OWNER)
        assert started.wait(3)
        b.tick(OWNER)
        assert any(c.args[0]=="send" and c.args[1]["number"]==other for c in transport.call_args_list)
        assert lab.db.execute("SELECT state FROM local_messages WHERE provider_id='second-chat-response'").fetchone()[0]=="sent"
    finally:
        release.set()
        if b.production_worker: b.production_worker.join(5)
    assert not b.production_worker.is_alive()


@pytest.mark.parametrize("role", ["design", "quality"])
def test_quality_http400_contract_and_retry(lab, monkeypatch, role):
    """Exercise the real JSON HTTP boundary instead of replacing generate()."""
    import json
    from leadflow_agent.autopilot import local_wa, preview_quality as qa, preview_hosting, managed_sites
    from leadflow_agent.http import HTTPError
    real_generate=qa.generate
    render=quality_mocks(monkeypatch)
    fake_generate=qa.generate
    monkeypatch.setattr(qa,"generate",real_generate)
    calls=[]; sent_payloads=[]; posts=[]
    fail=True

    def assert_schema(node):
        assert isinstance(node,dict)
        assert node["type"] in {"STRING","INTEGER","BOOLEAN","ARRAY","OBJECT"}
        if "properties" in node:
            assert node["type"]=="OBJECT"
            assert set(node["required"])==set(node["properties"])
            for child in node["properties"].values():
                assert_schema(child)
        if "items" in node:
            assert node["type"]=="ARRAY"
            assert_schema(node["items"])

    def post(self,url,*,payload,headers):
        cfg=payload["generationConfig"]
        assert cfg["responseMimeType"]=="application/json"
        schema=cfg["responseSchema"]
        assert_schema(schema)
        current="design" if "headline" in schema["properties"] else "quality"
        assert set(schema["properties"])==set((qa.Design if current=="design" else qa.Review).model_fields)
        if current=="design":
            assert schema["properties"]["type"]=={"type":"STRING","enum":["serif","sans"]}
            assert schema["properties"]["items"]["minItems"]=="1"
        parts=payload["contents"][0]["parts"]
        assert sum("inlineData" in p for p in parts)==(2 if current=="design" else 4)
        calls.append(current)
        if fail and current==role:
            raise HTTPError("private provider details",status_code=400,detail={"secret":"never persist"})
        output=fake_generate(Settings(),current,schema,parts)
        return {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":json.dumps(output)}]}}]}

    monkeypatch.setattr(qa.JsonHttpClient,"post_json",post)
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    monkeypatch.setattr(managed_sites,"api",lambda *a:posts.append(a[1]) or "fake-id")
    monkeypatch.setattr(managed_sites,"verify",lambda *a:True)
    b=local_wa.Bridge(); b.paused=False
    def transport(path,data):
        if path=="render-preview": return render()
        if path=="send":
            sent_payloads.append(data)
            return {"id":"verified-out"}
        return {}
    monkeypatch.setattr(b,"call",transport)
    with lab.tasks.transaction():
        preview_hosting.configure(lab.db,True)
        lab.test(NUMBER,commercial=True); sent(lab)
        inbound(lab,"Quero uma prévia, vendo ursinhos de pelúcia",1901)
    b.tick(OWNER)
    expected=["design"] if role=="design" else ["design","quality"]
    assert calls==expected
    row=lab.db.execute("SELECT * FROM local_preview_quality").fetchone()
    assert row["state"]=="rejected" and row["attempt"]==1
    assert "HTTP 400" in row["note"] and "private" not in row["note"]
    assert not posts and not sent_payloads
    assert lab.db.execute("SELECT 1 FROM local_attention WHERE kind='quality'").fetchone()
    with lab.tasks.transaction():
        lab.db.execute("UPDATE local_preview_quality SET retry_at=0")
    b.tick(OWNER)
    assert calls==expected  # no automatic retry even when retry_at elapsed
    fail=False
    b.view={"state":"ready","owner":OWNER,"qr":""}
    monkeypatch.setattr(local_wa,"bridge",b)
    assert local_wa.quality_retry(local_wa.QualityRetry(job=row["job"]))=={"ok":True}
    b.tick(OWNER)
    assert calls==expected+["design","quality"]
    assert len(posts)==2 and len(sent_payloads)==1
    assert sent_payloads[0]["approved_image"] and "https://lf-preview-" in sent_payloads[0]["text"]


def test_quality_artisan_revisions_change_actually_rendered_layout_and_keep_full_critique(lab,monkeypatch):
    """Regression for C4: same producer plan, repeated valid critical review."""
    import json
    import re
    from leadflow_agent.autopilot import local_wa, preview_quality as qa, managed_sites, preview_hosting
    render=quality_mocks(monkeypatch)
    original=qa.generate
    feedback="A composição é cópia estrutural. "+"A hierarquia precisa representar o negócio. "*15+"RETIRE A FOTO DE ESCRITÓRIO E MUDE A COMPOSIÇÃO."
    assert len(feedback)>500 and len(feedback)<1600
    plans=[]; audits=[]; htmls=[]; deliveries=[]; posts=[]
    approved=False
    def generate(settings,role,schema,parts):
        context=json.loads(parts[0]["text"])
        value=original(settings,role,schema,parts)
        if role=="design":
            plans.append(context)
            assert context["renderer"]["photo_available"] is False
            assert "artesanato" in context["briefing"]["business"].casefold()
            # Producer disregards all feedback; runtime must enforce progression.
            value.update(layout="editorial",palette="segment",type="serif",photo=True)
        else:
            audits.append(context["applied_design"])
            if not approved:
                value.update(verdict="reject",aesthetic=6,composition=65,relevance=60,
                    critique=feedback,issues=["Foto de escritório inadequada","Composição copiada"])
        return value
    monkeypatch.setattr(qa,"generate",generate)
    monkeypatch.setattr(managed_sites,"token_value",lambda:"fake")
    monkeypatch.setattr(managed_sites,"api",lambda *a:posts.append(a[1]) or "id")
    monkeypatch.setattr(managed_sites,"verify",lambda *a:True)
    bridge=local_wa.Bridge(); bridge.paused=False
    def transport(path,data):
        if path=="render-preview":
            htmls.append(data["html"])
            assert "<img " not in data["html"]
            assert 'no-photo' in data["html"]
            return render()
        if path=="send":
            deliveries.append(data)
            return {"id":"approved-out"}
        return {}
    monkeypatch.setattr(bridge,"call",transport)
    with lab.tasks.transaction():
        preview_hosting.configure(lab.db,True)
        lab.test(NUMBER,commercial=True);sent(lab)
        inbound(lab,"Quero uma prévia. Eu vendo artesanato.",2200)
    for _ in range(2):
        bridge.tick(OWNER)
        with lab.tasks.transaction():
            lab.db.execute("UPDATE local_preview_quality SET retry_at=0")
    assert len(htmls)==2 and not deliveries and not posts
    assert plans[1]["previous_critique"]==feedback
    assert plans[1]["previous_reviews"][0]["review"]["issues"]==["Foto de escritório inadequada","Composição copiada"]
    assert plans[1]["previous_reviews"][0]["design"]==audits[0]
    assert audits[0]["layout"]!=audits[1]["layout"] and all(not v["photo"] for v in audits)
    assert htmls[0]!=htmls[1]
    assert all('data:image/jpeg;base64,' not in h for h in htmls)
    assert all(a["layout"] in re.search(r'<body class="([^"]+)"',h)[1].split() for a,h in zip(audits,htmls))
    old=lab.db.execute("SELECT job FROM local_preview_quality").fetchone()[0]
    bridge.view={"state":"ready","owner":OWNER,"qr":""}
    monkeypatch.setattr(local_wa,"bridge",bridge)
    assert local_wa.quality_retry(local_wa.QualityRetry(job=old))=={"ok":True}
    approved=True
    bridge.tick(OWNER)
    assert len(plans[2]["previous_reviews"])==2
    assert plans[2]["previous_reviews"][0]["review"]["critique"]==feedback
    assert len({qa.visual_key(a) for a in audits})==3
    assert len({qa.sha(h.encode()) for h in htmls})==3
    assert len(posts)==2 and len(deliveries)==1
    assert deliveries[0]["approved_image"] and "https://lf-preview-" in deliveries[0]["text"]


def test_quality_photo_veto_and_layout_differ_when_photo_exists():
    from leadflow_agent.autopilot import preview_quality as qa
    design=qa.Design(headline="Cortes com identidade",intro="Escolha seus serviços disponíveis.",layout="split",palette="segment",type="sans",photo=True,items=["Cortes"],differential="")
    past={"verdict":"rejected","design":design.model_dump(),"review":{
        "aesthetic":6,"composition":64,"relevance":60,"issues":["Foto inadequada"],"critique":"Mude a composição e retire a foto."}}
    revised=qa.revise_design(design,[past],True)
    assert not revised.photo and revised.layout!="split"
    again=qa.revise_design(design,[{**past,"design":revised.model_dump()},past],True)
    assert again.layout!=revised.layout and not again.photo
    assert qa.visual_key(again.model_dump()) not in {qa.visual_key(v) for v in (design.model_dump(),revised.model_dump())}


def test_quality_artisan_photo_cannot_fall_back_to_office_even_if_model_asks():
    from leadflow_agent.autopilot import site_delivery, managed_sites, preview_hosting
    name="Ateliê Aurora"; form=managed_sites.site_form(name,"test",NUMBER,"Peças de artesanato")
    assert form.category=="professional" and site_delivery.studio_photo(name,form) is None
    for layout in ("split","editorial","banner"):
        html=site_delivery.page(name,form,demo=True,design={"layout":layout,"palette":"warm","type":"serif","photo":True})
        assert f'class="professional {layout} studio no-photo"' in html
        assert "<img " not in html and preview_hosting.safe_demo(html,NUMBER)
