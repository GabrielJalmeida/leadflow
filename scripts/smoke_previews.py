"""Offline browser evidence, including three distinct artisan revision layouts."""
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright
from leadflow_agent.autopilot.managed_sites import site_form
from leadflow_agent.autopilot.site_delivery import page
from leadflow_agent.autopilot.preview_quality import valid_metrics
from leadflow_agent.autopilot.preview_hosting import safe_demo

CASES = [
    ("bakery", "Ateliê Doce Aurora", "Bolos artesanais\nBrigadeiros\nDoces para festas",
     "Confeitaria artesanal", "Produção sob encomenda",
     dict(layout="banner",palette="warm",type="serif",photo=True,
          headline="Momentos especiais merecem sabores especiais",
          intro="Bolos artesanais, brigadeiros e doces para celebrar. Consulte as opções da confeitaria.")),
    ("barber", "Barbearia Horizonte", "Corte masculino\nBarba\nAcabamento",
     "Barbearia", "Atenção ao acabamento",
     dict(layout="editorial",palette="segment",type="serif",photo=True,
          headline="Seu estilo começa com um bom corte",
          intro="Corte masculino, barba e acabamento. Conheça as opções e converse com a equipe.")),
    ("auto", "Oficina Rota Clara", "Revisão preventiva\nTroca de óleo\nFreios",
     "Oficina mecânica", "Atendimento mediante consulta",
     dict(layout="split",palette="segment",type="sans",photo=True,
          headline="Cuidado com seu veículo em cada revisão",
          intro="Manutenção preventiva, troca de óleo e freios. Consulte a equipe sobre os serviços."))
]
# Same briefing, but explicitly distinct structures without incompatible stock art.
for layout in ("split","editorial","banner"):
    CASES.append(("professional","Ateliê Aurora","Peças de artesanato\nTrabalhos sob encomenda",
        "Artesanato","Produção artesanal",
        dict(layout=layout,palette="warm",type="serif",photo=False,
             headline="Artesanato feito com atenção aos detalhes",
             intro="Conheça as peças de artesanato e consulte as opções para encomenda.")))
# Same deterministic technical checks used in connector. Check the exact
# rendered page, not a separately generated illustration.
METRICS = """() => {
 const root=document.documentElement;
 const parse=c=>{const n=(c.match(/[\\d.]+/g)||[]).map(Number);return n.length>=3?[n[0],n[1],n[2],n.length>=4?n[3]:1]:[0,0,0,0]};
 const lum=c=>{const rgb=c.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};
 const background=e=>{if(!e)return [255,255,255,1];const own=parse(getComputedStyle(e).backgroundColor);if(own[3]>=1)return own;const p=background(e.parentElement);return own.slice(0,3).map((n,i)=>n*own[3]+p[i]*(1-own[3])).concat(1)};
 const ratio=e=>{const a=lum(parse(getComputedStyle(e).color)),b=lum(background(e));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
 const cta=document.querySelector('.cta'), h=document.querySelector('h1');
 return {width:innerWidth,height:root.scrollHeight,overflow:root.scrollWidth>innerWidth+1,
 h1:document.querySelectorAll('h1').length,broken_images:[...document.images].filter(i=>!i.complete||!i.naturalWidth||!i.alt).length,
 broken_anchors:[...document.querySelectorAll('a[href^="#"]')].filter(a=>!document.getElementById(a.getAttribute('href').slice(1))).length,
 cta:!!cta&&cta.getBoundingClientRect().height>=24&&cta.getBoundingClientRect().width>0,
 contrast:!!h&&!!cta&&[...document.querySelectorAll('h1,h2,h3,p,a,figcaption,header strong,footer strong')].filter(e=>e.textContent.trim()).every(e=>ratio(e)>=4.5)};
}"""
out=Path(os.getenv("PREVIEW_SHOTS","/tmp/leadflow-preview-evidence"))
out.mkdir(parents=True,exist_ok=True)
results={}
number="5511000000000" # fictitious, never present in demonstration output
with sync_playwright() as pl:
    browser=pl.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=["--no-sandbox"])
    context=browser.new_context(java_script_enabled=False,offline=True)
    context.route("**/*",lambda route:route.continue_() if route.request.url.startswith("data:image/jpeg;base64,") else route.abort())
    for category,name,items,segment,diff,design in CASES:
        form=site_form(name,"fixture-"+category,number,items,brief={"business":segment,"differential":diff})
        assert form.category==category,(form.category,category)
        form=form.model_copy(update={"headline":design["headline"],"intro":design["intro"]})
        html=page(name,form,demo=True,design=design)
        assert safe_demo(html,number) and "noindex" in html
        case_id=category+"-"+design["layout"] if category=="professional" else category
        (out/(case_id+".html")).write_text(html,encoding="utf8")
        p=context.new_page()
        checks=[]
        for width in (1080,390):
            p.set_viewport_size({"width":width,"height":780})
            p.set_content(html,wait_until="load")
            assert p.locator("img").count()==(1 if design["photo"] else 0)
            if category=="professional" and width==1080:
                assert p.locator("body").evaluate("(e)=>e.classList.contains('no-photo')")
                if design["layout"]=="split":
                    assert p.locator(".hero-copy").evaluate("(e)=>getComputedStyle(e).display")=="grid"
                elif design["layout"]=="editorial":
                    assert p.locator("#servicos").evaluate("(e)=>getComputedStyle(e).display")=="grid"
                else:
                    assert p.locator(".hero section").evaluate("(e)=>getComputedStyle(e).textAlign")=="center"
            assert name in p.locator("header").inner_text()
            checks.append(p.evaluate(METRICS))
            p.screenshot(path=str(out/f"{case_id}-{width}.jpg"),type="jpeg",quality=86,full_page=True)
        assert valid_metrics(checks),(category,checks)
        results[case_id]=checks
        p.close()
    browser.close()
(out/"metrics.json").write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf8")
print(json.dumps(results,ensure_ascii=False))
print("6 demonstrações fictícias; 12 capturas e verificações técnicas. Sem parecer estético humano ou Gemini.")
