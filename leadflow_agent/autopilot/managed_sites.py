"""One public ZIP per explicit customer order. No domain purchase or DNS access."""

from hashlib import sha256
from io import BytesIO
import json
import os
import re
import secrets
from urllib.request import Request, build_opener
from zipfile import ZipFile, ZIP_DEFLATED

from ..local_installation import (
    installation_paths,
    _dpapi,
    _atomic_write,
    InstallationError,
)
from .operations import OperationsStore
from .production import ProductionStore
from .production_files import validate_artifact
from .site_delivery import Page, page
from .store import stamp, TaskConflict
from .wa_connection import NoRedirect


def token_value():
    env = os.getenv("LEADFLOW_NETLIFY_TOKEN", "").strip()
    if env:
        return env
    try:
        return _dpapi(
            (installation_paths().root / "netlify.dpapi").read_bytes(), decrypt=True
        ).decode()
    except (OSError, InstallationError, UnicodeError):
        return ""


def configure(value):
    if not re.fullmatch(r"[a-zA-Z0-9._-]{20,400}", value) or os.getenv(
        "LEADFLOW_NETLIFY_TOKEN"
    ):
        raise ValueError()
    req = Request(
        "https://api.netlify.com/api/v1/user",
        headers={"Authorization": "Bearer " + value},
    )
    with build_opener(NoRedirect).open(req, timeout=8) as r:
        if not json.loads(r.read(65536)).get("id"):
            raise ValueError()
    _atomic_write(
        installation_paths().root / "netlify.dpapi",
        _dpapi(value.encode(), decrypt=False),
    )


def prepare(tasks, key, number, services, mid, *, private=False, brief=None):
    db = tasks.conn
    ops = OperationsStore(tasks)
    lead = ops._lead(key)
    name = lead["name"].strip()
    prod = ProductionStore(tasks)
    if prod._by_kind(key, "site", "real") or tasks.leads.get_proposal(key):
        raise TaskConflict("Material anterior preservado")
    if not re.fullmatch(r"[\w .,'&+()/–-]{2,110}", name) or not re.fullmatch(
        r"[\w ,&+()/-]{3,240}", services
    ):
        raise TaskConflict("Dados públicos inválidos")
    services = "\n".join(
        dict.fromkeys(x.strip() for x in services.split(",") if x.strip())
    )
    if len(services) < 3:
        raise TaskConflict("Serviços ausentes")
    now = stamp(tasks.clock())
    db.execute(
        "UPDATE commercial_orders SET contact_state='interested',revision=revision+1,updated_at=? WHERE lead_key=?",
        (now, key),
    )
    job = prod._create(key, "site", False, "real", True)
    form = site_form(name, key, number, services, job["revision"], brief=brief)
    # Continue from the last delivered, independently reviewed design when available.
    # The final artifact remains private and subject to the normal production review.
    design = None
    if private:
        from .preview_quality import approved, Design
        previous = db.execute("""SELECT v.*,r.evidence FROM local_preview_quality v
            JOIN local_messages m ON m.id=v.job
            JOIN local_chats c USING(number)
            JOIN local_preview_deploys p ON p.job=v.job
            JOIN local_preview_reviews r ON r.job=v.job AND r.attempt=v.attempt
            WHERE c.lead_key=? AND m.number=? AND m.created>=c.authorized_at
              AND m.state='sent' AND p.state='ready' AND p.digest=v.digest
              AND r.verdict='approved' ORDER BY m.id DESC LIMIT 1""", (key,number)).fetchone()
        if approved(previous):
            try:
                design = Design.model_validate(json.loads(previous["evidence"])["design"]).model_dump()
                form = form.model_copy(update={"headline":design["headline"],"intro":design["intro"],
                    "services":"\n".join(design["items"]),"differential":design["differential"]})
            except (ValueError, KeyError, TypeError):
                design = None
    raw = BytesIO()
    with ZipFile(raw, "w", ZIP_DEFLATED) as z:
        z.writestr("index.html", page(name, form, design=design))
    data = raw.getvalue()
    validate_artifact("site", data)
    saved = prod._upload(
        job["id"], job["revision"], "local", data, sha256(data).hexdigest()
    )
    version = saved["artifacts"][0]["version"]
    db.execute(
        "INSERT INTO project_pages VALUES(?,?,?)",
        (job["id"], version, form.model_dump_json()),
    )
    if private:
        return job["id"]
    db.execute(
        """UPDATE production_artifacts SET decision='approve',review_note='Modelo validado com dados autorizados pelo cliente',reviewed_at=?
        WHERE request_id=? AND version=?""",
        (now, job["id"], version),
    )
    prod._transition(job["id"], "approved", now)
    db.execute(
        """INSERT INTO managed_sites(lead_key,job,version,slug,state,acceptance,created)
        VALUES(?,?,?,?,'prepared',?,unixepoch())""",
        (key, job["id"], version, "lf-" + secrets.token_hex(10), mid),
    )
    ops.record_event(
        key, "site_requested", {"provider_id": mid, "version": version}, now
    )


def api(token, path, body, mime):
    req = Request(
        "https://api.netlify.com/api/v1/" + path,
        data=body,
        headers={"Authorization": "Bearer " + token, "Content-Type": mime},
    )
    with build_opener(NoRedirect).open(req, timeout=10) as r:
        result = json.loads(r.read(512000))
    if not re.fullmatch("[A-Za-z0-9-]{1,100}", result.get("id", "")):
        raise ValueError()
    return result["id"]


def verify(url, data):
    with ZipFile(BytesIO(data)) as z:
        expected = z.read("index.html")
    with build_opener(NoRedirect).open(url, timeout=6) as r:
        return r.status == 200 and r.read(len(expected) + 1) == expected


def complete(tasks, item, url):
    key = item["lead_key"]
    db = tasks.conn
    ops = OperationsStore(tasks)
    offer = db.execute(
        """SELECT body FROM local_messages WHERE number=? AND kind='initial' AND state='sent'""",
        (item["number"],),
    ).fetchone()
    if not offer or tasks.leads.get_proposal(key):
        raise TaskConflict("Proposta alterada")
    draft = dict(
        offer_title="Criação de site",
        proposal_text=offer[0],
        price="R$ 99",
        delivery_time="",
        notes="Site verificado em " + url,
    )
    db.execute(
        "INSERT INTO lead_proposals VALUES(?,?,1)",
        (key, json.dumps(draft, ensure_ascii=False)),
    )
    now = stamp(tasks.clock())
    data = dict(
        proposal_revision=1, amount_minor=9900, provider_id=item["acceptance"], url=url
    )
    ops._accept(ops._lead(key), ops.row(key), data, now)
    ops.record_event(key, "accept", data, now)
    db.execute(
        "UPDATE commercial_orders SET revision=revision+1, updated_at=? WHERE lead_key=?",
        (now, key),
    )
    db.execute(
        "UPDATE managed_sites SET state='verified',note='' WHERE lead_key=?", (key,)
    )
    db.execute("UPDATE local_chats SET state='payment' WHERE lead_key=?", (key,))


def advance(tasks):
    token = token_value()
    if not token or tasks.agency_paused():
        return
    db = tasks.conn
    with tasks.transaction():
        item = db.execute("""SELECT s.*,a.content,a.sha256,c.number FROM managed_sites s
            JOIN production_artifacts a ON a.request_id=s.job AND a.version=s.version
            JOIN production_requests p ON p.id=s.job
            JOIN local_chats c ON c.lead_key=s.lead_key JOIN commercial_orders o ON o.lead_key=s.lead_key
            JOIN leads l ON l.lead_key=s.lead_key
            WHERE s.state IN ('prepared','created','checking') AND c.state='building'
            AND o.contact_state='interested' AND o.payment_state='none' AND a.decision='approve'
            AND p.state='approved' AND l.lifecycle_status NOT IN ('ignored','hidden','lost')
            AND (s.state!='checking' OR s.updated<=unixepoch()-10)
            ORDER BY s.updated,s.created LIMIT 1""").fetchone()
        if not item:
            return
        key = item["lead_key"]
        state = item["state"]
        if (
            not re.fullmatch("lf-[0-9a-f]{20}", item["slug"])
            or sha256(item["content"]).hexdigest() != item["sha256"]
        ):
            db.execute(
                "UPDATE managed_sites SET state='error',note='Integridade inválida' WHERE lead_key=?",
                (key,),
            )
            return
        db.execute(
            "UPDATE managed_sites SET state='working',updated=unixepoch() WHERE lead_key=?",
            (key,),
        )
    url = "https://" + item["slug"] + ".netlify.app/"
    try:
        if state == "prepared":
            ident = api(
                token,
                "sites",
                json.dumps({"name": item["slug"], "force_ssl": True}).encode(),
                "application/json",
            )
            with tasks.transaction():
                db.execute(
                    "UPDATE managed_sites SET site=?,state='created' WHERE lead_key=? AND state='working'",
                    (ident, key),
                )
        elif state == "created":
            if not re.fullmatch("[A-Za-z0-9-]{1,100}", item["site"]):
                raise ValueError()
            ident = api(
                token,
                "sites/" + item["site"] + "/deploys",
                item["content"],
                "application/zip",
            )
            with tasks.transaction():
                db.execute(
                    "UPDATE managed_sites SET deploy=?,state='checking' WHERE lead_key=? AND state='working'",
                    (ident, key),
                )
        else:
            ok = verify(url, item["content"])
            with tasks.transaction():
                if (
                    not ok
                    or not db.execute(
                        "SELECT 1 FROM local_chats WHERE lead_key=? AND state='building'",
                        (key,),
                    ).fetchone()
                ):
                    raise ValueError()
                complete(tasks, item, url)
    except Exception:
        # Only read-only verification may be retried. Never duplicate a POST.
        retry = state == "checking" and item["attempts"] < 29
        with tasks.transaction():
            db.execute(
                "UPDATE managed_sites SET state=?,attempts=attempts+1,note=? WHERE lead_key=? AND state='working'",
                (
                    "checking" if retry else "uncertain",
                    "Verificando HTTPS" if retry else "Publicação sem confirmação",
                    key,
                ),
            )


def site_form(name, key, number, services, revision=1, *, brief=None):
    from .sales_brief import category
    from .site_delivery import THEMES
    brief=brief or {}
    kind=category(brief, name+" "+services)
    headline=THEMES[kind][4] if kind!="professional" else f"Conheça {name}"
    intro=("Conheça os produtos e fale com a equipe pelo WhatsApp para consultar opções e disponibilidade."
           if kind in {"toys","bakery","produce"} else
           "Conheça o que oferecemos e fale diretamente com a equipe pelo WhatsApp para saber mais e consultar disponibilidade.")
    if kind=="produce" and "abacat" in services.casefold():
        headline="Abacates selecionados"
        intro="Conheça nossos abacates e consulte opções e disponibilidade pelo WhatsApp."
    return Page(revision=1,job_revision=revision,headline=headline, intro=intro,
        services=services,phone=number,palette=("ink","forest","clay")[sha256(key.encode()).digest()[0]%3],
        category=kind,differential=brief.get("differential",""),confirmed=True)
