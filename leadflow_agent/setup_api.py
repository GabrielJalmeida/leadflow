"""Local onboarding routes. Keys are write-only at the HTTP boundary."""
from __future__ import annotations

import importlib.util
import json
import os
import platform
from pathlib import Path
import re
import sqlite3
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest, urlopen

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from . import __version__
from .config import Settings
from .http import JsonHttpClient
from .local_installation import (
    InstallationError, PROVIDER_KEYS, cancel_data_change, create_backup, dpapi_available,
    installation_paths, preferences, quarantine_credentials, remember_onboarding, runtime_config,
    save_preferences, schedule_data_change, sqlite_metadata, update_credential,
)
from .providers.brave import BraveSearchProvider
from .providers.gemini import GeminiPlannerProvider
from .providers.outscraper import OutscraperSearchProvider
from .providers.tavily import TavilySearchProvider
from .security import redact_text
from .storage import DB_SCHEMA_VERSION

Provider = Literal["gemini", "tavily", "brave", "outscraper"]


def browser_origin_error(request: Request) -> str | None:
    origin = request.headers.get("Origin")
    own_origin = f"{request.url.scheme}://{request.url.netloc}"
    if origin and origin != own_origin:
        return "Abra o painel pelo endereço local do LeadFlow."
    if request.headers.get("Sec-Fetch-Site") == "cross-site":
        return "Origem não permitida."
    return None


def local_access(request: Request) -> None:
    if error := browser_origin_error(request):
        raise HTTPException(status_code=403, detail=error)
    if request.method in {"POST", "PUT"}:
        if request.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
            raise HTTPException(status_code=415, detail="Envie a configuração como JSON.")


router = APIRouter(prefix="/api/v1/setup", dependencies=[Depends(local_access)])
GITHUB_RELEASES_API = "https://api.github.com/repos/GabrielJalmeida/leadflow/releases?per_page=20"
GITHUB_RELEASE_DOWNLOAD_PREFIX = "https://github.com/GabrielJalmeida/leadflow/releases/download/"


class KeyChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key: SecretStr


class PreferencesInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: Literal["auto", "tavily", "brave", "outscraper"]
    search_cap: int = Field(ge=1, le=50)
    llm_cap: int = Field(ge=1, le=100)


class DataChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["move", "restore", "new", "select"]
    path: str = Field(default="", max_length=2048)


def _operation_error(exc: Exception) -> HTTPException:
    message = str(exc) if isinstance(exc, InstallationError) else "O LeadFlow não conseguiu acessar a pasta ou o banco. Confira o caminho e as permissões."
    return HTTPException(status_code=409, detail=message)


def _provider_key(settings: Settings, provider: str) -> str:
    return {"gemini": settings.gemini_api_key, "tavily": settings.tavily_api_key,
            "brave": settings.brave_api_key, "outscraper": settings.outscraper_api_key}[provider]


def _connectivity(settings: Settings, provider: Provider, key: str) -> tuple[bool, str]:
    http = JsonHttpClient(timeout=8)
    if provider == "gemini":
        return GeminiPlannerProvider(key, model=settings.gemini_model, http=http).validate_key(live_generation=False)
    cls = {"tavily": TavilySearchProvider, "brave": BraveSearchProvider, "outscraper": OutscraperSearchProvider}[provider]
    return cls(key, http=http).validate_key()


@router.get("")
def setup_status(request: Request) -> dict:
    paths = installation_paths()
    try:
        config = runtime_config(paths)
        settings = Settings.load()
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    database = Path(settings.db_path).resolve()
    metadata = None
    problem = getattr(request.app.state, "database_error", None)
    if database.is_file() and not problem:
        try:
            metadata = sqlite_metadata(database)
        except (InstallationError, OSError, sqlite3.Error) as exc:
            problem = _operation_error(exc).detail
    try:
        backups = sorted(paths.backups.glob("leadflow-*.sqlite3"), key=lambda file: file.name, reverse=True)[:12]
    except OSError:
        backups = []
    pending = config.get("pending_data")
    return {
        "version": __version__,
        "completed": bool(config.get("onboarding_completed")),
        "first_run": bool(getattr(request.app.state, "desktop_mode", False)
                          and not config.get("onboarding_completed")
                          and not any(_provider_key(settings, provider) for provider in ("brave", "tavily", "outscraper"))),
        "secure_storage": dpapi_available(),
        "credential_error": settings.credential_error,
        "providers": {
            provider: {"source": settings.credential_sources.get(provider, "missing"), "configured": bool(_provider_key(settings, provider))}
            for provider in PROVIDER_KEYS
        },
        "preferences": preferences(config),
        "limits_saved": bool(config.get("preferences")),
        "python": {"version": platform.python_version(), "browser_audit": importlib.util.find_spec("playwright") is not None},
        "data": {
            "root": str(paths.root), "database": str(database), "backup_directory": str(paths.backups),
            "logs": str(paths.logs), "artifacts": str(paths.artifacts), "cache": str(Path(settings.cache_path or settings.db_path).resolve()),
            "metadata": metadata, "problem": problem, "env_override": bool(os.environ.get("LEADFLOW_DB", "").strip()),
            "previous_database": config.get("previous_database"),
            "pending": pending, "pending_error": getattr(request.app.state, "data_change_error", None) if pending else None,
            "backups": [{"name": file.name, "path": str(file)} for file in backups],
        },
    }


def _version_key(raw: str) -> tuple[int, int, int, int, int] | None:
    """Compare the PEP 440/semver forms used by portable package names and release tags."""
    value = raw.strip().lstrip("vV")
    match = re.fullmatch(
        r"(\d+)\.(\d+)(?:\.(\d+))?(?:(?:[-.]?(alpha|a|beta|b|rc|c))[-.]?(\d+)?)?(?:[-+].*)?",
        value, re.IGNORECASE,
    )
    if not match:
        return None
    prerelease = (match.group(4) or "").casefold()
    rank = {"a": 0, "alpha": 0, "b": 1, "beta": 1, "rc": 2, "c": 2}.get(prerelease, 3)
    return int(match.group(1)), int(match.group(2)), int(match.group(3) or 0), rank, int(match.group(5) or 0)


@router.post("/check-updates")
def check_updates() -> dict:
    """Read public release metadata; never downloads or installs an executable."""
    request = UrlRequest(GITHUB_RELEASES_API, headers={
        "Accept": "application/vnd.github+json", "User-Agent": "LeadFlow-Desktop",
        "X-GitHub-Api-Version": "2022-11-28",
    })
    try:
        with urlopen(request, timeout=8) as response:
            raw = response.read(1_000_001)
        if len(raw) > 1_000_000:
            raise ValueError("oversized response")
        releases = json.loads(raw)
        if not isinstance(releases, list):
            raise ValueError("unexpected response")
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(503, "Não foi possível consultar os releases do GitHub. Confira sua conexão e tente novamente.") from exc

    release = None
    package = None
    for candidate in releases:
        if not isinstance(candidate, dict) or candidate.get("draft") or not isinstance(candidate.get("assets"), list):
            continue
        package = next((asset for asset in candidate["assets"] if isinstance(asset, dict) and
                        re.fullmatch(r"LeadFlow-.+-windows-x64\.zip", str(asset.get("name", "")))), None)
        if package:
            release = candidate
            break
    if not release or not package:
        return {"current_version": __version__, "status": "no_release", "release": None,
                "message": "Ainda não há um pacote Windows publicado para download."}

    assets = [asset for asset in release["assets"] if isinstance(asset, dict)]
    checksum = next((asset for asset in assets if str(asset.get("name", "")).endswith(".zip.sha256")), None)
    package_url = package.get("browser_download_url")
    checksum_url = checksum.get("browser_download_url") if checksum else None
    if not isinstance(package_url, str) or not package_url.startswith(GITHUB_RELEASE_DOWNLOAD_PREFIX):
        package_url = None
    if not isinstance(checksum_url, str) or not checksum_url.startswith(GITHUB_RELEASE_DOWNLOAD_PREFIX):
        checksum_url = None
    release_url = release.get("html_url")
    if not isinstance(release_url, str) or not release_url.startswith("https://github.com/GabrielJalmeida/leadflow/releases/"):
        release_url = "https://github.com/GabrielJalmeida/leadflow/releases"
    package_match = re.fullmatch(r"LeadFlow-(.+)-windows-x64\.zip", str(package.get("name", "")))
    latest_version = package_match.group(1) if package_match else ""
    local_key, latest_key = _version_key(__version__), _version_key(latest_version)
    comparison = "unavailable" if local_key is None or latest_key is None else (
        "update_available" if latest_key > local_key else "current" if latest_key == local_key else "local_newer"
    )
    return {
        "current_version": __version__, "status": comparison,
        "release": {
            "tag": str(release.get("tag_name", ""))[:100], "version": latest_version[:80],
            "name": str(release.get("name") or release.get("tag_name") or "LeadFlow")[:160],
            "published_at": str(release.get("published_at") or "")[:40], "url": release_url,
            "package_name": str(package.get("name", ""))[:160], "package_url": package_url,
            "checksum_name": str(checksum.get("name", ""))[:160] if checksum else None,
            "checksum_url": checksum_url,
        },
    }


@router.get("/diagnostics")
def setup_diagnostics(request: Request) -> dict:
    """Return a copy-safe local health summary without paths, lead data or credentials."""
    paths = installation_paths()
    try:
        settings = Settings.load()
    except (InstallationError, OSError) as exc:
        raise HTTPException(503, "Não foi possível carregar a configuração local para diagnóstico.") from exc
    try:
        metadata = sqlite_metadata(Path(settings.db_path).resolve())
        backups = list(paths.backups.glob("leadflow-*.sqlite3"))
    except (InstallationError, OSError, sqlite3.Error):
        metadata, backups = None, []
    providers = {name: bool(_provider_key(settings, name)) for name in PROVIDER_KEYS}
    data_problem = getattr(request.app.state, "database_error", None)
    recovery = []
    if data_problem or metadata is None:
        recovery.append("Abra Instalação e backup → Dados e backup, selecione um backup recente e restaure em uma nova base.")
    if settings.credential_error:
        recovery.append("Use ‘Preservar cofre antigo e recadastrar’ e salve novamente as chaves necessárias.")
    if not any(providers[name] for name in ("tavily", "brave", "outscraper")):
        recovery.append("Configure uma chave de busca em Instalação e backup → Conexões e limites.")
    if not backups:
        recovery.append("Crie um backup do banco antes de atualizar o executável ou mover os dados.")
    if not recovery:
        recovery.append("Nenhum problema local foi detectado pelo diagnóstico básico.")
    return {
        "version": __version__, "platform": platform.platform(), "python": platform.python_version(),
        "desktop_mode": bool(getattr(request.app.state, "desktop_mode", False)),
        "database_ready": metadata is not None and not data_problem,
        "database_schema": metadata["schema"] if metadata else None,
        "saved_leads": metadata["leads"] if metadata else None,
        "backup_count": len(backups), "windows_credential_vault": dpapi_available(),
        "credential_problem": bool(settings.credential_error), "providers_configured": providers,
        "recovery_steps": recovery,
        "privacy_note": "Relatório local sem nomes de leads, caminhos de arquivos, chaves ou mensagens.",
    }


@router.put("/providers/{provider}")
def save_key(provider: Provider, payload: KeyChange) -> dict:
    value = payload.key.get_secret_value().strip()
    if not value or len(value) > 512 or any(ord(char) < 32 or char.isspace() for char in value):
        raise HTTPException(status_code=422, detail="Informe uma chave válida com até 512 caracteres, sem espaços internos.")
    try:
        update_credential(installation_paths(), provider, value)
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    return {"saved": True}


@router.delete("/providers/{provider}")
def remove_key(provider: Provider) -> dict:
    try:
        update_credential(installation_paths(), provider, None)
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    return {"removed": True}


@router.post("/providers/{provider}/test")
def test_provider(provider: Provider) -> dict:
    try:
        settings = Settings.load()
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    key = _provider_key(settings, provider)
    if not key:
        raise HTTPException(status_code=409, detail="Configure a chave deste provedor antes de testar.")
    try:
        ok, detail = _connectivity(settings, provider, key)
    except Exception as exc:
        ok, detail = False, str(exc)
    return {"ok": ok, "message": "Conexão confirmada." if ok else redact_text(detail, secrets=settings.secret_values())[:350]}


@router.post("/recover-credentials")
def recover_credentials() -> dict:
    try:
        quarantine_credentials(installation_paths())
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    return {"recovered": True}


@router.post("/complete")
def complete_setup() -> dict:
    try:
        remember_onboarding(installation_paths())
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    return {"completed": True}


@router.put("/preferences")
def update_preferences(payload: PreferencesInput) -> dict:
    try:
        save_preferences(installation_paths(), payload.model_dump())
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    return {"saved": True}


@router.post("/backup")
def backup_data() -> dict:
    try:
        path = create_backup(installation_paths(), Path(Settings.load().db_path).resolve())
    except (InstallationError, OSError, sqlite3.Error) as exc:
        raise _operation_error(exc) from exc
    return {"name": path.name, "path": str(path)}


@router.post("/data-change")
def choose_data(payload: DataChange) -> dict:
    try:
        if payload.mode in {"restore", "select"}:
            from .local_installation import local_path
            if sqlite_metadata(local_path(payload.path.strip()))["schema"] > DB_SCHEMA_VERSION:
                raise InstallationError("O banco foi criado em uma versão mais recente do LeadFlow.")
        schedule_data_change(installation_paths(), mode=payload.mode, path=payload.path.strip())
    except (InstallationError, OSError, sqlite3.Error) as exc:
        raise _operation_error(exc) from exc
    return {"restart_required": True}


@router.delete("/data-change")
def cancel_data() -> dict:
    try:
        cancel_data_change(installation_paths())
    except (InstallationError, OSError) as exc:
        raise _operation_error(exc) from exc
    return {"cancelled": True}
