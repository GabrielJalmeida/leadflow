"""Persistent handoff from LeadFlow to a human working with external tools."""
from hashlib import sha256
from io import BytesIO
import json
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile

from .conversation import STOPPED
from .operations import OperationsStore
from .production_files import NAMES, PRODUCTION_SKILL, validate_artifact
from .site_spec import SiteSpecStore, encode_spec
from .store import TaskConflict, TaskMissing, stamp

ARTIFACT_BUDGET = 64 * 1024 * 1024
PUBLIC_FIELDS = "id,lead_key,kind,mode,state,revision,parent_id,created_at,updated_at"
ARTIFACT_FIELDS = "version,sha256,size,source,created_at,decision,review_note,reviewed_at"


class ProductionStore:
    def __init__(self, tasks):
        self.tasks = tasks
        self.conn = tasks.conn

    def _conversation_state(self, lead_key):
        row = self.conn.execute(
            "SELECT state FROM simulated_conversation_entries WHERE lead_key=? ORDER BY id DESC LIMIT 1",
            (lead_key,),
        ).fetchone()
        return row["state"] if row else "open"

    def _active_lead(self, lead_key, mode):
        if mode == "real":
            OperationsStore(self.tasks).require_active(lead_key, fulfillment=True)
            return
        if self._conversation_state(lead_key) in STOPPED:
            raise TaskConflict("A conversa simulada foi encerrada. A produção está bloqueada.")

    def _job(self, job_id):
        row = self.conn.execute("SELECT * FROM production_requests WHERE id=?", (job_id,)).fetchone()
        if not row:
            raise TaskMissing("Solicitação de produção não encontrada.")
        return row

    def _by_kind(self, lead_key, kind, mode):
        return self.conn.execute(
            "SELECT * FROM production_requests WHERE lead_key=? AND kind=? AND mode=?", (lead_key, kind, mode),
        ).fetchone()

    def list_for_lead(self, lead_key, mode="simulation"):
        if not self.tasks.leads.get_lead(lead_key):
            raise TaskMissing("Lead não encontrado.")
        brief = self.tasks.leads.get_brief(lead_key)
        order = OperationsStore(self.tasks).row(lead_key) if mode == "real" else None
        state = self._conversation_state(lead_key) if mode == "simulation" else order["contact_state"] if order else "open"
        return {
            "conversation_state": state,
            "site_authorized": bool(order and order["payment_state"] != "none"),
            "has_brief": bool(brief and brief.get("objective", "").strip() and brief.get("scope", "").strip()),
            "items": [self.detail(row["id"]) for row in self.conn.execute(
                "SELECT id FROM production_requests WHERE lead_key=? AND mode=? ORDER BY created_at,id", (lead_key, mode),
            )],
        }

    def pending(self):
        return [dict(row) for row in self.conn.execute(
            f"SELECT {PUBLIC_FIELDS} FROM production_requests "
            "WHERE state!='approved' AND ("
            "(mode='simulation' AND COALESCE((SELECT c.state FROM simulated_conversation_entries c "
            "WHERE c.lead_key=production_requests.lead_key ORDER BY c.id DESC LIMIT 1), 'open') NOT IN ('declined','opted_out')) "
            "OR (mode='real' AND EXISTS(SELECT 1 FROM commercial_orders o WHERE o.lead_key=production_requests.lead_key "
            "AND (o.contact_state NOT IN ('declined','opted_out') OR o.payment_state!='none')))) "
            "ORDER BY updated_at DESC,id LIMIT 30",
        )]

    def detail(self, job_id):
        row = self._job(job_id)
        artifacts = self.conn.execute(
            f"SELECT {ARTIFACT_FIELDS} FROM production_artifacts WHERE request_id=? ORDER BY version DESC", (job_id,),
        )
        return {
            **{key: row[key] for key in PUBLIC_FIELDS.split(",")},
            "context": json.loads(row["context_json"]),
            "artifacts": [dict(item) for item in artifacts],
        }

    def create(self, lead_key, kind, confirm_simulated_sale=False, mode="simulation", sales_preview=False):
        with self.tasks.transaction():
            return self._create(lead_key, kind, confirm_simulated_sale, mode, sales_preview)

    def _create(self, lead_key, kind, confirm_simulated_sale, mode, sales_preview):
        lead = self.tasks.leads.get_lead(lead_key)
        if not lead:
            raise TaskMissing("Lead não encontrado.")
        existing = self._by_kind(lead_key, kind, mode)
        if existing:
            return self.detail(existing["id"])
        if mode == "real":
            order = OperationsStore(self.tasks).require_active(lead_key, fulfillment=True)
            authorized = order["payment_state"] != "none"
            if order["contact_state"] != "interested" and not authorized:
                raise TaskConflict("Registre o interesse real do cliente antes de criar a produção.")
        else:
            authorized = confirm_simulated_sale
            if self._conversation_state(lead_key) != "interested":
                raise TaskConflict("Registre interesse na conversa simulada antes de criar a produção.")
        brief = self.tasks.leads.get_brief(lead_key)
        preview = sales_preview and mode == "real"
        if not brief or not brief.get("objective", "").strip() or not brief.get("scope", "").strip():
            if not preview:
                raise TaskConflict("Preencha e salve o objetivo e o escopo em Briefing e prévia.")
            brief = {
                "objective": f"Apresentar os serviços de {lead['name']} em uma landing page.",
                "scope": "Prévia comercial com apresentação da empresa e dos serviços. Use somente informações confirmadas.",
                "revision": 0,
            }
        parent = self._by_kind(lead_key, "concept", mode) if kind == "site" else None
        if parent and parent["state"] != "approved":
            parent = None
        if kind == "site" and not preview and (not authorized or not parent):
            raise TaskConflict("O site exige conceito aprovado no mesmo modo e aceite registrado.")
        # Export only the operator's saved brief and a small set of business facts.
        context = {
            "company": lead["name"], "segment": lead["segment"],
            "city": lead["location"]["city"], "state": lead["location"]["state"],
            "objective": brief["objective"], "scope": brief["scope"], "brief_revision": brief["revision"],
        }
        job_id = uuid4().hex
        now = stamp(self.tasks.clock())
        self.conn.execute(
            "INSERT INTO production_requests(id,lead_key,kind,mode,state,context_json,parent_id,created_at,updated_at) "
            "VALUES(?,?,?,?,'waiting_human',?,?,?,?)",
            (job_id, lead_key, kind, mode, json.dumps(context, ensure_ascii=False), parent["id"] if parent else None, now, now),
        )
        return self.detail(job_id)

    def upload(self, job_id, revision, source, content):
        job = self._job(job_id)
        validate_artifact(job["kind"], content)
        checksum = sha256(content).hexdigest()
        with self.tasks.transaction():
            return self._upload(job_id, revision, source, content, checksum)

    def _upload(self, job_id, revision, source, content, checksum):
        job = self._job(job_id)
        self._active_lead(job["lead_key"], job["mode"])
        previous = self.conn.execute(
            "SELECT version,sha256,source FROM production_artifacts WHERE request_id=? ORDER BY version DESC LIMIT 1",
            (job_id,),
        ).fetchone()
        if (job["state"] == "in_review" and job["revision"] == revision + 1 and previous and
                previous["sha256"] == checksum and previous["source"] == source):
            return self.detail(job_id)
        if job["revision"] != revision or job["state"] not in {"waiting_human", "revision_requested"}:
            raise TaskConflict("A solicitação mudou ou não está aguardando material. Atualize a produção.")
        used = self.conn.execute("SELECT COALESCE(SUM(size),0) FROM production_artifacts").fetchone()[0]
        if used + len(content) > ARTIFACT_BUDGET:
            raise TaskConflict("O espaço reservado para materiais deste banco chegou a 64 MiB.")
        now = stamp(self.tasks.clock())
        self.conn.execute(
            "INSERT INTO production_artifacts(request_id,version,sha256,size,source,content,created_at) "
            "VALUES(?,?,?,?,?,?,?)",
            (job_id, (previous["version"] + 1) if previous else 1, checksum, len(content), source, content, now),
        )
        self._transition(job_id, "in_review", now)
        return self.detail(job_id)

    def _transition(self, job_id, state, now):
        self.conn.execute(
            "UPDATE production_requests SET state=?,revision=revision+1,updated_at=? WHERE id=?",
            (state, now, job_id),
        )

    def review(self, job_id, revision, decision, note):
        with self.tasks.transaction():
            job = self._job(job_id)
            self._active_lead(job["lead_key"], job["mode"])
            if job["revision"] != revision or job["state"] != "in_review":
                raise TaskConflict("A solicitação mudou ou não está em revisão. Atualize a produção.")
            if decision == "changes" and not note:
                raise TaskConflict("Descreva o que precisa ser ajustado.")
            now = stamp(self.tasks.clock())
            self.conn.execute(
                "UPDATE production_artifacts SET decision=?,review_note=?,reviewed_at=? "
                "WHERE request_id=? AND version=(SELECT MAX(version) FROM production_artifacts WHERE request_id=?)",
                (decision, note, now, job_id, job_id),
            )
            self._transition(job_id, "approved" if decision == "approve" else "revision_requested", now)
            return self.detail(job_id)

    def artifact(self, job_id, version):
        job = self._job(job_id)
        item = self.conn.execute(
            "SELECT content FROM production_artifacts WHERE request_id=? AND version=?", (job_id, version),
        ).fetchone()
        if not item:
            raise TaskMissing("Versão do material não encontrada.")
        return NAMES[job["kind"]], item["content"]

    def export(self, job_id):
        job = self.detail(job_id)
        self._active_lead(job["lead_key"], job["mode"])
        kind = job["kind"]
        objective = "Crie o conceito visual e devolva um PNG." if kind == "concept" else (
            "Implemente a landing page estática a partir do conceito anexado e devolva um ZIP com index.html na raiz."
        )
        prompt = (
            f"{objective}\nLeia a skill em SKILL.md e o contexto em BRIEFING.json. "
            "Use dados confirmados e aponte o que precisa de verificação. Prepare apenas material para revisão local.\n"
        )
        if job["state"] == "revision_requested":
            artifact = job["artifacts"][0]
            note = artifact["review_note"]
            if job["mode"] == "real" and artifact["decision"] == "approve":
                note = OperationsStore(self.tasks).maintenance_note(job["lead_key"])
            prompt += f"\nAjustes solicitados pelo operador:\n{note}\n"
        package = BytesIO()
        with ZipFile(package, "w", ZIP_DEFLATED) as archive:
            archive.writestr("PROMPT.md", prompt)
            archive.writestr("SKILL.md", PRODUCTION_SKILL)
            archive.writestr("BRIEFING.json", json.dumps(job["context"], indent=2, ensure_ascii=False))
            if kind == "site":
                archive.writestr("SITE_SPEC.json", encode_spec(SiteSpecStore(self).view(job_id)))
            if job["parent_id"]:
                parent = self.detail(job["parent_id"])
                archive.writestr("conceito-aprovado.png", self.artifact(parent["id"], parent["artifacts"][0]["version"])[1])
        return f"leadflow-{kind}-{job_id[:8]}.zip", package.getvalue()
