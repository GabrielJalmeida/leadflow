"""Single-server local mode. This does not replace the existing CLI or dev server."""
from __future__ import annotations

import argparse
from contextlib import closing
import importlib.util
import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
import sqlite3
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from typing import Any

from . import __version__
from .config import Settings
from .local_installation import (
    InstallationError, activate_pending_data, create_backup, desktop_lock, installation_paths,
    runtime_config, sqlite_metadata,
)


def mount_frontend(app: Any, directory: Path) -> Any:
    """Mount only the compiled frontend, after the existing API routes."""
    from fastapi.staticfiles import StaticFiles

    directory = directory.resolve()
    if not (directory / 'index.html').is_file():
        raise FileNotFoundError('Frontend não compilado. Execute scripts\\build-desktop.bat.')
    app.mount('/', StaticFiles(directory=str(directory), html=True), name='leadflow-frontend')
    return app


def _open_when_ready(url: str, stop: threading.Event) -> None:
    """Open the browser only after the app responds successfully."""
    deadline = time.monotonic() + 15
    # Bypass system proxies for a local health check.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while not stop.is_set() and time.monotonic() < deadline:
        try:
            with opener.open(url + '/api/v1/health', timeout=0.7) as response:
                if response.status == 200:
                    if not stop.is_set():
                        webbrowser.open(url + '/')
                    return
        except OSError:
            pass
        stop.wait(0.25)
    if not stop.is_set():
        print(f'Abra manualmente: {url}/', file=sys.stderr)


def _bind(port: int) -> socket.socket:
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if os.name == "posix":
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        elif hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        listener.bind(("127.0.0.1", port))
        listener.listen(128)
    except OSError:
        listener.close()
        raise
    return listener


def _diagnose(frontend: Path, port: int) -> int:
    print(f"LeadFlow {__version__}")
    print(f"Python {sys.version.split()[0]}: {sys.executable}")
    dependencies_ok = True
    for module in ("fastapi", "uvicorn"):
        installed = importlib.util.find_spec(module) is not None
        print(f"{module}: {'encontrado' if installed else 'ausente'}")
        dependencies_ok = dependencies_ok and installed
    compiled = (frontend / "index.html").is_file()
    print(f"Frontend compilado: {'sim' if compiled else 'não'}")
    try:
        with closing(_bind(port)):
            print(f"Porta {port}: disponível")
    except OSError:
        print(f"Porta {port}: ocupada")
        return 2
    settings = Settings.load()
    paths = installation_paths()
    print(f"Banco: {Path(settings.db_path).resolve()}")
    print(f"Pasta da instalação: {paths.root}")
    print(f"Pasta de backup: {paths.backups}")
    data_parent = Path(settings.db_path).resolve().parent
    writable = data_parent.is_dir() and os.access(data_parent, os.W_OK)
    print(f"Pasta do banco: {'gravável' if writable else 'inacessível ou sem permissão de gravação'}")
    for name, origin in settings.credential_sources.items():
        print(f"{name}: {'detectada' if origin != 'missing' else 'chave ausente'}")
    if settings.credential_error:
        print(settings.credential_error)
    if not dependencies_ok:
        print('Instale a opção API no interpretador acima com python -m pip install -e ".[api]".')
    if not compiled:
        print("Compile o frontend com scripts\\build-desktop.bat.")
    return 0 if compiled and dependencies_ok and writable else 2


def _start_server(listener: socket.socket, frontend: Path, port: int, show_browser: bool) -> int:
    import uvicorn
    from .api import create_app
    from .storage import DB_SCHEMA_VERSION, LeadStore

    app = mount_frontend(create_app(), frontend)
    app.state.desktop_mode = True
    paths = installation_paths()
    paths.logs.mkdir(parents=True, exist_ok=True)
    log = logging.getLogger("leadflow.launcher")
    log.setLevel(logging.INFO)
    log.propagate = False
    handler = RotatingFileHandler(paths.logs / "desktop.log", maxBytes=512_000, backupCount=2, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.addHandler(handler)
    stop = threading.Event()
    try:
        config = runtime_config(paths)
        database = Path(Settings.load().db_path).resolve()
        try:
            database = activate_pending_data(paths, database, max_schema=DB_SCHEMA_VERSION)
        except (InstallationError, OSError, sqlite3.Error) as exc:
            message = str(exc) if isinstance(exc, InstallationError) else "A cópia de dados não pôde ser ativada."
            app.state.data_change_error = message
            log.warning("Operação pendente de dados falhou.")
        Settings.desktop_database = database
        try:
            if database.is_file() and database.stat().st_size > 0:
                metadata = sqlite_metadata(database)
                if metadata["schema"] > DB_SCHEMA_VERSION:
                    raise InstallationError("Este banco pertence a uma versão mais recente do LeadFlow.")
                if metadata["schema"] < DB_SCHEMA_VERSION:
                    create_backup(paths, database, prefix="leadflow-pre-migracao")
                    log.info("Cópia pré-migração criada.")
            elif config.get("database") and not os.environ.get("LEADFLOW_DB", "").strip():
                raise InstallationError("A base selecionada está indisponível. Confira o caminho ou restaure um backup.")
            with closing(LeadStore(str(database))):
                pass
        except (InstallationError, OSError, sqlite3.Error) as exc:
            app.state.database_error = str(exc) if isinstance(exc, InstallationError) else "Não foi possível abrir o SQLite. Confira o caminho e as permissões ou restaure um backup."
            print(app.state.database_error, file=sys.stderr)
            log.warning("Verificação do banco falhou. Painel de configuração disponível.")

        url = f"http://127.0.0.1:{port}"
        if show_browser:
            threading.Thread(target=_open_when_ready, args=(url, stop), daemon=True).start()
        print(f"LeadFlow: {url}/ — Ctrl+C para encerrar.")
        print(f"Banco ativo: {database}")
        log.info("Servidor local iniciado na porta %d.", port)
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, access_log=False, log_level="info", timeout_graceful_shutdown=5))
        try:
            server.run(sockets=[listener])
        except KeyboardInterrupt:
            pass
        return 0
    finally:
        stop.set()
        app.state.run_manager.shutdown()
        Settings.desktop_database = None
        log.info("Servidor local encerrado.")
        log.removeHandler(handler)
        handler.close()


def frontend_directory() -> Path:
    bundle_root = getattr(sys, "_MEIPASS", None) if getattr(sys, "frozen", False) else None
    root = Path(bundle_root) if bundle_root else Path(__file__).resolve().parent.parent
    return root / "frontend" / "dist"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LeadFlow — modo local integrado")
    parser.add_argument("--version", action="version", version=f"LeadFlow {__version__}")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--diagnose", action="store_true", help="Exibe um diagnóstico local sem iniciar o servidor.")
    args = parser.parse_args(argv)
    if not 1024 <= args.port <= 65535:
        parser.error("--port deve estar entre 1024 e 65535")

    frontend = frontend_directory()
    if not getattr(sys, "frozen", False):
        os.chdir(frontend.parent.parent)
    try:
        if args.diagnose:
            return _diagnose(frontend, args.port)
        try:
            listener = _bind(args.port)
        except OSError:
            print(f"Porta {args.port} ocupada. Feche a API anterior ou use --port 8766.", file=sys.stderr)
            return 2
        with closing(listener), desktop_lock(installation_paths()):
            return _start_server(listener, frontend, args.port, not args.no_browser)
    except ImportError:
        print(f'API indisponível em {sys.executable}. Instale com python -m pip install -e ".[api]".', file=sys.stderr)
    except (InstallationError, FileNotFoundError) as exc:
        print(str(exc), file=sys.stderr)
    except OSError:
        print("Não foi possível acessar a pasta do LeadFlow. Confira as permissões com --diagnose.", file=sys.stderr)
    return 2


if __name__ == '__main__':
    raise SystemExit(main())
