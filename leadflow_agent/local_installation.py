"""Local installation settings, Windows credentials and consistent SQLite copies."""
from __future__ import annotations

from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
from tempfile import NamedTemporaryFile
from threading import RLock
from time import monotonic
from uuid import uuid4

_LOCK = RLock()
DEFAULT_PREFERENCES = {"provider": "auto", "search_cap": 30, "llm_cap": 30}
PROVIDER_KEYS = {
    "gemini": "GEMINI_API_KEY",
    "tavily": "TAVILY_API_KEY",
    "brave": "BRAVE_SEARCH_API_KEY",
    "outscraper": "OUTSCRAPER_API_KEY",
}
SOURCE_ROOT = Path(__file__).resolve().parent.parent


class InstallationError(RuntimeError):
    """A user-facing error that never includes credential data."""


@dataclass(frozen=True)
class InstallationPaths:
    root: Path

    @property
    def database(self) -> Path:
        return self.root / "data" / "leadflow.sqlite3"

    @property
    def config(self) -> Path:
        return self.root / "runtime.json"

    @property
    def credentials(self) -> Path:
        return self.root / "credentials.dpapi"

    @property
    def backups(self) -> Path:
        return self.root / "backups"

    @property
    def cache(self) -> Path:
        return self.root / "cache" / "search.sqlite3"

    @property
    def artifacts(self) -> Path:
        return self.root / "artifacts"

    @property
    def logs(self) -> Path:
        return self.root / "logs"


def local_path(raw: str) -> Path:
    path = Path(raw).expanduser()
    # UNC and device paths are unsuitable for local SQLite and credential operations.
    if not path.is_absolute() or str(path).startswith(("\\\\", "//")):
        raise InstallationError("Informe um caminho local absoluto.")
    return path.resolve()


def installation_paths() -> InstallationPaths:
    if configured := os.environ.get("LEADFLOW_STATE_DIR", "").strip():
        return InstallationPaths(local_path(configured))
    if os.name == "nt":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    else:
        base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return InstallationPaths(Path(base).resolve() / "LeadFlow")


def _read_json(file: Path) -> dict:
    try:
        raw = json.loads(file.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise ValueError
        return raw
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        raise InstallationError("Não foi possível ler a configuração local do LeadFlow.") from exc


def runtime_config(paths: InstallationPaths) -> dict:
    return _read_json(paths.config)


def _atomic_write(path: Path, content: bytes) -> None:
    temp_path = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, prefix=".leadflow-", delete=False) as temporary:
            temp_path = Path(temporary.name)
            temporary.write(content)
            temporary.flush()
            os.fsync(temporary.fileno())
        temp_path.replace(path)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)


def _save_config(paths: InstallationPaths, config: dict) -> None:
    _atomic_write(paths.config, json.dumps(config, ensure_ascii=False).encode("utf-8"))


def _dpapi(data: bytes, *, decrypt: bool) -> bytes:
    """Use the current Windows user's native DPAPI protection."""
    if not dpapi_available():
        raise InstallationError("O cofre de chaves exige Windows. As chaves existentes podem vir do ambiente ou .env.")
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]

    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    free = ctypes.WinDLL("kernel32", use_last_error=True).LocalFree
    free.argtypes = [ctypes.c_void_p]
    free.restype = ctypes.c_void_p
    operation = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    operation.argtypes = [
        ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.POINTER(Blob),
        ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob),
    ]
    operation.restype = wintypes.BOOL
    buffer = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.cast(buffer, ctypes.c_void_p))
    result = Blob()
    try:
        if not operation(ctypes.byref(source), None, None, None, None, 0x1, ctypes.byref(result)):
            raise InstallationError("O Windows não abriu o cofre com esta conta. Confira o perfil de usuário ou recadastre as chaves.")
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.memset(buffer, 0, len(data))
        if result.data:
            if decrypt:
                ctypes.memset(result.data, 0, result.size)
            free(result.data)


def dpapi_available() -> bool:
    return os.name == "nt"


def stored_credentials(paths: InstallationPaths) -> dict[str, str]:
    try:
        encrypted = paths.credentials.read_bytes()
    except FileNotFoundError:
        return {}
    except OSError as exc:
        raise InstallationError("Não foi possível abrir o arquivo de credenciais.") from exc
    try:
        decoded = json.loads(_dpapi(encrypted, decrypt=True))
        if not isinstance(decoded, dict):
            raise ValueError
        return {name: value for name, value in decoded.items() if name in PROVIDER_KEYS and isinstance(value, str)}
    except (UnicodeError, ValueError) as exc:
        raise InstallationError("O arquivo de credenciais está inválido.") from exc


def update_credential(paths: InstallationPaths, provider: str, key: str | None) -> None:
    if provider not in PROVIDER_KEYS or not dpapi_available():
        raise InstallationError("O cofre do Windows está indisponível para este provedor.")
    with _LOCK:
        keys = stored_credentials(paths)
        if key is None:
            keys.pop(provider, None)
        else:
            keys[provider] = key.strip()
        if keys:
            encrypted = _dpapi(json.dumps(keys).encode("utf-8"), decrypt=False)
            _atomic_write(paths.credentials, encrypted)
        else:
            paths.credentials.unlink(missing_ok=True)


def preferences(config: dict) -> dict:
    raw = config.get("preferences")
    if not isinstance(raw, dict):
        return DEFAULT_PREFERENCES.copy()
    provider = raw.get("provider")
    return {
        "provider": provider if provider in ("auto", "tavily", "brave", "outscraper") else "auto",
        "search_cap": _bounded_limit(raw.get("search_cap"), 50),
        "llm_cap": _bounded_limit(raw.get("llm_cap"), 100),
    }


def _bounded_limit(value: object, maximum: int) -> int:
    return value if type(value) is int and 1 <= value <= maximum else 30


def save_preferences(paths: InstallationPaths, values: dict) -> None:
    with _LOCK:
        config = runtime_config(paths)
        config["preferences"] = preferences({"preferences": values})
        _save_config(paths, config)


def remember_onboarding(paths: InstallationPaths) -> None:
    with _LOCK:
        config = runtime_config(paths)
        config["onboarding_completed"] = True
        _save_config(paths, config)


def sqlite_metadata(source: Path) -> dict:
    """Check a local copy without applying migrations to it."""
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=4)) as conn:
        tables = {name for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {"leads", "research_runs"}.issubset(tables):
            raise InstallationError("O arquivo escolhido não é um banco do LeadFlow.")
        return {
            "schema": conn.execute("PRAGMA user_version").fetchone()[0],
            "leads": conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0],
        }


def copy_database(source: Path, destination: Path) -> Path:
    """Back up a live SQLite database and validate the copy before returning it."""
    source = local_path(str(source))
    destination = local_path(str(destination))
    sqlite_metadata(source)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("xb"):
        pass
    deadline = monotonic() + 15

    def check_timeout(status: int, _remaining: int, _total: int) -> None:
        if status != sqlite3.SQLITE_DONE and monotonic() > deadline:
            raise InstallationError("O banco demorou para liberar a cópia. Tente novamente após a pesquisa terminar.")

    try:
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=4)) as reader:
            with closing(sqlite3.connect(destination, timeout=4)) as writer:
                reader.backup(writer, pages=256, progress=check_timeout)
                if writer.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                    raise InstallationError("O SQLite não conseguiu validar a cópia.")
        return destination
    except BaseException:
        destination.unlink(missing_ok=True)
        raise


def create_backup(paths: InstallationPaths, database: Path, *, prefix: str = "leadflow") -> Path:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    suffix = uuid4().hex[:8]
    return copy_database(database, paths.backups / f"{prefix}-{stamp}-{suffix}.sqlite3")


def adopt_desktop_database(paths: InstallationPaths) -> None:
    """Adopt databases created by the older fixed-path Windows launchers once."""
    if os.environ.get("LEADFLOW_DB", "").strip():
        return
    with _LOCK:
        config = runtime_config(paths)
        if config.get("desktop_database_adopted") or config.get("pending_data"):
            return
        # Never replace an explicitly selected database, even if unavailable.
        if config.get("database") or paths.database.is_file():
            config["desktop_database_adopted"] = True
            _save_config(paths, config)
            return
        legacy = [paths.root / name for name in
                  ("operacao-147-nova.db", "operacao-146-7b3c.db", "producao.db")]
        existing = [path for path in legacy if path.is_file() and path.stat().st_size]
        if existing:
            chosen = max(existing, key=lambda path: path.stat().st_mtime_ns)
            sqlite_metadata(chosen)
            config["database"] = str(chosen)
        config["desktop_database_adopted"] = True
        _save_config(paths, config)


def schedule_data_change(paths: InstallationPaths, *, mode: str, path: str) -> None:
    if os.environ.get("LEADFLOW_DB", "").strip():
        raise InstallationError("O caminho do banco está definido pelo ambiente LEADFLOW_DB. Retire essa substituição para gerenciar a base pelo assistente.")
    target = paths.database.parent if mode == "new" else local_path(path)
    if mode in {"restore", "select"}:
        sqlite_metadata(target)
    elif mode == "move":
        if target.exists() and not target.is_dir():
            raise InstallationError("Escolha uma pasta para a cópia dos dados.")
    elif mode != "new":
        raise InstallationError("Operação de dados inválida.")
    with _LOCK:
        config = runtime_config(paths)
        config["pending_data"] = {"mode": mode, "path": str(target)}
        _save_config(paths, config)


def cancel_data_change(paths: InstallationPaths) -> None:
    with _LOCK:
        config = runtime_config(paths)
        if config.pop("pending_data", None) is not None:
            _save_config(paths, config)


def activate_pending_data(paths: InstallationPaths, database: Path, *, max_schema: int) -> Path:
    """Select a verified copy at startup. The original database stays available."""
    with _LOCK:
        config = runtime_config(paths)
        pending = config.get("pending_data")
        if not pending or os.environ.get("LEADFLOW_DB", "").strip():
            return database
        if not isinstance(pending, dict) or pending.get("mode") not in {"move", "restore", "new", "select"}:
            raise InstallationError("O pedido pendente de dados está inválido.")
        target = local_path(pending.get("path", ""))
        mode = pending["mode"]
        if mode == "new":
            from .storage import LeadStore
            # A separate database retains templates, offer preferences and limits.
            target.mkdir(parents=True, exist_ok=True)
            new_database = target / f"leadflow-{uuid4().hex[:10]}.sqlite3"
            with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)) as old:
                settings = old.execute("SELECT key,value_json FROM app_settings WHERE key NOT IN ('wa_usage','agency_paused')").fetchall()
            with closing(LeadStore(str(new_database))) as fresh, fresh.conn:
                fresh.conn.executemany("INSERT OR REPLACE INTO app_settings(key,value_json) VALUES(?,?)", settings)
                fresh.conn.execute("INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')")
        else:
            source, folder = (database, target) if mode == "move" else (target, paths.database.parent)
            if sqlite_metadata(source)["schema"] > max_schema:
                raise InstallationError("A base foi criada em uma versão mais recente do LeadFlow.")
            new_database = source if mode == "select" else copy_database(source, folder / f"leadflow-{uuid4().hex[:10]}.sqlite3")
        # A switched/restored database can contain active missions and old
        # outbound jobs. Require explicit resumption; do not replay on startup.
        if mode != "new":
            with closing(sqlite3.connect(new_database)) as target_db, target_db:
                target_db.execute("""CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY, value_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
                target_db.execute("INSERT OR REPLACE INTO app_settings(key,value_json) VALUES('agency_paused','true')")
        config["previous_database"] = str(database)
        config["database"] = str(new_database)
        config["desktop_database_adopted"] = True
        config.pop("pending_data")
        _save_config(paths, config)
        return new_database


@contextmanager
def desktop_lock(paths: InstallationPaths):
    paths.root.mkdir(parents=True, exist_ok=True)
    with (paths.root / "desktop.lock").open("a+b") as stream:
        stream.seek(0, os.SEEK_END)
        if stream.tell() == 0:
            stream.write(b"1")
            stream.flush()
        stream.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise InstallationError("Já existe um LeadFlow em execução nesta pasta de dados.") from exc
        yield


def quarantine_credentials(paths: InstallationPaths) -> None:
    """Preserve an unreadable vault so the user can recover it on the original account."""
    if not dpapi_available():
        raise InstallationError("A recuperação do cofre está disponível no Windows.")
    with _LOCK:
        try:
            stored_credentials(paths)
        except InstallationError:
            destination = paths.root / f"credentials-recovery-{uuid4().hex[:8]}.dpapi"
            paths.credentials.rename(destination)
            return
        raise InstallationError("O cofre atual está legível. Remova ou altere as chaves individualmente.")
