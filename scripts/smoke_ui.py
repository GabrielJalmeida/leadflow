"""Run after npm run build. Uses an isolated database and no external services."""
import os
from contextlib import closing
import tempfile
import threading
import time
from pathlib import Path
import uvicorn
from fastapi.staticfiles import StaticFiles
from playwright.sync_api import sync_playwright
from leadflow_agent.api import create_app
from leadflow_agent.config import Settings
from leadflow_agent.models import Lead, QueryPlan, ResearchReport, SearchGoal
from leadflow_agent.storage import LeadStore

check3d = os.getenv('LEADFLOW_CHECK_3D') == '1'
with tempfile.TemporaryDirectory() as d:
    for k in list(os.environ):
        if k.startswith('LEADFLOW_') or k.endswith('_API_KEY'):
            del os.environ[k]
    os.environ.update(LEADFLOW_STATE_DIR=d, LEADFLOW_DB=d+'/demo.db')
    Settings.desktop_database=None
    store=LeadStore(d+'/demo.db')
    leads=[Lead(name,city='Santos',phone='1399000000'+str(i)) for i,name in enumerate(['Ateliê teste','Café teste','Estúdio teste'])]
    store.save_report(ResearchReport(goal=SearchGoal("Café","Santos"),plan=QueryPlan([]),leads=leads,
        queries_executed=[],local_results_seen=3,duplicates_removed=0,started_at="a",finished_at="b"))
    for lead in leads[:2]:
        store.enqueue_contact(lead.stored_key)
    store.update_lifecycle(leads[2].stored_key,'won')
    store.close()
    app=create_app()
    app.state.web_drafts=True
    app.mount('/',StaticFiles(directory='frontend/dist',html=True))
    server=uvicorn.Server(uvicorn.Config(app,host='127.0.0.1',port=18765,log_level='error'))
    thread=threading.Thread(target=server.run,daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:break
        time.sleep(.05)
    assert server.started
    with sync_playwright() as pl:
        b=pl.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'] + (['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] if check3d else []))
        p=b.new_page(viewport={'width':1366,'height':850})
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        p.on('response',lambda r:errors.append(str(r.status)+' '+r.url) if r.status>=400 else None)
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:18765/') else r.abort())
        p.set_default_timeout(20000)
        if not check3d:
            p.add_init_script('''const ctx = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type,...args){
                    return type==='webgl2'?null:ctx.call(this,type,...args)
                }''')
        p.goto('http://127.0.0.1:18765/')
        p.locator('.office-world').wait_for()
        def shot(name):
            p.wait_for_timeout(250)
            if os.getenv('SHOTS'):
                p.screenshot(path=os.environ['SHOTS']+'/'+name+'.png')
        if check3d:
            p.locator('.lf3-label').nth(4).wait_for()
            assert p.locator('.lf3-label').count()==5
            shot('escritorio-3d')
            p.locator('.lf3-label').first.click()
            p.locator('dialog[open]').wait_for()
            p.keyboard.press('Escape')
            for label in ['Girar à esquerda','Aproximar','Ampliar','Sala 2D']:
                p.get_by_role('button',name=label,exact=True).click()
        p.locator('.lf-map').wait_for()
        if not check3d:
            assert p.get_by_role('button',name='Sala 3D').is_disabled()
        shot('home11')
        if not check3d:
            with closing(LeadStore(d+'/demo.db')) as fixture:
                conn=fixture.conn
                with conn:
                    conn.execute("""INSERT INTO commercial_orders(lead_key,revision,channel,website_review,contact_state,payment_state,created_at,updated_at)
                        VALUES(?,1,'whatsapp','none_verified','interested','none','a','a')""",(leads[2].stored_key,))
                    conn.execute("INSERT INTO local_chats VALUES('5513900000001','5513900000000',?,'human',3,unixepoch())",(leads[2].stored_key,))
                    conn.execute("INSERT INTO local_sales VALUES('5513900000001','Bolos, doces','closed',unixepoch(),'teste','Teste de fechamento')")
            alert=p.locator('.closing-alert')
            alert.wait_for()
            assert 'Estúdio teste' in alert.inner_text()
            shot('fechamento')
            p.locator('.nav-item').nth(1).click()
            p.reload()
            alert.wait_for()
            p.set_viewport_size({'width':390,'height':850})
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            alert.locator('button').click()
            assert p.locator('dialog[open] a').get_attribute('href')=='https://wa.me/5513900000001'
            p.keyboard.press('Escape')
            assert alert.is_visible()
            alert.locator('button').click()
            p.get_by_role('button',name='Já assumi',exact=True).click()
            alert.wait_for(state='detached')
            p.set_viewport_size({'width':1366,'height':850})
            p.locator('.nav-item').first.click()

        for i in range(7):
            p.locator('.nav-item').nth(i).click()
            p.wait_for_timeout(160)
            print(p.url,errors)
            for j in range(p.locator('.section-tabs button').count()):
                p.locator('.section-tabs button').nth(j).click()
                p.wait_for_timeout(110)
                if i==2 and j==1:
                    text=p.locator('.operator-card__lead strong')
                    name=text.inner_text()
                    p.locator('#queue-text').focus()
                    p.keyboard.press('Enter')
                    assert name==text.inner_text()
                    p.locator('#queue-text').blur()
                    p.keyboard.press('ArrowRight')
                    assert name!=text.inner_text()
                    shot('queue11')
                    p.reload()
                    p.locator('#queue-text').wait_for()
                    assert p.locator('.operator-card__head strong').inner_text().endswith('/ 2')
                    p.go_back()
                    p.go_forward()
                    p.locator('#queue-text').wait_for()
                    # Replace the popup with a local object. No navigation to a provider.
                    p.evaluate('''window.open=()=>({location:{replace:url=>window.testUrl=url},close(){}})''')
                    p.on('dialog',lambda d:d.accept())
                    p.locator('#queue-text').fill('Olá, teste 11')
                    p.get_by_role('button',name='Abrir conversa · Enter').click()
                    p.wait_for_function('window.testUrl?.startsWith("https://web.whatsapp.com/send?phone=")')
                    assert p.evaluate("new URL(window.testUrl).searchParams.get('text')")=='Olá, teste 11'
                    p.get_by_role('button',name='Já enviei',exact=True).click()
                    p.wait_for_function('document.querySelector(".operator-card__head strong")?.innerText.endsWith("/ 1")')
                    p.locator('.agency-pause').click()
                    p.locator('.agency-pause[aria-pressed=true]').wait_for()
                    p.locator('.agency-pause').click()
                    p.locator('.agency-pause[aria-pressed=false]').wait_for()
                if i==3 and j==0:
                    p.locator('.kanban article').first.wait_for()
                    shot('pipeline11')
        p.locator('.nav-item').first.click()
        p.get_by_text('Conectar WhatsApp',exact=True).first.click()
        p.get_by_text('Uso o WhatsApp Business no celular',exact=False).first.click()
        p.get_by_text('Usar número de teste ou já vinculado',exact=True).click()
        shot('wa11')
        p.get_by_role('button',name='WhatsApp local · QR').click()
        p.get_by_text('Conectar ou restaurar sessão').wait_for()
        p.get_by_role('button',name='Pausar automação',exact=True).click()
        p.get_by_text('Fila pausada',exact=True).wait_for()
        shot('local12')
        for w in [390,1024,1440]:
            p.set_viewport_size({'width':w,'height':900})
            p.locator('.nav-item').first.click()
            shot('home'+str(w))
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),w
        b.close()
        assert not errors,errors
    server.should_exit=True
    thread.join(5)
