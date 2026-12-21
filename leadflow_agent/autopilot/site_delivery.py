"""Generate a public-only HTML artifact. Never include the sales brief in the ZIP."""
from html import escape
from pathlib import Path
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from typing import Literal
from pydantic import Field
from .projects import Form, memory
from .production import ProductionStore
from .production_files import validate_artifact
from .operations import OperationsStore
from .store import TaskConflict


class Page(Form):
    revision: int = Field(gt=0)
    job_revision: int = Field(ge=0)
    headline: str = Field(min_length=3,max_length=140)
    intro: str = Field(min_length=5,max_length=450)
    services: str = Field(min_length=3,max_length=1800)
    phone: str = Field(pattern=r'^[1-9][0-9]{9,14}$')
    palette: Literal["ink","forest","clay"]
    confirmed: Literal[True]
    category: Literal["toys","barber","bakery","auto","beauty","produce","professional"] = "professional"
    differential: str = Field(default="",max_length=180)


THEMES = {
    "produce": ("#203b24","#f9f5e8","#dce5a8","Georgia,serif","Produtos frescos selecionados","Produtos"),
    "toys": ("#633540","#fff7ef","#eec5b5","Georgia,serif","Um abraço em forma de presente","Produtos"),
    "barber": ("#24201d","#f5eee5","#d7a969","Georgia,serif","Seu estilo, seu momento","Serviços"),
    "bakery": ("#573622","#fff7e8","#edb57e","Georgia,serif","Sabores para momentos especiais","Produtos"),
    "auto": ("#1b2733","#f2f5f7","#f2b24d","system-ui,sans-serif","Cuidado com o seu veículo","Serviços"),
    "beauty": ("#513f3b","#fbf3ee","#eabfb0","Georgia,serif","Um momento de cuidado com você","Serviços"),
    "professional": ("#18354a","#f1f5f7","#aad5df","system-ui,sans-serif","Conheça nosso trabalho","O que oferecemos"),
}

def studio_photo(name, form):
    """The finite stock library is not a picture search engine.
    An unknown sector must never silently inherit the office photo.
    Match the produce photo against confirmed product facts, not AI copy.
    """
    if form.category=="professional":
        return None
    if form.category=="produce" and "abacat" not in (name+" "+form.services).casefold():
        return None
    path=Path(__file__).with_name("assets")/(form.category+".jpg")
    return path if path.is_file() else None


def page(name, form, *, demo=False, design=None):
    primary,paper,accent,font,_,section=THEMES[form.category]
    if form.category=="professional":
        primary,paper,accent={
            "ink":("#132542","#f2f5fa","#b5d3ff"),
            "forest":("#10372f","#f6f5eb","#c1e4a4"),
            "clay":("#52281e","#fff8ee","#ffcb99"),
        }[form.palette]
    design=design or {}
    layout=design.get("layout","split")
    if layout not in {"split","editorial","banner"}: layout="split"
    if design.get("palette")=="dark":
        primary,paper,accent="#f4eddf","#202a27","#e8bd75"
    elif design.get("palette")=="warm":
        primary,paper,accent="#513425","#fff8ee","#efcd9a"
    elif design.get("palette")=="fresh":
        primary,paper,accent="#203b24","#f8f8ee","#d6e6af"
    if design.get("type")=="serif": font="Georgia,serif"
    elif design.get("type")=="sans": font="system-ui,sans-serif"
    label=escape(name)
    title=escape(form.headline)
    intro=escape(form.intro)
    link="#contato" if demo else "https://wa.me/"+form.phone
    robots='<meta name="robots" content="noindex,nofollow">' if demo else ''
    demo_note='<p>Prévia demonstrativa · contato ilustrativo, sem pedidos ou pagamentos.</p>' if demo else '' 
    items=[entry.strip() for entry in form.services.splitlines() if entry.strip()]
    blocks="".join(f'<li><h3>{escape(item[:1].upper()+item[1:])}</h3><a href="{link}">Consultar pelo WhatsApp <span aria-hidden="true">→</span></a></li>' for item in items)
    detail_cta="" if design else f'<a class="cta" href="{link}">Conversar agora →</a>'
    detail=f'<section class="detail"><div><h2>Nosso diferencial</h2><p>{escape(form.differential[:1].upper()+form.differential[1:])}</p></div>{detail_cta}</section>' if form.differential else ""
    photo=studio_photo(name,form) if design else Path(__file__).with_name("assets")/(form.category+".jpg")
    visual=""
    if photo is not None and photo.is_file() and (form.category!="produce" or "abacat" in (name+" "+form.services).casefold()) and (not design or design.get("photo") is True):
        visual=f'<figure><img src="data:image/jpeg;base64,{b64encode(photo.read_bytes()).decode("ascii")}" alt="Imagem ilustrativa do segmento" width="508" height="508"><figcaption>Imagem ilustrativa</figcaption></figure>'
    # The chosen composition must remain distinct even without a photograph.
    # One confirmed product gets a compact editorial block rather than a giant empty card.
    if design and len(items)==1:
        blocks=f'<li class="single-item"><h3>{escape(items[0][:1].upper()+items[0][1:])}</h3><a href="{link}">Consultar disponibilidade →</a></li>'
    studio=(" studio" + (" no-photo" if not visual else "")) if design else ""
    closing=(f'<section class="closing"><h2>Vamos conversar?</h2><p>Consulte opções e disponibilidade diretamente com a equipe.</p><a class="cta" href="{link}">Falar pelo WhatsApp →</a></section>' if design else "")

    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">{robots}
<meta name="description" content="{escape(form.intro[:160])}"><title>{title} · {label}</title>
<style>
*{{box-sizing:border-box}}html{{scroll-behavior:smooth}}body{{margin:0;font:17px/1.6 system-ui,sans-serif;background:{paper};color:{primary};overflow-wrap:anywhere}}
header,section,footer{{max-width:1200px;margin:auto;padding:clamp(24px,5vw,64px)}}
header,footer{{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}}
header{{padding-block:20px;border-bottom:1px solid {primary}22}}header strong{{font-size:20px;letter-spacing:-.03em}}nav{{display:flex;align-items:center;gap:22px}}a{{color:inherit;text-underline-offset:5px}}
.hero section{{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,5vw,72px);align-items:center;padding-block:clamp(32px,6vw,80px)}}
.hero-copy{{min-width:0}}h1,h2{{font:600 clamp(38px,5.7vw,82px)/1.06 {font};letter-spacing:-.045em;margin:0}}
h2{{font-size:clamp(28px,3.8vw,47px)}}h3{{font:600 24px/1.2 {font};margin:0 0 28px}}
p{{max-width:49ch;margin:24px 0;white-space:pre-line}}
.cta{{display:inline-block;background:{primary};color:{paper};text-decoration:none;font-weight:650;padding:15px 22px;border-radius:8px}}
.cta:hover{{text-decoration:underline}}a:focus-visible{{outline:3px solid {primary};outline-offset:5px}}
figure{{position:relative;margin:0;min-width:0;background:{accent};border-radius:16px;overflow:hidden}}
figure img{{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:cover}}figcaption{{position:absolute;bottom:12px;right:12px;background:#fff;color:#322a25;font-size:12px;padding:4px 9px;border-radius:4px}}
#servicos{{padding-top:36px;border-top:1px solid {primary}22}}
ul{{list-style:none;padding:0;margin:24px 0 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:16px}}
li{{border:1px solid {primary}33;background:#ffffff70;min-height:135px;padding:24px;border-radius:12px;display:flex;flex-direction:column;justify-content:space-between}}
li a{{font-weight:600;font-size:15px}}.detail{{background:{accent};display:flex;align-items:center;justify-content:space-between;gap:24px;border-radius:12px;margin:0 auto 40px}}.detail p{{margin:12px 0 0;font-size:19px}}
footer{{border-top:1px solid {primary}33;padding-block:24px}}
/* Layout variations, not just palette substitutions. */
.studio header strong{{font-weight:700;max-width:64%;line-height:1.15}}.studio .hero section{{padding-block:clamp(40px,7vw,100px)}}.studio .hero h1{{max-width:13ch;text-wrap:balance}}.studio .hero p{{font-size:clamp(17px,2vw,20px);line-height:1.55}}.studio .cta{{border-radius:4px;padding:14px 24px}}
.studio #servicos{{padding-block:clamp(38px,5vw,70px)}}.studio #servicos ul{{gap:24px}}.studio .single-item{{min-height:0;display:flex;flex-direction:row;align-items:center;gap:18px;padding:22px 0;border:0;border-bottom:1px solid {primary}55;background:none;border-radius:0}}.studio .single-item h3{{margin:0;max-width:65%}}.studio .detail{{border-radius:0;padding-block:40px;margin-bottom:0}}.studio .closing{{display:flex;flex-wrap:wrap;align-items:center;gap:18px;justify-content:space-between;padding-block:48px}}.studio .closing p{{margin:0;max-width:38ch}}.studio figure img{{aspect-ratio:4/5;object-fit:cover}}.studio.banner figure img{{aspect-ratio:2.2}}.studio .hero figure{{box-shadow:0 18px 50px #00000018}}.studio footer{{font-size:14px}}.studio.produce .hero h1{{font-size:clamp(42px,6.9vw,92px)}}.studio.produce .hero{{background:{paper}}}.studio.produce .hero figure{{border-radius:4px 120px 4px 4px}}.studio.produce #servicos{{background:{accent};max-width:none;padding-inline:max(5vw,calc((100vw - 1072px)/2))}}.studio.produce .detail{{background:{paper}}}

.produce h1{{font-weight:500}}.produce .hero{{background:{accent}}}.produce figure{{border-radius:4px 80px 4px 4px}}.produce li{{border:0;border-top:2px solid {primary};border-radius:0;background:transparent}}
.banner .hero section{{grid-template-columns:1fr;gap:30px}}.banner .hero-copy{{max-width:760px}}.banner figure img{{aspect-ratio:2.4;max-height:480px}}.banner figure{{border-radius:4px}}
.editorial .hero section{{grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr)}}.editorial .hero-copy:only-child{{grid-column:1/-1;max-width:820px}}.editorial li{{border:0;border-top:1px solid {primary};border-radius:0;background:transparent}}.editorial .hero{{border-bottom:1px solid {primary}33}}

.toys figure{{border-radius:48% 48% 20px 20px}}.toys h1{{font-weight:500}}.toys .cta{{border-radius:50px}}.toys li{{border-radius:24px}}
.barber .hero,.auto .hero{{background:{primary};color:{paper}}}.barber .hero .cta,.auto .hero .cta{{background:{accent};color:{primary}}}
.barber figure,.auto figure{{border-radius:4px}}.auto h1{{font-weight:800;letter-spacing:-.045em}}.auto li{{border-radius:4px;border-top:4px solid {accent}}}
.bakery figure{{border-radius:160px 12px 12px 12px}}.bakery h1{{font-weight:500}}.bakery .detail{{border-radius:4px}}
.beauty figure{{border-radius:12px 160px 12px 12px}}.beauty h1{{font-weight:500}}.beauty .cta{{border-radius:50px}}
/* A text-only candidate is composed deliberately, never an empty image slot.
   The three layouts use different hero and catalogue structures. */
.studio.no-photo.split .hero section{{display:block}}
.studio.no-photo.split .hero-copy{{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,.65fr);gap:20px 48px;align-items:end}}
.studio.no-photo.split .hero h1{{grid-row:span 2;max-width:15ch}}
.studio.no-photo.split .hero p{{margin:0}}
.studio.no-photo.split .hero .cta{{justify-self:start}}
.studio.no-photo.split #servicos ul{{grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))}}
.studio.no-photo.split #servicos li{{border:0;border-top:2px solid {primary};border-radius:0;background:transparent}}
.studio.no-photo.editorial .hero section{{display:block}}
.studio.no-photo.editorial .hero-copy{{max-width:820px;border-left:5px solid {accent};padding-left:clamp(16px,4vw,48px)}}
.studio.no-photo.editorial .hero h1{{max-width:15ch}}
.studio.editorial #servicos{{display:grid;grid-template-columns:minmax(0,.6fr) minmax(0,1.4fr);gap:clamp(20px,5vw,60px)}}
.studio.editorial #servicos ul{{display:block;margin:0}}
.studio.editorial #servicos li{{min-height:0;padding:22px 0;display:block}}
.studio.editorial #servicos h3{{margin:0 0 12px;max-width:none}}
.studio.no-photo.banner .hero{{background:{primary};color:{paper}}}
.studio.no-photo.banner .hero section{{display:block;text-align:center;padding-block:clamp(56px,10vw,120px)}}
.studio.no-photo.banner .hero-copy{{max-width:880px;margin:auto}}
.studio.no-photo.banner .hero h1{{max-width:17ch;margin:auto}}
.studio.no-photo.banner .hero p{{margin:28px auto}}
.studio.no-photo.banner .hero .cta{{background:{paper};color:{primary}}}
.studio.banner #servicos ul{{display:block}}
.studio.banner #servicos li{{display:flex;flex-direction:row;align-items:center;gap:20px;min-height:0;padding:26px 0;border:0;border-bottom:1px solid {primary}55;border-radius:0;background:transparent}}
.studio.banner #servicos h3{{margin:0}}
@media(max-width:680px){{.hero section,.editorial .hero section,.banner .hero section{{grid-template-columns:1fr;gap:24px}}h1{{font-size:clamp(36px,10vw,58px)}}figure img{{aspect-ratio:4/3}}.detail{{margin:0 16px 28px;display:block}}.detail .cta{{margin-top:20px}}nav{{gap:12px}}.studio.no-photo.split .hero-copy,.studio.editorial #servicos{{display:block}}.studio.no-photo.split .hero p{{margin:24px 0}}.studio.banner #servicos li{{flex-direction:column;align-items:flex-start;gap:12px}}.studio .single-item{{flex-direction:column;align-items:flex-start}}.studio .single-item h3{{max-width:100%}}.studio figure img{{aspect-ratio:4/3}}.studio .closing{{display:block}}.studio .closing p{{margin:14px 0}}}}
</style></head><body class="{form.category} {layout}{studio}"><header><strong>{label}</strong><nav><a href="#servicos">{section}</a><a href="{link}">Contato</a></nav></header>
<main><div class="hero"><section><div class="hero-copy"><h1>{title}</h1><p>{intro}</p><a class="cta" href="{link}">Falar pelo WhatsApp →</a></div>{visual}</section></div>
<section id="servicos"><h2>{section}</h2><ul>{blocks}</ul></section>{detail}{closing}</main>
<footer id="contato"><strong>{label}</strong>{demo_note}<a href="{link}">Entrar em contato</a></footer></body></html>"""


def build(tasks,key,form):
    with tasks.transaction():
        brief = memory(tasks.conn,key)
        ops = OperationsStore(tasks)
        order = ops.require_active(key,fulfillment=True)
        if not brief["approved"] or form.revision!=brief["revision"]:
            raise TaskConflict("Confira a versão aprovada do briefing.")
        if order['payment_state']=='none' and order['contact_state']!='interested':
            raise TaskConflict("Registre o interesse real do cliente antes de produzir.")
        prod = ProductionStore(tasks)
        existing = prod._by_kind(key,"site","real")
        if existing and existing['state']=='approved' and existing['revision']==form.job_revision:
            if tasks.conn.execute("SELECT 1 FROM commercial_deployments WHERE lead_key=?",(key,)).fetchone():
                raise TaskConflict("Abra uma manutenção antes de criar outra versão.")
            from .store import stamp
            prod._transition(existing['id'],'revision_requested',stamp(tasks.clock()))
            existing = None
        if existing and (existing['revision']!=form.job_revision or existing['state'] not in ('waiting_human','revision_requested')):
            raise TaskConflict("Confira a produção atual. Solicite alterações antes de gerar outra versão.")
        job = prod._create(key,"site",False,"real",True)
        result = BytesIO()
        with ZipFile(result,'w',ZIP_DEFLATED) as archive:
            archive.writestr('index.html',page(ops._lead(key)['name'],form))
        raw = result.getvalue()
        validate_artifact('site',raw)
        version = prod._upload(job['id'],job['revision'],'local',raw,sha256(raw).hexdigest())
        tasks.conn.execute("INSERT INTO project_pages VALUES(?,?,?)",
                           (job['id'],version['artifacts'][0]['version'],form.model_dump_json()))
        return {'job':job['id'],'version':version['artifacts'][0]['version']}


def package(tasks,key,version):
    prod = ProductionStore(tasks)
    order = OperationsStore(tasks).require_active(key,fulfillment=True)
    job = prod._by_kind(key,'site','real')
    if not job or order['payment_state']!='paid':
        raise TaskConflict("Confirme o pagamento antes de emitir a entrega.")
    row = tasks.conn.execute("""SELECT a.sha256,a.content FROM production_artifacts a
        JOIN project_pages p ON p.job=a.request_id AND p.version=a.version
        WHERE a.request_id=? AND a.version=? AND a.decision='approve'""",(job['id'],version)).fetchone()
    if not row or sha256(row['content']).hexdigest()!=row['sha256']:
        raise TaskConflict("Esta versão não está aprovada ou a integridade do pacote mudou.")
    return f"site-{job['id'][:8]}-v{version}.zip",row['content']
