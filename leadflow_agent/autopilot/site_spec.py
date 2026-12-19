"""Versioned content and reusable blocks for a local landing-page draft."""
from html import escape
from io import BytesIO
import json
from zipfile import ZIP_DEFLATED, ZipFile

from .store import TaskConflict, stamp


TEMPLATE_VERSION = "landing-v1"
EDITABLE_STATES = {"waiting_human", "revision_requested"}
SECTIONS = {"about": "Sobre a empresa", "services": "Serviços", "portfolio": "Portfólio"}


class SiteSpecStore:
    def __init__(self, production):
        self.production = production
        self.tasks = production.tasks
        self.conn = self.tasks.conn

    def view(self, job_id):
        job = self.production.detail(job_id)
        if job["kind"] != "site":
            raise TaskConflict("A especificação só está disponível para a produção de site.")
        draft = self.conn.execute(
            "SELECT revision,settings_json,updated_at FROM site_specs WHERE request_id=? ORDER BY revision DESC LIMIT 1",
            (job_id,),
        ).fetchone()
        context = job["context"]
        settings = json.loads(draft["settings_json"]) if draft else {
            "headline": context["company"][:140].strip() or "Apresentação", "intro": "", "accent": "#4c46ae", "section": "about",
        }
        parent = self.production.detail(job["parent_id"]) if job["parent_id"] else None
        concept = None
        if parent and parent["state"] == "approved":
            artifact = parent["artifacts"][0]
            concept = {"request_id": parent["id"], "version": artifact["version"], "sha256": artifact["sha256"]}
        return {
            "schema_version": 1, "template_version": TEMPLATE_VERSION, "site_id": job_id,
            "locale": "pt-BR", "revision": draft["revision"] if draft else 0,
            "updated_at": draft["updated_at"] if draft else None,
            "editable": job["state"] in EDITABLE_STATES,
            "business": {"name": context["company"], "segment": context["segment"],
                         "city": context["city"], "state": context["state"], "source": "leadflow"},
            "brief": {"objective": context["objective"], "scope": context["scope"], "revision": context["brief_revision"]},
            "concept": concept,
            "settings": settings,
            "sections": ["hero", settings["section"], "footer"],
            "cta": {"label": f"Ver {SECTIONS[settings['section']].lower()}", "target": "#conteudo"},
        }

    def save(self, job_id, expected_revision, settings):
        with self.tasks.transaction():
            return self._save(job_id, expected_revision, settings)

    def _save(self, job_id, expected_revision, settings):
        current = self.view(job_id)
        job = self.production.detail(job_id)
        self.production._active_lead(job["lead_key"], job["mode"])
        if not current["editable"]:
            raise TaskConflict("A especificação fica protegida enquanto o material estiver em revisão ou aprovado.")
        if current["revision"] != expected_revision:
            if current["revision"] == expected_revision + 1 and current["settings"] == settings:
                return current
            raise TaskConflict("A especificação mudou em outra janela. Atualize antes de salvar.")
        self.conn.execute(
            "INSERT INTO site_specs(request_id,revision,settings_json,updated_at) VALUES(?,?,?,?)",
            (job_id, expected_revision + 1, json.dumps(settings, ensure_ascii=False), stamp(self.tasks.clock())),
        )
        return self.view(job_id)

    def export_draft(self, job_id):
        job = self.production.detail(job_id)
        self.production._active_lead(job["lead_key"], job["mode"])
        spec = self.view(job_id)
        result = BytesIO()
        with ZipFile(result, "w", ZIP_DEFLATED) as archive:
            archive.writestr("index.html", render_draft(spec))
            archive.writestr("SITE_SPEC.json", encode_spec(spec))
        return f"leadflow-rascunho-{job_id[:8]}.zip", result.getvalue()


def encode_spec(spec):
    return json.dumps({k: v for k, v in spec.items() if k != "editable"}, ensure_ascii=False, indent=2)


def _hero(spec):
    settings = spec["settings"]
    intro = escape(settings["intro"] or "Conteúdo a confirmar antes da publicação.")
    return (
        f'<header class="hero"><p>{escape(spec["business"]["name"])}</p>'
        f'<h1>{escape(settings["headline"])}</h1><p>{intro}</p>'
        f'<a class="cta" href="{spec["cta"]["target"]}">{escape(spec["cta"]["label"])}</a></header>'
    )


def _content(spec):
    wording = {"about": "Informações sobre a empresa a confirmar.",
               "services": "Descrição dos serviços a confirmar.", "portfolio": "Seleção de trabalhos a confirmar."}
    section = spec["settings"]["section"]
    copy = spec["settings"].get("content") or wording[section]
    blocks = "".join(f"<p>{escape(line)}</p>" for line in copy.splitlines() if line.strip())
    return f'<section id="conteudo"><h2>{SECTIONS[section]}</h2>{blocks}</section>'


def render_draft(spec):
    headline = escape(spec["settings"]["headline"])
    accent = spec["settings"]["accent"]
    return f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>{headline}</title>
<meta name="description" content="{escape(spec['settings']['intro'][:160] or spec['business']['name'])}">
<style>
*{{box-sizing:border-box}}
body{{margin:0;background:#f7f7fb;color:#161622;font:16px/1.6 system-ui,sans-serif}}
main{{max-width:1080px;margin:auto;padding:clamp(1rem,4vw,3rem)}}
.hero{{border-top:8px solid {accent};background:#1c1c2b;color:#fff;padding:clamp(1.5rem,6vw,4.8rem);border-radius:1.3rem;overflow-wrap:anywhere}}
.hero h1{{font-size:clamp(2rem,7vw,5rem);line-height:1.05;margin:.45em 0}}
.hero p{{max-width:60ch}}
.cta{{display:inline-block;background:#fff;color:#1c1c2b;padding:.75rem 1.2rem;border-radius:.5rem;font-weight:650}}
section p{{overflow-wrap:anywhere;border-left:3px solid {accent};padding-left:1rem}}
section{{background:#fff;border-radius:1rem;padding:clamp(1rem,4vw,2.8rem);margin-top:1.2rem}}
footer{{padding:1rem 0;color:#39394d}}
</style></head><body><main>{_hero(spec)}{_content(spec)}
<footer>{escape(spec["business"]["name"])} · Prévia de produção</footer></main></body></html>"""
