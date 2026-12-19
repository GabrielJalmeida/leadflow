"""Temporary Cloudflare URL for a dedicated, callback-only ASGI server."""
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import threading
import time

from fastapi import FastAPI, HTTPException
import uvicorn


def executable():
    if os.name != "nt":
        return shutil.which("cloudflared")
    # Do not resolve executables from the current project directory.
    paths = [Path(os.environ[name]) / "cloudflared" / "cloudflared.exe"
             for name in ("ProgramFiles", "ProgramFiles(x86)") if name in os.environ]
    paths += [Path(folder) / "cloudflared.exe" for folder in os.get_exec_path() if Path(folder).is_absolute()]
    return next((str(path) for path in paths if path.is_file()), None)


class CallbackTunnel:
    def __init__(self):
        self.lock = threading.RLock()
        self.process = self.server = self.thread = None
        self.url = ""
        self.error = ""

    def status(self):
        with self.lock:
            if self.process and (self.process.poll() is not None or not self.thread.is_alive()):
                self.stop()
                self.error = "O túnel foi interrompido. Abra outro e atualize a URL na Meta."
            return {"installed": bool(executable()), "running": bool(self.process),
                    "url": self.url, "error": self.error}

    def start(self, challenge, receive):
        with self.lock:
            if self.status()["running"]:
                return self.status()
            binary = executable()
            if not binary:
                raise HTTPException(409, "Instale o cloudflared e reabra o LeadFlow.")
            self.error = ""
            app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None, redirect_slashes=False)
            app.get("/webhooks/whatsapp")(challenge)
            app.post("/webhooks/whatsapp")(receive)
            listener = socket.socket()
            try:
                listener.bind(("127.0.0.1", 0))
                port = listener.getsockname()[1]
                self.server = uvicorn.Server(uvicorn.Config(app, access_log=False, log_config=None,
                    proxy_headers=False, ws="none", lifespan="off", timeout_graceful_shutdown=2))
                self.thread = threading.Thread(target=self.server.run, kwargs={"sockets": [listener]}, daemon=True)
                self.thread.start()
                for _ in range(100):
                    if self.server.started:
                        break
                    time.sleep(.02)
                if not self.server.started:
                    raise OSError()
                self.process = subprocess.Popen(
                    [binary, "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{port}"],
                    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    env={k: v for k, v in os.environ.items() if k.upper() in {
                        "PATH", "SYSTEMROOT", "WINDIR", "USERPROFILE", "TEMP", "TMP", "HOME", "LOCALAPPDATA", "APPDATA"}})
            except OSError:
                self.stop()
                listener.close()
                raise HTTPException(503, "Não foi possível iniciar a conexão temporária.") from None
            threading.Thread(target=self._watch, args=(self.process,), daemon=True).start()
            return self.status()

    def _watch(self, process):
        def timeout():
            with self.lock:
                if self.process is process and not self.url:
                    self.stop()
                    self.error = "A Cloudflare não retornou uma URL. Confira sua rede ou use um domínio fixo."
        timer = threading.Timer(40, timeout)
        timer.daemon = True
        timer.start()
        with process.stdout as stream:
            for line in stream:
                match = re.search(rb"https://[a-z0-9-]+\.trycloudflare\.com\b", line)
                if match:
                    with self.lock:
                        if self.process is process:
                            self.url = match[0].decode("ascii") + "/webhooks/whatsapp"
                    timer.cancel()
        timer.cancel()

    def stop(self):
        with self.lock:
            if self.process and self.process.poll() is None:
                self.process.terminate()
                try:
                    self.process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                    self.process.wait()
            if self.server:
                self.server.should_exit = True
            if self.thread:
                self.thread.join(timeout=3)
            self.process = self.server = self.thread = None
            self.url = self.error = ""


tunnel = CallbackTunnel()
