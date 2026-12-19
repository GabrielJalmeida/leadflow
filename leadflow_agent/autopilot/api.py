"""Local Autopilot API for drafts and operator-confirmed records."""
from contextlib import contextmanager
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from starlette.concurrency import run_in_threadpool
from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

from ..config import Settings
from ..contact import resolve_contact_route
from ..local_installation import InstallationError
from . import director, projects
from .calendar_service import Policy as MissionPolicy, budget, advance_today
from .site_delivery import Page, build
from .conversation import ConversationStore
from .operations import OperationsStore
from .whatsapp import WhatsAppConfig, WhatsAppStore
from .production import ProductionStore
from .production_files import InvalidArtifact, LIMITS
from .site_spec import SiteSpecStore, render_draft
from .site_preview import PREVIEW_CSP, inspect_archive, inspect_html
from .store import TaskConflict, TaskMissing, TaskStore
from .prospecting import ProspectingStore
from .metrics import MetricsStore
from .diagnostic import simulation_check
import sqlite3


def guard(request: Request):
    # Existing origin middleware accepts loopback Vite; still reject cross-site requests and non-JSON mutations.
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "Origem não permitida.")
    upload = (request.method == "PUT" and request.url.path.startswith("/api/v1/autopilot/production/requests/")
              and request.url.path.endswith("/artifact"))
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if upload and content_type != "application/octet-stream":
        raise HTTPException(415, "Envie o arquivo bruto.")
    if request.method in {"POST", "PUT"} and not upload and content_type != "application/json":
        raise HTTPException(415, "Envie JSON.")


router = APIRouter(prefix="/api/v1/autopilot", dependencies=[Depends(guard)])


@contextmanager
def access():
    try:
        store = TaskStore(Settings.load().db_path)
        try:
            yield store
        finally:
            store.close()
    except TaskMissing as exc:
        raise HTTPException(404, str(exc)) from None
    except TaskConflict as exc:
        raise HTTPException(409, str(exc)) from None
    except (InstallationError, sqlite3.Error, OSError):
        raise HTTPException(503, "Banco local indisponível para Autopilot.") from None


class Create(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lead_key: str = Field(min_length=1, max_length=300)
    request_id: str = Field(min_length=1, max_length=100)
    kind: Literal["outreach_draft"] = "outreach_draft"
    mode: Literal["simulation", "gemini"] = "simulation"
    generation: int = Field(default=0, ge=0, le=100000)


class Revision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=0)


class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paused: bool
    real_enabled: bool
    daily_limit: int = Field(ge=1, le=100)


@router.get("/settings")
def get_policy():
    with access() as store:
        return store.settings()


@router.put("/settings")
def set_policy(body: Policy):
    with access() as store:
        return store.update_settings(**body.model_dump())


@router.post("/tasks", status_code=202)
def create_task(body: Create, response: Response):
    model = Settings.load().gemini_model if body.mode == "gemini" else "deterministic-v1"
    with access() as store:
        task, created = store.create(body.lead_key, body.request_id, body.mode, model, body.generation)
    if not created:
        response.status_code = 200
    return task


@router.get("/tasks")
def read_tasks(lead_key: str | None = None, state: Literal["queued", "running", "retry_scheduled", "blocked", "succeeded", "failed", "cancelled"] | None = None, limit: int = 50):
    with access() as store:
        return {"items": store.list(lead_key, state, max(1, min(100, limit)))}


@router.get("/tasks/{task_id}")
def read_task(task_id: str):
    with access() as store:
        return store.get(task_id)


@router.post("/tasks/{task_id}/cancel")
def cancel_task(task_id: str, body: Revision):
    with access() as store:
        return store.cancel(task_id, body.revision)


@router.post("/tasks/{task_id}/release")
def release_task(task_id: str, body: Revision):
    with access() as store:
        return store.release(task_id, body.revision)


# F.03: local qualification uses stored research; no additional network or AI.


class Observation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    criterion: Literal["ads", "digital_activity", "landing_fit", "reputation", "new_business", "authorized_assets"]
    status: Literal["confirmed", "absent", "unknown"]
    reference: str = Field(default="", max_length=500)


class DraftBatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lead_keys: list[str] = Field(min_length=1, max_length=20)


@router.get("/prospecting/runs")
def list_research_runs():
    with access() as store:
        return {"items": ProspectingStore(store).runs()}


@router.get("/metrics")
def conversion_metrics(days: int = Query(default=30, ge=7, le=365)):
    with access() as store:
        return MetricsStore(store).snapshot(days)


@router.get("/prospecting/runs/{run_id}")
def read_prospecting(run_id: int):
    with access() as store:
        return ProspectingStore(store).view(run_id)


@router.post("/prospecting/runs/{run_id}/evaluate")
def evaluate_prospecting(run_id: int):
    with access() as store:
        return ProspectingStore(store).evaluate_run(run_id)


@router.post("/prospecting/leads/{lead_key}/observations")
def record_observation(lead_key: str, body: Observation):
    with access() as store:
        return ProspectingStore(store).observe(lead_key, **body.model_dump())


@router.post("/prospecting/runs/{run_id}/drafts")
def create_draft_batch(run_id: int, body: DraftBatch):
    with access() as store:
        return ProspectingStore(store).batch_drafts(run_id, body.lead_keys)


@router.post("/prospecting/simulation-check")
def check_simulation():
    try:
        return simulation_check()
    except (InstallationError, sqlite3.Error, OSError):
        raise HTTPException(503, "Não foi possível executar o diagnóstico local.") from None


class SimulatedAction(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    request_id: str = Field(min_length=1, max_length=100)
    revision: int = Field(ge=0)


class SimulatedReply(SimulatedAction):
    action: Literal["reply"]
    text: str = Field(min_length=1, max_length=1000)


class SimulatedDraft(SimulatedAction):
    action: Literal["follow_up", "proposal"]


@router.get("/conversations/{lead_key}")
def get_simulated_conversation(lead_key: str):
    with access() as store:
        return ConversationStore(store).view(lead_key)


@router.post("/conversations/{lead_key}")
def record_simulated_conversation(
    lead_key: str, body: Annotated[SimulatedReply | SimulatedDraft, Field(discriminator="action")],
):
    with access() as store:
        return ConversationStore(store).record(
            lead_key, body.request_id, body.revision, body.action, body.text if isinstance(body, SimulatedReply) else None,
        )


class OperationAction(Revision):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class OperationApprove(OperationAction):
    action: Literal["approve"]
    channel: Literal["email", "instagram", "whatsapp", "other"]
    website_review: Literal["unknown", "exists", "none_verified"] = "unknown"
    website_reference: str = Field(default="", max_length=1000)
    permission_reference: str = Field(default="", max_length=1000)
    whatsapp_authorized: bool = Field(default=False, strict=True)


class OperationSent(OperationAction):
    action: Literal["sent"]
    sent_verified: Literal[True]
    message: str = Field(default="", max_length=4096)


class OperationReply(OperationAction):
    action: Literal["reply"]
    text: str = Field(min_length=1, max_length=2000)


class OperationConversationNote(OperationAction):
    action: Literal["interest", "outgoing", "stop"]
    note: str = Field(min_length=1, max_length=2000)


class OperationAccept(OperationAction):
    action: Literal["accept"]
    proposal_revision: int = Field(ge=1)
    amount_minor: int = Field(gt=0, le=100000000)
    reference: str = Field(min_length=1, max_length=500)


class OperationPayment(OperationAction):
    action: Literal["payment"]
    amount_minor: int = Field(gt=0, le=100000000)
    reference: str = Field(min_length=1, max_length=500)
    bank_verified: Literal[True]


class OperationPublish(OperationAction):
    action: Literal["publish"]
    artifact_version: int = Field(ge=1)
    url: AnyHttpUrl
    hosting_reference: str = Field(min_length=1, max_length=500)
    published_verified: Literal[True]

    @field_validator("url")
    @classmethod
    def check_public_site(cls, url):
        if url.scheme != "https" or any((url.username, url.password, url.query, url.fragment)):
            raise ValueError("Informe a URL pública HTTPS sem credenciais, parâmetros ou fragmento.")
        return url


class OperationRollback(OperationAction):
    action: Literal["rollback"]
    deployment_id: int = Field(ge=1)
    rollback_verified: Literal[True]


class OperationMaintenance(OperationAction):
    action: Literal["maintenance"]
    note: str = Field(min_length=1, max_length=2000)


OperationBody = Annotated[
    OperationApprove | OperationSent | OperationReply | OperationConversationNote | OperationAccept |
    OperationPayment | OperationPublish | OperationRollback | OperationMaintenance,
    Field(discriminator="action"),
]


@router.get("/ops/pending")
def pending_operations():
    with access() as store:
        return {"items": OperationsStore(store).pending()}


@router.get("/ops/leads/{lead_key}")
def read_operation(lead_key: str):
    with access() as store:
        return OperationsStore(store).view(lead_key)


@router.get("/ops/leads/{lead_key}/approach")
def prepare_first_contact(lead_key: str):
    with access() as store:
        return OperationsStore(store).approach(lead_key)


@router.post("/ops/leads/{lead_key}/start-whatsapp")
def start_whatsapp(lead_key: str):
    with access() as store:
        ops = OperationsStore(store)
        # A conversation already owned by the QR connector must never silently
        # switch to the Meta account just because a token is also configured.
        local = store.conn.execute("SELECT * FROM local_chats WHERE lead_key=?", (lead_key,)).fetchone()
        if local:
            lead = ops._lead(lead_key)
            recipient = resolve_contact_route(lead).whatsapp_number
            thread = WhatsAppStore(store, WhatsAppConfig()).thread(lead_key)
            if (not recipient or recipient != local["number"] or not thread
                    or thread["recipient"] != recipient or thread["phone_id"] != "local:" + local["owner"]):
                raise TaskConflict("O número ou vínculo local mudou. Confira a empresa antes de abrir.")
            initial = store.conn.execute(
                "SELECT state FROM local_messages WHERE number=? AND kind='initial' ORDER BY id DESC LIMIT 1",
                (recipient,),
            ).fetchone()
            state = initial["state"] if initial else None
            # Only a definitively cancelled initial send, already taken over
            # by the operator, can be prepared manually. Never duplicate an
            # active, confirmed or uncertain message.
            if local["state"] == "human" and state == "cancelled" and not store.conn.execute(
                "SELECT 1 FROM local_messages WHERE number=? AND kind='initial' AND state!='cancelled'",
                (recipient,),
            ).fetchone():
                return ops.start_whatsapp(lead_key, on_start=lambda item: WhatsAppStore(
                    store, WhatsAppConfig(phone_id="local:" + local["owner"])
                ).bind(item, "web"))
            return {"channel": "whatsapp", "message": "",
                    "url": f"https://web.whatsapp.com/send?phone={recipient}",
                    "mode": "inspect_local", "local_state": state or local["state"]}
        config = WhatsAppConfig.load()
        bind = (lambda lead: WhatsAppStore(store, config).bind(lead, "web")) if config.configured else None
        return ops.start_whatsapp(lead_key, on_start=bind)


@router.post("/ops/leads/{lead_key}")
def record_operation(lead_key: str, body: OperationBody):
    with access() as store:
        operation = OperationsStore(store).run(
            lead_key, body.revision, body.action, body.model_dump(mode="json", exclude={"action", "revision"}),
        )
        return {"operation": operation, "lead": store.leads.get_lead(lead_key)}


class ProductionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["concept", "site"]
    mode: Literal["simulation", "real"] = "simulation"
    confirm_simulated_sale: bool = False
    sales_preview: bool = False


class ProductionReview(Revision):
    decision: Literal["approve", "changes"]
    note: str = Field(default="", max_length=2000)


@router.get("/production/pending")
def pending_production():
    with access() as store:
        return {"items": ProductionStore(store).pending()}


@router.get("/production/leads/{lead_key}")
def list_production(lead_key: str, mode: Literal["simulation", "real"] = "simulation"):
    with access() as store:
        return ProductionStore(store).list_for_lead(lead_key, mode)


@router.post("/production/leads/{lead_key}")
def create_production(lead_key: str, body: ProductionCreate):
    with access() as store:
        return ProductionStore(store).create(lead_key, body.kind, body.confirm_simulated_sale, body.mode, body.sales_preview)


def production_download(name, content):
    return Response(content, media_type="application/octet-stream", headers={
        "Content-Disposition": f'attachment; filename="{name}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
    })


@router.get("/production/requests/{job_id}/package")
def export_production(job_id: str):
    with access() as store:
        return production_download(*ProductionStore(store).export(job_id))


@router.get("/production/requests/{job_id}/artifacts/{version}")
def download_production_artifact(job_id: str, version: int):
    with access() as store:
        return production_download(*ProductionStore(store).artifact(job_id, version))


@router.put("/production/requests/{job_id}/artifact")
async def import_production_artifact(
    job_id: str, request: Request, revision: Annotated[int, Query(ge=0)], source: Literal["chatgpt", "local"],
):
    def get_size_limit():
        with access() as store:
            return LIMITS[ProductionStore(store).detail(job_id)["kind"]]

    limit = await run_in_threadpool(get_size_limit)
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > limit:
            raise HTTPException(413, f"Arquivo acima de {limit // (1024 * 1024)} MiB.")
        content.extend(chunk)

    def persist():
        with access() as store:
            return ProductionStore(store).upload(job_id, revision, source, bytes(content))

    try:
        return await run_in_threadpool(persist)
    except InvalidArtifact as exc:
        raise HTTPException(422, str(exc)) from None


@router.post("/production/requests/{job_id}/review")
def review_production(job_id: str, body: ProductionReview):
    with access() as store:
        return ProductionStore(store).review(job_id, body.revision, body.decision, body.note.strip())

class SiteSpecUpdate(Revision):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    headline: str = Field(min_length=1, max_length=140)
    intro: str = Field(default="", max_length=450)
    content: str = Field(default="", max_length=1800)
    accent: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    section: Literal["about", "services", "portfolio"]


@router.get("/production/requests/{job_id}/site-spec")
def site_spec(job_id: str):
    with access() as store:
        return SiteSpecStore(ProductionStore(store)).view(job_id)


@router.put("/production/requests/{job_id}/site-spec")
def save_site_spec(job_id: str, body: SiteSpecUpdate):
    with access() as store:
        return SiteSpecStore(ProductionStore(store)).save(
            job_id, body.revision, body.model_dump(exclude={"revision"}),
        )


@router.get("/production/requests/{job_id}/site-draft")
def export_site_draft(job_id: str):
    with access() as store:
        return production_download(*SiteSpecStore(ProductionStore(store)).export_draft(job_id))


def site_preview_data(job_id, version):
    with access() as store:
        production = ProductionStore(store)
        spec = SiteSpecStore(production).view(job_id)
        if version is None:
            return inspect_html(render_draft(spec))
        _, content = production.artifact(job_id, version)
    try:
        return inspect_archive(content)
    except InvalidArtifact as exc:
        raise HTTPException(422, str(exc)) from None


@router.get("/production/requests/{job_id}/site-report")
def report_site(job_id: str, version: Annotated[int | None, Query(ge=1)] = None):
    return site_preview_data(job_id, version)[1]


@router.get("/production/requests/{job_id}/site-preview")
def preview_site(job_id: str, version: Annotated[int | None, Query(ge=1)] = None):
    return Response(site_preview_data(job_id, version)[0], media_type="text/html", headers={
        "Content-Security-Policy": PREVIEW_CSP + "; frame-ancestors 'self'",
        "X-Frame-Options": "SAMEORIGIN",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
    })


@router.get("/agency")
def agency_board(request: Request):
    with access() as tasks:
        return director.board(tasks, request.app.state.director)


@router.get("/agency/{mission_id}")
def agency_leads(mission_id: str):
    with access() as tasks:
        return director.candidates(tasks, mission_id)


from .mission_command import Command, interpret

@router.post("/agency/interpret")
def interpret_mission(body: Command):
    return interpret(body)


@router.post("/agency")
def create_mission(body: director.Mission):
    with access() as tasks:
        director.schedule(tasks, body, Settings.load())
        return {"id": body.id}


@router.post("/agency/{mission_id}/{action}")
def control_mission(mission_id: str, action: Literal["pause", "resume", "end"]):
    with access() as tasks:
        director.change(tasks, mission_id, action)
        return {"id": mission_id}


@router.get("/office")
def office_status(request: Request, response: Response):
    from .office import snapshot
    response.headers["Cache-Control"] = "no-store"
    with access() as tasks:
        return snapshot(tasks, request.app.state.director, Settings.load())



@router.post("/calendar/{mission_id}")
def run_today(mission_id: str):
    with access() as tasks:
        advance_today(tasks, mission_id)
        return {"scheduled": True}


@router.get("/projects")
def portfolio(response: Response):
    response.headers["Cache-Control"] = "no-store"
    with access() as tasks:
        return projects.overview(tasks)


@router.put("/projects/offer")
def save_catalog(body: projects.Offer):
    with access() as tasks:
        return projects.save_offer(tasks, body)


@router.get("/projects/offers/{version}")
def offer_snapshot(version: int):
    with access() as tasks:
        return projects.catalog(tasks.conn, version)


@router.get("/projects/client/{key}")
def project(key: str, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with access() as tasks:
        return projects.detail(tasks, key)


@router.put("/projects/client/{key}/brief")
def revise_project(key: str, body: projects.Brief):
    with access() as tasks:
        return projects.save_memory(tasks, key, body)


@router.post("/projects/client/{key}/entries")
def project_entry(key: str, body: projects.Entry):
    with access() as tasks:
        return projects.add_entry(tasks, key, body)



@router.post("/projects/client/{key}/site")
def build_project_site(key: str, body: Page):
    with access() as tasks:
        return build(tasks, key, body)



@router.put("/mission-policy")
def save_mission_policy(body: MissionPolicy):
    with access() as tasks, tasks.transaction():
        tasks.conn.execute("INSERT OR REPLACE INTO mission_policy VALUES(1,?)",(body.model_dump_json(),))
        return budget(tasks)


@router.get("/projects/client/{key}/delivery/{version}")
def download_delivery(key: str, version: int):
    from .site_delivery import package
    with access() as tasks:
        return production_download(*package(tasks,key,version))


class AgencySwitch(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    paused: bool


@router.get("/control")
def control_status():
    with access() as tasks:
        return {"paused":tasks.agency_paused()}


@router.put("/control")
def control_agency(body: AgencySwitch):
    with access() as tasks, tasks.transaction():
        tasks.conn.execute("""INSERT INTO app_settings(key,value_json) VALUES('agency_paused',?)
            ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=CURRENT_TIMESTAMP""",
            ("true" if body.paused else "false",))
        if body.paused:
            from .local_wa import bridge
            bridge.paused=True
            tasks.conn.execute("""UPDATE whatsapp_threads SET paused=1,notice='Pausa geral · conferir antes de retomar'
                WHERE lead_key IN (SELECT lead_key FROM whatsapp_outbox WHERE state='queued')""")
            tasks.conn.execute("UPDATE whatsapp_outbox SET state='cancelled',flyer=NULL WHERE state='queued'")
        return {"paused":tasks.agency_paused()}


class ContactCap(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    limit: int=Field(ge=1,le=100)


@router.put("/contact-cap")
def contact_cap(body: ContactCap):
    with access() as tasks, tasks.transaction():
        tasks.conn.execute("""INSERT INTO app_settings(key,value_json) VALUES('contact_cap',?)
            ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=CURRENT_TIMESTAMP""",
            (str(body.limit),))
        return tasks.leads.contact_usage()
