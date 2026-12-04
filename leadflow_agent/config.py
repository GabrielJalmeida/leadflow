from __future__ import annotations

import os
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import ClassVar

from .local_installation import InstallationError, PROVIDER_KEYS, SOURCE_ROOT, installation_paths, preferences, runtime_config, stored_credentials


def _read_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    return values


def _resolve_dotenv_path(dotenv_path: str | Path) -> Path:
    """Resolve LeadFlow's .env independently from the shell working directory.

    During development the CLI may be started from ``frontend/`` while the
    project-level ``.env`` lives beside ``pyproject.toml``. An explicit custom
    path is always respected; only the default ``.env`` gets the project-root
    fallback.
    """
    requested = Path(dotenv_path)
    if requested != Path(".env") or requested.exists():
        return requested

    project_env = Path(__file__).resolve().parent.parent / ".env"
    if project_env.exists():
        return project_env
    return requested


@dataclass(slots=True)
class Settings:
    desktop_database: ClassVar[Path | None] = None

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    tavily_api_key: str = ""
    outscraper_api_key: str = ""
    brave_api_key: str = ""
    db_path: str = "leadflow.db"
    cache_path: str | None = None
    artifacts_path: str | None = None
    search_call_cap: int | None = None
    llm_call_cap: int | None = None
    credential_sources: dict[str, str] = field(default_factory=dict)
    credential_error: str | None = None

    def secret_values(self) -> tuple[str, ...]:
        return tuple(
            value
            for value in (
                self.gemini_api_key,
                self.tavily_api_key,
                self.outscraper_api_key,
                self.brave_api_key,
            )
            if value
        )

    @classmethod
    def load(cls, dotenv_path: str | Path = ".env") -> "Settings":
        frozen = bool(getattr(sys, "frozen", False))
        env = {} if frozen else _read_dotenv(_resolve_dotenv_path(dotenv_path))
        paths = installation_paths()
        config = runtime_config(paths)
        error = None
        try:
            protected = stored_credentials(paths)
        except InstallationError as exc:
            protected, error = {}, str(exc)

        def key_for(provider: str) -> tuple[str, str]:
            variable = PROVIDER_KEYS[provider]
            for value, origin in (
                (os.environ.get(variable, ""), "environment"),
                (protected.get(provider, ""), "protected"),
                (env.get(variable, ""), "dotenv"),
            ):
                if value.strip():
                    return value.strip(), origin
            return "", "missing"

        providers = {provider: key_for(provider) for provider in PROVIDER_KEYS}
        explicit_database = os.environ.get("LEADFLOW_DB", "").strip()
        database = explicit_database or str(config.get("database") or "") or env.get("LEADFLOW_DB", "").strip()
        if not database:
            legacy = SOURCE_ROOT / "leadflow.db"
            if frozen or os.environ.get("LEADFLOW_STATE_DIR"):
                database = str(paths.database)
            elif os.name == "nt":
                database = str(legacy if legacy.is_file() else paths.database)
            else:
                database = "leadflow.db"
        if not Path(database).is_absolute() and not explicit_database and env.get("LEADFLOW_DB"):
            database = str(_resolve_dotenv_path(dotenv_path).resolve().parent / database)
        if cls.desktop_database is not None:
            database = str(cls.desktop_database)
        managed = not explicit_database and bool(config.get("database") or database == str(paths.database))
        if managed and database == str(paths.database):
            paths.database.parent.mkdir(parents=True, exist_ok=True)
        if managed:
            paths.cache.parent.mkdir(parents=True, exist_ok=True)
        preferred = preferences(config) if config.get("preferences") else {}
        return cls(
            gemini_api_key=providers["gemini"][0],
            gemini_model=os.environ.get("GEMINI_MODEL", env.get("GEMINI_MODEL", "")).strip() or "gemini-3.1-flash-lite",
            tavily_api_key=providers["tavily"][0],
            outscraper_api_key=providers["outscraper"][0],
            brave_api_key=providers["brave"][0],
            db_path=database,
            cache_path=str(paths.cache) if managed else None,
            artifacts_path=str(paths.artifacts),
            search_call_cap=preferred.get("search_cap"),
            llm_call_cap=preferred.get("llm_cap"),
            credential_sources={provider: info[1] for provider, info in providers.items()},
            credential_error=error,
        )
