"""Local draft-only API; no communication or publication endpoints."""
from contextlib import contextmanager
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from ..config import Settings
from ..local_installation import InstallationError
from .store import TaskConflict, TaskMissing, TaskStore
from .prospecting import ProspectingStore
from .diagnostic import simulation_check
import sqlite3


def guard(request: Request):
    # Existing origin middleware accepts loopback Vite; still reject cross-site requests and non-JSON mutations.
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "Origem não permitida.")
    if request.method in {"POST", "PUT"} and request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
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
