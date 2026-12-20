"""Publish only requested demonstrations. No purchase, domain, or final order mutation."""
import hashlib
import json
import re
import secrets
import time
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED

from . import managed_sites

CAP = 10

def preferences(db):
    row = db.execute("SELECT enabled,monthly_limit FROM local_preview_preferences WHERE singleton=1").fetchone()
    used = db.execute("SELECT count(*) FROM local_preview_deploys WHERE created>=unixepoch('now','start of month')").fetchone()[0]
    return dict(enabled=bool(row[0]),limit=row[1],used=used)

def configure(db, enabled, limit=CAP):
    if not 1 <= limit <= 20:  # owner can choose a bounded monthly budget
        raise ValueError("Limite entre 1 e 20 publicações por mês.")
    db.execute("UPDATE local_preview_preferences SET enabled=?,monthly_limit=? WHERE singleton=1",(int(enabled),limit))
    if not enabled:
        db.execute("UPDATE local_messages SET state='cancelled' WHERE kind='preview_link' AND state IN ('queued','sending')")

def bundle(html):
    out = BytesIO()
    with ZipFile(out,"w",ZIP_DEFLATED) as archive:
        archive.writestr("index.html",html)
        archive.writestr("_headers","/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n")
    return out.getvalue()

def safe_demo(html, number):
    # Inspect visible HTML, not the embedded illustrative JPEG's base64.
    visible = re.sub(r'data:image/jpeg;base64,[A-Za-z0-9+/=]+','',html)
    return (number not in visible and 'https://wa.me/' not in visible and
            not re.search(r"\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:\+?55\s*)?\(?\d{2}\)?[ .-]*\d{4,5}[ .-]*\d{4}\b|https?://",visible,re.I))

def publish(q, job, html, *, running=lambda: True):
    """Return a verified URL only. A POST with uncertain result is never retried."""
    db, tasks = q.db, q.tasks
    token = managed_sites.token_value()
    if not token or not preferences(db)["enabled"] or not safe_demo(html,job["number"]):
        return None
    digest=hashlib.sha256(html.encode()).hexdigest()
    from .preview_quality import approved_for_delivery
    quality=db.execute("SELECT * FROM local_preview_quality WHERE job=?",(job["id"],)).fetchone()
    if not approved_for_delivery(q,quality) or quality["digest"]!=digest:
        return None
    ident=job["id"]
    number=job["number"]
    with tasks.transaction():
        if not running() or not q.claim(ident,production=True):  # authorization, queue and time-window rechecked
            return None
        old=db.execute("SELECT * FROM local_preview_deploys WHERE job=?",(ident,)).fetchone()
        if old:
            if old["digest"]!=digest:
                return None
            if old["state"]=="ready":
                # A ready record belongs to this exact approved artifact.
                return old["url"]
            if old["state"]=="checking":
                if old["created"] < time.time()-900 or not old["content"]:
                    db.execute("UPDATE local_preview_deploys SET state='error',note='HTTPS não confirmado em 15 minutos.',content=NULL WHERE job=?",(ident,))
                    return None
                if old["checked"]>time.time()-15:
                    return None
                db.execute("UPDATE local_preview_deploys SET checked=unixepoch() WHERE job=?",(ident,))
                poll=dict(old)
            else:
                poll=None
            if old["state"] not in {"ready","error","checking"}:
                db.execute("UPDATE local_preview_deploys SET state='error',note='Publicação interrompida; confira Netlify antes de repetir.' WHERE job=?",(ident,))
            if old["state"]!="checking":
                return None
        else:
            poll=None
        pref=preferences(db)
        if poll:
            slug=poll["slug"]; data=poll["content"]
        else:
            if pref["used"]>=pref["limit"]:
                return None
            slug="lf-preview-"+secrets.token_hex(10)
            data=bundle(html)
            db.execute("INSERT INTO local_preview_deploys(job,number,slug,state,digest,content) VALUES(?,?,?,'creating',?,?)",(ident,number,slug,digest,data))
    url="https://"+slug+".netlify.app/"
    if not re.fullmatch(r"https://lf-preview-[0-9a-f]{20}\.netlify\.app/",url):
        return None
    if poll:
        try:
            ok=running() and managed_sites.verify(url,data)
        except Exception:
            ok=False
        if ok:
            with tasks.transaction():
                db.execute("UPDATE local_preview_deploys SET state='ready',url=?,note='',content=NULL WHERE job=? AND state='checking'",(url,ident))
            return url
        return None
    try:
        site=managed_sites.api(token,"sites",json.dumps({"name":slug,"force_ssl":True}).encode(),"application/json")
        with tasks.transaction():
            db.execute("UPDATE local_preview_deploys SET site=?,state='deploying' WHERE job=?",(site,ident))
            if not running() or not q.claim(ident,production=True):
                raise ValueError("interrupted")
        deploy=managed_sites.api(token,"sites/"+site+"/deploys",data,"application/zip")
        with tasks.transaction():
            db.execute("UPDATE local_preview_deploys SET deploy=?,state='checking' WHERE job=?",(deploy,ident))
        # No image or link is dispatched until HTTPS is verified.
        if running():
            try:
                if managed_sites.verify(url,data):
                    with tasks.transaction():
                        db.execute("UPDATE local_preview_deploys SET state='ready',url=?,note='',content=NULL WHERE job=?",(url,ident))
                    return url
            except Exception:
                pass
        with tasks.transaction():
            db.execute("UPDATE local_preview_deploys SET checked=unixepoch(),note='Aguardando a confirmação HTTPS; nenhuma mensagem enviada.' WHERE job=?",(ident,))
        return None
    except Exception:
        with tasks.transaction():
            db.execute("UPDATE local_preview_deploys SET state='error',note='Publicação sem confirmação. Nada enviado; confira Netlify. Nenhuma repetição de POST.',content=NULL WHERE job=?",(ident,))
        return None

def advance(q, *, running=lambda: True):
    """Retire legacy split-image/link jobs; only the atomic approved flow is eligible."""
    with q.tasks.transaction():
        q.db.execute("UPDATE local_messages SET state='cancelled' WHERE kind='preview_link' AND state='queued'")
