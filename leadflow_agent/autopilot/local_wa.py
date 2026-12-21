"""Optional loopback sidecar. The browser never receives the private bearer."""

import http.client
import json
import os
from pathlib import Path
import secrets
import re
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from ..local_installation import installation_paths, _atomic_write
from ..setup_api import local_access
from .api import access
from .store import TaskConflict, stamp
from ..config import Settings
import logging
from . import managed_sites, local_sales, web_greetings, local_voice, attention, preview_hosting, preview_quality
from .local_queue import LocalQueue, hours, INVITE


def folder():
    root = (
        Path(sys._MEIPASS)
        if getattr(sys, "frozen", False)
        else Path(__file__).resolve().parents[2]
    )
    return root / "whatsapp-connector"


_SESSION_PREF_LOCK = threading.RLock()


def session_preferences():
    try:
        value = json.loads((installation_paths().root / "local-channel.json").read_text())
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def save_session_preferences(**changes):
    with _SESSION_PREF_LOCK:
        state = session_preferences()
        state.update(changes)
        _atomic_write(installation_paths().root / "local-channel.json", json.dumps(state).encode())


def profile_root():
    name = session_preferences().get("profile", "")
    if not isinstance(name, str) or not re.fullmatch(r"whatsapp-local-recovery-[0-9a-f]{16}", name):
        name = "whatsapp-local"
    return installation_paths().root / name


def database_id():
    return str(Path(Settings.load().db_path).resolve())


def can_restore_queue(tasks, owner, preferences):
    uncertain = tasks.conn.execute("SELECT 1 FROM local_messages WHERE state='uncertain' LIMIT 1").fetchone()
    return bool(preferences.get("resume") and preferences.get("owner")==owner
                and preferences.get("database")==database_id() and not uncertain)


def runtime_connector(source):
    """Keep dependencies outside the versioned source or frozen executable."""
    target = installation_paths().root / "connector-runtime"
    target.mkdir(parents=True, exist_ok=True)
    for name in ("index.cjs", "package.json", "package-lock.json"):
        if not (source / name).is_file():
            raise HTTPException(409, "Pacote do conector incompleto.")
        content = (source / name).read_bytes()
        file = target / name
        if not file.exists() or file.read_bytes() != content:
            _atomic_write(file, content)
    return target


def prepare_connector(root):
    node = shutil.which("node")
    options = dict(cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                   stderr=subprocess.DEVNULL, creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    if not root.is_dir() or not (root/"index.cjs").is_file():
        raise HTTPException(409,"Conector ausente. Extraia o pacote completo antes de abrir o LeadFlow.")
    try:
        if not node or subprocess.run([node, "-e", "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)"],timeout=10,**options).returncode:
            raise HTTPException(409,"Instale o Node.js 22 ou superior e reabra o LeadFlow.")
        def ready():
            return subprocess.run([node,"-e","const p=require('./package.json');for(const [n,v] of Object.entries(p.dependencies)){if(require(n+'/package.json').version!==v)process.exit(1);require(n)}"],timeout=20,**options).returncode==0
        if ready():
            return node
        if not (root/"package-lock.json").is_file():
            raise HTTPException(409,"Pacote incompleto. Extraia novamente o ZIP do LeadFlow.")
        npm=shutil.which("npm.cmd" if os.name=="nt" else "npm")
        if not npm:
            raise HTTPException(409,"Reinstale o Node.js com npm e reinicie o LeadFlow.")
        result=subprocess.run([npm,"ci","--ignore-scripts","--omit=optional","--no-fund","--no-audit"],timeout=180,**options)
        if result.returncode or not ready():
            raise HTTPException(409,"Não consegui preparar o conector. Confira a internet e a permissão de escrita na pasta do LeadFlow. Tente novamente.")
        return node
    except subprocess.TimeoutExpired:
        raise HTTPException(409,"A instalação demorou demais. Confira a conexão e tente novamente.") from None


class Bridge:
    def __init__(self):
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.paused = True
        self.token = ""
        self.process = None
        self.view = dict(state="off", qr="", owner="")
        self.pending = None
        self.worker = None
        self.production_worker = None
        self.reason = ""
        self.restore_thread = None
        self.shutdown_requested = threading.Event()
        self.persistent = False
        self.last_owner = ""
        self.retries = 0

    def call(self, path, data=None):
        client = http.client.HTTPConnection(
            "127.0.0.1", self.port, timeout=35 if path in {"send","render-preview"} else 4
        )
        try:
            client.request(
                "GET" if data is None else "POST",
                "/" + path,
                json.dumps(data) if data is not None else None,
                {
                    "Authorization": "Bearer " + self.token,
                    "Content-Type": "application/json",
                },
            )
            res = client.getresponse()
            if res.status == 422 and path == "send":
                try:
                    code = json.loads(res.read(4096)).get("reason")
                except (ValueError, AttributeError):
                    code = None
                return {"unreachable": True, "reason":code if code in {"not_registered","identity_mismatch","lookup_failed"} else "identity_mismatch"}
            if res.status == 409 and path == "send":
                return {"cancelled": True}
            if res.status != 200:
                raise OSError()
            return json.loads(res.read(5500000 if path=="render-preview" else 100000))
        finally:
            client.close()

    def startup_error(self, reason):
        self.paused = True
        self.reason = reason
        self.view = dict(state="error", owner="", qr="")

    def restore(self, port):
        self.shutdown_requested.clear()

        def launch():
            # Even probing the legacy Chromium profile can raise WinError 5.
            # All profile access happens outside the ASGI startup path.
            try:
                pref = session_preferences()
                if pref.get("connect") is False:
                    return
                session = profile_root() / "session"
                if not (pref.get("connect") or session.is_dir()):
                    return
                if not self.shutdown_requested.is_set():
                    self.start(port, persistent=True)
            except PermissionError:
                if not self.shutdown_requested.is_set() and not self.process:
                    self.startup_error("session_access")
            except Exception:
                if not self.shutdown_requested.is_set() and not self.process:
                    self.startup_error(self.reason or "setup")

        self.restore_thread = threading.Thread(target=launch, daemon=True)
        try:
            self.restore_thread.start()
        except RuntimeError:
            self.startup_error("setup")

    def start(self, port, *, persistent=False, retry=False):
        with self.lock:
            if self.process:
                if self.view["state"] != "error":
                    return
                self._close_locked()
            if self.shutdown_requested.is_set():
                return
            if not retry:
                self.retries = 0
            self.persistent = persistent
            self.reason = ""
            self.view = dict(state="starting", qr="", owner="")
            try:
                session = profile_root()
                # Surface denied access before launching Chromium or preparing npm.
                (session / "session").is_dir()
                root = runtime_connector(folder()) if persistent else folder()
                node = prepare_connector(root)
                if self.shutdown_requested.is_set():
                    return
                session.mkdir(mode=0o700, parents=True, exist_ok=True)
                if persistent:
                    save_session_preferences(connect=True)
            except PermissionError:
                self.startup_error("session_access")
                raise
            except Exception:
                self.startup_error("setup")
                raise
            self.last_owner = ""
            self.token = secrets.token_urlsafe(32)
            self.paused = True
            self.view = dict(state="starting", qr="", owner="")
            env = {
                k: v
                for k, v in os.environ.items()
                if k.upper()
                in {
                    "PATH",
                    "SYSTEMROOT",
                    "WINDIR",
                    "TEMP",
                    "TMP",
                    "HOME",
                    "USERPROFILE",
                    "APPDATA",
                    "LOCALAPPDATA",
                    "PROGRAMFILES",
                    "PROGRAMFILES(X86)",
                    "SYSTEMDRIVE",
                    "LANG",
                    "DISPLAY",
                    "XDG_RUNTIME_DIR",
                }
            }
            self.process = subprocess.Popen(
                [node, "index.cjs"],
                cwd=root,
                env=env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            self.stop = threading.Event()
            self.worker = threading.Thread(
                target=self.run, args=(port, session), daemon=True
            )
            self.worker.start()

    def close(self, *, manual=False, shutdown=False):
        if manual:
            save_session_preferences(connect=False, resume=False)
        self.shutdown_requested.set()
        with self.lock:
            self._close_locked()
        if not shutdown:
            self.shutdown_requested.clear()

    def _close_locked(self):
        self.paused = True
        if self.process:
            self.stop.set()
            self.token = ""
            try:
                self.process.stdin.close()
            except OSError:
                pass
            try:
                self.process.wait(timeout=6)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
            if self.worker:
                self.worker.join(timeout=40)
            self.process.stdout.close()
            self.process = None
        self.view = dict(state="off", qr="", owner="")
        self.reason = ""

    def pause(self):
        self.paused = True
        if self.persistent:
            save_session_preferences(resume=False)

    def resume(self):
        if self.persistent:
            save_session_preferences(resume=True, connect=True,
                                     database=database_id(), owner=self.view["owner"])
        self.paused = False

    def run(self, port, session):
        p = self.process
        try:
            p.stdin.write(
                (
                    json.dumps(dict(callback=port, dir=str(session), token=self.token))
                    + "\n"
                ).encode()
            )
            p.stdin.flush()
            startup_deadline = threading.Timer(30, lambda: p.kill() if p.poll() is None else None)
            startup_deadline.daemon = True
            startup_deadline.start()
            try:
                self.port = int(p.stdout.readline(10))
            finally:
                startup_deadline.cancel()
            with access() as t, t.transaction():
                # Work interrupted before transport can be safely resumed.
                t.conn.execute("""UPDATE local_messages SET state='queued' WHERE state='sending' AND kind='preview'
                    AND id IN (SELECT job FROM local_preview_quality WHERE dispatched=0)""")
                if t.conn.execute(
                    "UPDATE local_messages SET state='uncertain',processed=unixepoch() WHERE state='sending'"
                ).rowcount:
                    t.conn.execute("UPDATE local_guard SET next_at=unixepoch()+180")
                    t.conn.execute("UPDATE local_messages SET state='received' WHERE state='deferred'")
                    t.conn.execute(
                        """UPDATE local_chats SET state='human' WHERE state!='blocked' AND number IN
                        (SELECT number FROM local_messages WHERE state='uncertain')"""
                    )
            misses = 0
            connected_once = False
            reconnect_since = None
            ready_since = None
            while not self.stop.is_set():
                try:
                    view = self.call("status")
                    misses = 0
                except (OSError, http.client.HTTPException, ValueError):
                    misses += 1
                    self.view = dict(state="reconnecting", owner=self.last_owner, qr="")
                    if misses >= 5 or p.poll() is not None:
                        self.reason = "transport"
                        raise OSError("sidecar unavailable")
                    self.stop.wait(2)
                    continue
                if view["state"] == "error":
                    self.reason = view.get("reason", "connection")
                    raise OSError("connection stopped")
                if view["owner"] and self.last_owner and self.last_owner != view["owner"]:
                    self.reason = "account_changed"
                    self.pause()
                    raise OSError("account changed")
                self.view = view
                if view["state"] == "reconnecting":
                    reconnect_since = reconnect_since or time.monotonic()
                    ready_since = None
                    if time.monotonic() - reconnect_since > 45:
                        self.reason = "transport"
                        raise OSError("reconnect timeout")
                if view["state"] == "ready":
                    reconnect_since = None
                    ready_since = ready_since or time.monotonic()
                    if time.monotonic() - ready_since > 60:
                        self.retries = 0
                    self.last_owner = view["owner"]
                    if not connected_once:
                        connected_once = True
                        if self.persistent:
                            state = session_preferences()
                            with access() as t:
                                self.paused = not can_restore_queue(t, self.last_owner, state)
                    try:
                        self.tick(view["owner"])
                        self.reason = ""
                    except Exception:
                        # An individual job or temporary database/API fault must not
                        # destroy the authenticated browser session. Uncertain sends
                        # are recorded by tick and never automatically retried.
                        self.reason = "operation"
                        logging.getLogger(__name__).warning("Falha em etapa do conector local; sessão mantida.")
                if self.stop.wait(2):
                    break
        except Exception:
            self.paused = True
            if not self.reason:
                self.reason = "startup"
            if not self.stop.is_set():
                self.view = dict(state="error", owner=self.last_owner, qr="")
                if self.persistent and self.reason in {"transport","disconnected","startup"} and self.retries < 2:
                    self.retries += 1
                    old_stop = self.stop
                    delay = 10 * self.retries
                    def reconnect():
                        if old_stop.wait(delay):
                            return
                        with self.lock:
                            if self.process is not p or old_stop.is_set() or self.shutdown_requested.is_set():
                                return
                            if session_preferences().get("connect") is not True:
                                return
                            try:
                                self.start(port, persistent=True, retry=True)
                            except Exception:
                                self.reason = "setup"
                                self.view = dict(state="error", owner="", qr="")
                    threading.Thread(target=reconnect, daemon=True).start()

    def prepare_preview(self, q, job, owner, running):
        tasks=q.tasks
        if not running():
            return None
        # Old jobs which already published a different artifact cannot be reused.
        old=tasks.conn.execute("SELECT 1 FROM local_preview_deploys WHERE job=?",(job["id"],)).fetchone()
        qa=tasks.conn.execute("SELECT * FROM local_preview_quality WHERE job=?",(job["id"],)).fetchone()
        if old and not preview_quality.approved_for_delivery(q,qa):
            with tasks.transaction():
                tasks.conn.execute("INSERT OR IGNORE INTO local_preview_quality(job) VALUES(?)",(job["id"],))
            preview_quality.defer(q,job,"rejected","Prévia antiga sem aprovação visual. Solicite uma nova prévia ao agente.",alert=True)
            return
        result=preview_quality.prepare(q,job,lambda html:self.call("render-preview",dict(owner=owner,number=job["number"],job=job["id"],html=html)),running=running)
        if not result:
            return
        url=preview_hosting.publish(q,job,result["html"],running=running)
        if not url:
            deploy=tasks.conn.execute("SELECT state,note FROM local_preview_deploys WHERE job=?",(job["id"],)).fetchone()
            reason=(deploy["note"] if deploy and deploy["note"] else
                    "Aguardando verificação HTTPS" if deploy else "Ative as prévias online e confira credenciais e limite mensal do Netlify")
            failed=bool(deploy and deploy["state"]=="error")
            preview_quality.defer(q,job,"approved",reason,delay=86400 if failed else 20,alert=failed or not deploy)
            return
        approved_image=result["image"]
        job["body"]=local_sales.CAPTION+"\n\nVeja o site demonstrativo: "+url
        with tasks.transaction():
            tasks.conn.execute("UPDATE local_messages SET body=? WHERE id=? AND state='sending'",(job["body"],job["id"]))
        return approved_image

    def produce_in_background(self, owner, job, token, stop):
        # Separate database connection; no message transport in this thread.
        # The session epoch prevents work from a prior connection from sending.
        with access() as tasks:
            q=LocalQueue(tasks,owner)
            running=lambda: self.token==token and self.stop is stop and not stop.is_set() and not self.paused and not tasks.agency_paused()
            try:
                self.prepare_preview(q,job,owner,running)
            except Exception:
                logging.getLogger(__name__).warning("Falha isolada na produção da prévia.")
            finally:
                if self.token==token and self.stop is stop:
                    with tasks.transaction():
                        tasks.conn.execute("UPDATE local_messages SET state='queued' WHERE id=? AND state='sending'",(job["id"],))

    def tick(self, owner):
        with access() as tasks:
            q = LocalQueue(tasks, owner)
            numbers = [
                r[0]
                for r in tasks.conn.execute(
                    "SELECT number FROM local_chats WHERE owner=?", (owner,)
                )
            ]
            self.call(
                "watch",
                dict(
                    owner=owner,
                    numbers=numbers,
                    draft=web_greetings.target(tasks.conn, owner),
                    lab=q.test_watch(),
                ),
            )
            if (
                self.paused
                or tasks.agency_paused()
            ):
                return
            preview_hosting.advance(q,running=lambda: not self.paused and not tasks.agency_paused() and not self.stop.is_set())
            with tasks.transaction():
                commercial_time = hours(datetime.now()) and q.usage()["next"] <= time.time()
                local_sales.schedule(q, commercial_time=commercial_time)
                production_busy=bool(self.production_worker and self.production_worker.is_alive())
                job = q.claim(skip_preview=production_busy)
                if (
                    not job and commercial_time
                    and q.usage()["sent"] + q.usage()["reserved"] < q.usage()["limit"]
                ):
                    local_sales.enroll_permissions(q)
                    job = q.claim(skip_preview=production_busy)
            if not job:
                return
            local_sales.refine(q, job)
            if not q.claim(job["id"]):
                with tasks.transaction():
                    tasks.conn.execute("UPDATE local_messages SET state='queued' WHERE id=? AND state='sending'",(job["id"],))
                return
            approved_image = None
            if job["kind"]=="preview":
                running=lambda: not self.paused and not tasks.agency_paused() and not self.stop.is_set()
                # Runtime production is independent of the transport loop.
                # Already approved and verified content needs no remote work.
                qa=tasks.conn.execute("SELECT * FROM local_preview_quality WHERE job=?",(job["id"],)).fetchone()
                deploy=tasks.conn.execute("SELECT * FROM local_preview_deploys WHERE job=?",(job["id"],)).fetchone()
                ready=preview_quality.approved_for_delivery(q,qa) and deploy and deploy["state"]=="ready" and deploy["digest"]==qa["digest"]
                if not ready and self.worker and self.worker.is_alive():
                    if self.production_worker and self.production_worker.is_alive():
                        with tasks.transaction():
                            tasks.conn.execute("UPDATE local_messages SET state='queued' WHERE id=? AND state='sending'",(job["id"],))
                        return
                    with tasks.transaction():
                        tasks.conn.execute("INSERT OR IGNORE INTO local_preview_quality(job) VALUES(?)",(job["id"],))
                    self.production_worker=threading.Thread(target=self.produce_in_background,
                        args=(owner,dict(job),self.token,self.stop),daemon=True)
                    self.production_worker.start()
                    return
                approved_image=self.prepare_preview(q,job,owner,running)
                if not approved_image:
                    return
            # User preference: audio is transcribed, but every reply is text.
            audio = None
            if job["kind"] in {"reply","assist","initial","follow","test"}:
                # Preserve an explicitly requested identification; never volunteer the owner's name.
                from .agency_skills import owner_requested, neutral_owner
                last=tasks.conn.execute("SELECT body FROM local_messages WHERE number=? AND kind='in' ORDER BY id DESC LIMIT 1",(job["number"],)).fetchone()
                asked=last and owner_requested(last[0])
                if not asked and re.search(r"\bGabriel\b",job["body"],re.I):
                    job["body"]=neutral_owner(job["body"])
                    with tasks.transaction():
                        tasks.conn.execute("UPDATE local_messages SET body=? WHERE id=? AND state='sending'",(job["body"],job["id"]))
            if self.paused or tasks.agency_paused() or self.stop.is_set():
                with tasks.transaction():
                    tasks.conn.execute(
                        "UPDATE local_messages SET state='queued' WHERE id=? AND state='sending'",
                        (job["id"],),
                    )
                return
            if not q.claim(job["id"]):
                with tasks.transaction():
                    tasks.conn.execute("UPDATE local_messages SET state='queued' WHERE id=? AND state='sending'",(job["id"],))
                return
            self.pending = job["id"]
            mid = None
            cancelled = False
            unreachable = False
            unreachable_reason = None
            try:
                if job["number"] not in numbers:
                    self.call(
                        "watch", dict(owner=owner, numbers=numbers + [job["number"]], lab=q.test_watch())
                    )
                result = self.call(
                    "send",
                    dict(
                        owner=owner,
                        number=job["number"],
                        text=job["body"],
                        **({"approved_image":approved_image} if approved_image else {}),
                        job=self.pending,
                    ),
                )
                if result.get("cancelled"):
                    cancelled = True
                    return
                if result.get("unreachable"):
                    unreachable = True
                    unreachable_reason = result.get("reason")
                    return
                mid = result["id"]
                if not mid:
                    raise OSError()
            finally:
                self.pending = None
                with tasks.transaction():
                    if cancelled:
                        tasks.conn.execute(
                            "UPDATE local_messages SET state='queued' WHERE id=? AND state='sending'",
                            (job["id"],),
                        )
                    elif unreachable:
                        q.lookup_failed(job,unreachable_reason)
                    else:
                        q.finish(job, mid)
                        if audio:
                            tasks.conn.execute("UPDATE local_voice_output SET state=? WHERE job=?", ("sent" if mid else "uncertain",job["id"]))


bridge = Bridge()


def guard(request: Request, response: Response):
    local_access(request)
    if not request.client or request.client.host not in {
        "127.0.0.1",
        "::1",
        "testclient",
    }:
        raise HTTPException(403, "Disponível apenas neste computador.")
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/v1/whatsapp/local", dependencies=[Depends(guard)])


class Target(BaseModel):
    number: str = Field(pattern=r"^[0-9]{8,15}$")
    owner: str = Field(pattern=r"^[0-9]{8,15}$")


class Action(Target):
    confirmed: Literal[True]
    key: str = ""
    body: str = ""
    commercial: bool = False
    from_phone: bool = False
    ack_uncertain: bool = False


class VoiceMedia(BaseModel):
    mime: str = Field(max_length=100)
    data: str = Field(max_length=local_voice.MAX_B64)


class Event(Target):
    text: str = Field(max_length=65536)
    at: int = Field(ge=0, lt=100000000000)
    id: str = Field(min_length=1, max_length=500)
    audio: VoiceMedia | None = None


class Permit(Target):
    job: int
    image_sha256: str = ""
    text: str = ""


def internal(request, owner):
    if (
        not bridge.token
        or bridge.view["owner"] != owner
        or not secrets.compare_digest(
            request.headers.get("authorization", "").encode(),
            ("Bearer " + bridge.token).encode(),
        )
    ):
        raise HTTPException(403, "Sessão inválida.")


@router.post("/event")
def event(body: Event, request: Request):
    internal(request, body.owner)
    with access() as t:
        if body.audio is not None:
            local_voice.ingest(t,body.owner,body.number,body.id,body.at,body.audio.model_dump(),paused=bridge.paused)
        else:
            with t.transaction():
                LocalQueue(t, body.owner).receive(body.number, body.text, body.id, body.at)
        enrolled = t.conn.execute(
            "SELECT 1 FROM local_chats WHERE owner=? AND number=?",
            (body.owner, body.number),
        ).fetchone()
        return {"enrolled": bool(enrolled)}


@router.post("/permit")
def permit(body: Permit, request: Request):
    internal(request, body.owner)
    with access() as t, t.transaction():
        q = LocalQueue(t, body.owner)
        job = q.claim(body.job)
        allowed = bool(
            job
            and job["number"] == body.number
            and not bridge.paused
            and bridge.pending == body.job
            and preview_quality.permit(q,job,body.image_sha256,body.text)
        )
        if allowed:
            if job["kind"]=="preview":
                t.conn.execute("UPDATE local_preview_quality SET dispatched=1 WHERE job=?",(job["id"],))
            bridge.pending = None
        return {"allowed": allowed}


@router.get("/signal")
def signal():
    view = bridge.view
    with access() as t:
        owner = view["owner"]
        counts = dict(
            t.conn.execute(
                """SELECT m.state,count(*) FROM local_messages m JOIN local_chats c USING(number)
            WHERE c.owner=? AND c.lead_key IS NOT NULL AND m.state IN ('queued','sending') GROUP BY m.state""",
                (owner,),
            ).fetchall()
        )
        payments = t.conn.execute(
            """SELECT count(*) FROM local_chats c JOIN commercial_orders o USING(lead_key)
            WHERE c.owner=? AND c.state='payment' AND o.payment_state='awaiting_payment'""",
            (owner,),
        ).fetchone()[0]
        human = t.conn.execute(
            "SELECT count(*) FROM local_chats WHERE owner=? AND lead_key IS NOT NULL AND state='human' AND number NOT IN (SELECT number FROM local_sales WHERE phase='assumed')",
            (owner,),
        ).fetchone()[0]
        u = t.leads.contact_usage()
        return dict(
            state=view["state"],
            paused=bridge.paused or t.agency_paused(),
            hours=hours(datetime.now()),
            closed=t.conn.execute(
                "SELECT count(*) FROM local_sales JOIN local_chats USING(number) WHERE owner=? AND lead_key IS NOT NULL AND phase='closed' AND state='human'",
                (owner,),
            ).fetchone()[0],
            payments=payments,
            human=human,
            queued=counts.get("queued", 0),
            sending=counts.get("sending", 0),
            limited=u["sent"] + u["reserved"] >= u["limit"],
            quality_review=t.conn.execute("""SELECT count(*) FROM local_preview_quality v JOIN local_messages m ON m.id=v.job
                JOIN local_chats c USING(number) WHERE c.owner=? AND v.state IN ('pending','reviewing') AND m.state IN ('queued','sending')""",(owner,)).fetchone()[0],
            quality_blocked=t.conn.execute("""SELECT count(*) FROM local_preview_quality v JOIN local_messages m ON m.id=v.job
                JOIN local_chats c USING(number) WHERE c.owner=? AND v.state IN ('blocked','rejected') AND m.state='queued'""",(owner,)).fetchone()[0],
            quality_approved=t.conn.execute("""SELECT count(*) FROM local_preview_quality v JOIN local_messages m ON m.id=v.job
                JOIN local_chats c USING(number) WHERE c.owner=? AND v.state='approved' AND m.state IN ('queued','sending')""",(owner,)).fetchone()[0],
            preview_build=t.conn.execute("""SELECT count(*) FROM local_messages m JOIN local_chats c USING(number)
                WHERE c.owner=? AND m.kind='preview' AND m.state IN ('queued','sending')""",(owner,)).fetchone()[0],
            preview_wait=t.conn.execute("""SELECT count(*) FROM local_preview_deploys p JOIN local_chats c USING(number)
                WHERE c.owner=? AND p.state='checking'""",(owner,)).fetchone()[0],
            preview_error=t.conn.execute("""SELECT count(*) FROM local_preview_deploys p JOIN local_chats c USING(number)
                WHERE c.owner=? AND p.state='error' AND p.created>unixepoch()-86400""",(owner,)).fetchone()[0],
        )


@router.get("/status")
def status(before: int = 0):
    view = bridge.view
    with access() as t:
        q = LocalQueue(t, view["owner"])
        messages = t.conn.execute(
            """SELECT m.*,c.state AS chat,c.owner,v.state AS voice_in,vo.state AS voice_out FROM local_messages m
            JOIN local_chats c ON m.number=c.number
            LEFT JOIN local_voice v ON v.provider_id=m.provider_id
            LEFT JOIN local_voice_output vo ON vo.job=m.id WHERE (?=0 OR m.id<?) AND (?='' OR c.owner=?)
            ORDER BY m.id DESC LIMIT 50""",
            (before, before, q.owner, q.owner),
        )
        return dict(
            **view,
            reason=bridge.reason or view.get("reason",""),
            retries=bridge.retries,
            restore=session_preferences().get("connect") is True,
            paused=bridge.paused,
            globalPause=t.agency_paused(),
            hours=hours(datetime.now()),
            usage=q.usage(),
            invite=INVITE,
            deals=[
                dict(r)
                for r in t.conn.execute(
                    """SELECT l.name,c.number,s.services,s.reason,s.closed_at,s.job FROM local_sales s JOIN local_chats c USING(number) JOIN leads l USING(lead_key)
            WHERE c.owner=? AND s.phase='closed' AND c.state='human' ORDER BY s.closed_at DESC""",
                    (q.owner,),
                )
            ],
            permissions=t.conn.execute(
                "SELECT count(*) FROM local_permissions WHERE owner=? AND expires>unixepoch()",
                (q.owner,),
            ).fetchone()[0],
            hosting=bool(managed_sites.token_value()),
            preview_hosting=preview_hosting.preferences(t.conn),
            previews=[dict(r) for r in t.conn.execute(
                """SELECT p.job,p.number,p.state,p.url,p.note,p.created,coalesce(lm.state,m.state) AS delivery
                   FROM local_preview_deploys p JOIN local_chats c USING(number)
                   JOIN local_messages m ON m.id=p.job LEFT JOIN local_messages lm ON lm.id=p.link_job WHERE c.owner=? ORDER BY p.job DESC LIMIT 30""",(q.owner,))],
            quality=[dict(r) for r in t.conn.execute("""SELECT v.job,v.state,v.attempt,v.score,v.note,v.updated,m.state AS delivery,
                c.number FROM local_preview_quality v JOIN local_messages m ON m.id=v.job JOIN local_chats c USING(number)
                WHERE c.owner=? ORDER BY v.job DESC LIMIT 30""",(q.owner,))],
            recoveries=attention.recoveries(t.conn,q.owner) if q.owner else [],
            lookup_wait=[dict(r) for r in t.conn.execute("""SELECT m.number,l.name,r.attempts,r.next_at,r.reason
                FROM local_lookup_attempts r JOIN local_messages m ON m.id=r.job
                JOIN local_chats c USING(number) LEFT JOIN leads l USING(lead_key)
                WHERE c.owner=? AND m.state='queued' AND c.state='active' ORDER BY r.next_at LIMIT 100""",(q.owner,))],
            voice=local_voice.enabled(t.conn),
            test_session=next((dict(r) for r in t.conn.execute(
                """SELECT c.number,c.state,s.phase,s.reason,
                    (SELECT state FROM local_messages WHERE number=c.number ORDER BY id DESC LIMIT 1) AS last_state
                    FROM local_chats c LEFT JOIN local_sales s USING(number) WHERE c.owner=? AND c.lead_key IS NULL""",(q.owner,))),None),
            sites=[
                dict(r)
                for r in t.conn.execute(
                    """SELECT l.name,s.state,s.note,
                CASE WHEN s.state='verified' THEN 'https://'||s.slug||'.netlify.app/' END AS url,
                o.payment_state FROM managed_sites s JOIN leads l USING(lead_key)
                JOIN local_chats c USING(lead_key) JOIN commercial_orders o USING(lead_key)
                WHERE c.owner=? ORDER BY s.created DESC LIMIT 100""",
                    (q.owner,),
                )
            ],
            messages=[dict(r) for r in messages],
            candidates=list(q.candidates())[:50] if view["state"] == "ready" else [],
        )


class QualityRetry(BaseModel):
    job: int = Field(gt=0)

@router.post("/quality-retry")
def quality_retry(body: QualityRetry):
    with access() as t, t.transaction():
        row=t.conn.execute("""SELECT v.*,m.state AS delivery,m.number,m.body,c.owner,c.state AS conversation_state FROM local_preview_quality v
            JOIN local_messages m ON m.id=v.job JOIN local_chats c USING(number) WHERE v.job=?""",(body.job,)).fetchone()
        if not row or row["owner"]!=bridge.view["owner"] or row["delivery"]!="queued" or row["dispatched"] or row["conversation_state"] not in {"active","test_sales"}:
            raise HTTPException(409,"Esta prévia não pode ser repetida.")
        if t.conn.execute("SELECT 1 FROM local_preview_deploys WHERE job=?",(body.job,)).fetchone():
            raise HTTPException(409,"Já houve tentativa de publicação. Confira o Netlify e solicite uma nova prévia.")
        if row["state"]=="approved":
            t.conn.execute("UPDATE local_preview_quality SET retry_at=0 WHERE job=?",(body.job,))
        elif row["state"] in {"rejected","blocked","pending"}:
            t.conn.execute("UPDATE local_messages SET state='cancelled' WHERE id=?",(body.job,))
            LocalQueue(t,row["owner"]).put(row["number"],"preview",row["body"])
            new_job=t.conn.execute("SELECT last_insert_rowid()").fetchone()[0]
            t.conn.execute("INSERT INTO local_preview_quality(job) VALUES(?)",(new_job,))
            # Explicit lineage; do not copy approvals or count this as an attempt.
            t.conn.execute("INSERT INTO local_preview_reviews(job,attempt,verdict,evidence) VALUES(?,0,'context',?)",
                           (new_job,json.dumps({"retry_of":body.job})))
        else:
            raise HTTPException(409,"Revisão em andamento.")
        return {"ok":True}

class VoicePreference(BaseModel):
    enabled: bool

@router.post("/voice")
def voice_preference(body: VoicePreference):
    from . import wa_agent
    with access() as t, t.transaction():
        wa_agent.write_value(t.conn,"voice",body.enabled)
    return {"enabled":body.enabled}


@router.post("/hosting")
async def hosting(request: Request):
    from starlette.concurrency import run_in_threadpool

    try:
        data = await request.json()
        if data.get("confirmed") is not True:
            raise ValueError()
        await run_in_threadpool(managed_sites.configure, data["token"].strip())
        if data.get("enable_previews") is True:
            with access() as t, t.transaction():
                preview_hosting.configure(t.conn,True,10)
    except Exception:
        raise HTTPException(
            409, "Confira o token Netlify, o acesso à internet e o cofre do Windows."
        ) from None
    return {"configured": True}


class PreviewHostingPreference(BaseModel):
    enabled: bool
    limit: int = Field(default=10, ge=1, le=20)

@router.post("/preview-hosting")
def preview_hosting_preference(body: PreviewHostingPreference):
    if body.enabled and not managed_sites.token_value():
        raise HTTPException(409,"Conecte a conta Netlify primeiro.")
    with access() as t, t.transaction():
        preview_hosting.configure(t.conn,body.enabled,body.limit)
        return preview_hosting.preferences(t.conn)


@router.post("/start")
def start(request: Request):
    server = request.scope.get("server")
    if not server or not server[1] or server[0] != "127.0.0.1":
        raise HTTPException(409, "Inicie pelo aplicativo desktop.")
    try:
        bridge.shutdown_requested.clear()
        bridge.start(server[1], persistent=bool(getattr(request.app.state, "desktop_mode", False)))
    except PermissionError:
        bridge.startup_error("session_access")
        raise HTTPException(503, "O Windows negou acesso ao perfil local do WhatsApp. Feche a versão anterior e restaure a sessão. Se persistir, reinicie o PC. Nenhum dado foi apagado.") from None
    except OSError:
        bridge.startup_error("setup")
        raise HTTPException(
            503, "Confira a instalação do Node e as permissões da pasta local."
        ) from None
    return {}


class ProfileRecovery(BaseModel):
    confirmed: Literal[True]


@router.post("/recover-profile")
def recover_profile(body: ProfileRecovery, request: Request):
    server = request.scope.get("server")
    if not getattr(request.app.state, "desktop_mode", False) or not server or not server[1] or server[0] != "127.0.0.1":
        raise HTTPException(409, "Disponível apenas no aplicativo desktop.")
    with bridge.lock:
        if bridge.reason != "session_access" or bridge.view["state"] != "error":
            raise HTTPException(409, "Restaure a conexão existente primeiro.")
        try:
            bridge._close_locked()
            # Explicitly choose a separate profile. Never delete or chmod the old one.
            save_session_preferences(profile="whatsapp-local-recovery-" + secrets.token_hex(8),
                                     connect=True, resume=False)
            bridge.shutdown_requested.clear()
            bridge.start(server[1], persistent=True)
        except OSError:
            bridge.startup_error("session_access")
            raise HTTPException(503, "O Windows não permitiu criar o novo perfil. Confira as permissões da pasta de dados.") from None
    return {}


@router.post("/close")
def close():
    bridge.close(manual=True)
    return {}


@router.post("/pause")
def pause():
    bridge.pause()
    return {}


@router.post("/resume")
def resume():
    with access() as t:
        if bridge.view["state"] != "ready" or t.agency_paused():
            raise HTTPException(
                409, "Conecte o número e confira a pausa geral da agência."
            )
        bridge.resume()
    return {}


class Permission(BaseModel):
    number: str = Field(pattern=r"^[1-9][0-9]{9,14}$")
    proof: str = Field(min_length=5, max_length=180)


class Batch(BaseModel):
    owner: str
    confirmed: Literal[True]
    entries: list[Permission] = Field(min_length=1, max_length=500)


@router.post("/permissions")
def permissions(batch: Batch):
    if bridge.view["state"] != "ready" or batch.owner != bridge.view["owner"]:
        raise HTTPException(409, "Reconecte o número de origem.")
    with access() as t, t.transaction():
        for item in batch.entries:
            if len(item.proof.strip()) < 5:
                raise HTTPException(422, "Informe a referência do aceite.")
            t.conn.execute(
                "INSERT OR REPLACE INTO local_permissions VALUES(?,?,?,unixepoch()+2592000)",
                (batch.owner, item.number, item.proof.strip()),
            )
    return {"saved": len(batch.entries)}


@router.get("/attention")
def attention_list():
    with access() as t, t.transaction():
        return attention.pending(t.conn)


class AttentionAck(Target):
    id: int = Field(gt=0)


@router.post("/attention/ack")
def attention_ack(target: AttentionAck):
    with access() as t, t.transaction():
        t.conn.execute("""UPDATE local_attention SET acknowledged=unixepoch() WHERE id=? AND number=?
            AND EXISTS(SELECT 1 FROM local_chats WHERE number=? AND owner=?)""",
            (target.id,target.number,target.number,target.owner))
    return {"ok":True}


class ReturnAttention(AttentionAck):
    confirmed: Literal[True]
    mode: Literal["manual_contact","retry_initial"] = "manual_contact"

@router.post("/attention/return")
def return_attention(target: ReturnAttention):
    if bridge.view["state"]!="ready" or bridge.view["owner"]!=target.owner:
        raise HTTPException(409,"Conecte a mesma conta do WhatsApp.")
    with access() as t,t.transaction():
        q=LocalQueue(t,target.owner)
        row=next((r for r in attention.recoveries(t.conn,target.owner) if r["id"]==target.id and r["number"]==target.number),None)
        if not row:
            raise HTTPException(409,"A conversa não pode ser retomada por este alerta.")
        chat=t.conn.execute("SELECT * FROM local_chats WHERE number=?",(target.number,)).fetchone()
        order=q.ops.row(chat["lead_key"])
        if order["permission_reference"].startswith("Registro externo · ") and not t.conn.execute(
            "SELECT 1 FROM local_permissions WHERE owner=? AND number=? AND expires>unixepoch()",(target.owner,target.number)).fetchone():
            raise HTTPException(409,"A autorização externa expirou ou foi retirada.")
        if target.mode=="retry_initial" and (row["message_kind"]!="initial" or order["contact_state"]!="approved"):
            raise HTTPException(409,"Só o primeiro contato comprovadamente não enviado pode ser tentado novamente.")
        t.conn.execute("UPDATE local_chats SET state='active' WHERE number=?",(target.number,))
        active=t.conn.execute("SELECT * FROM local_chats WHERE number=?",(target.number,)).fetchone()
        if not q.valid(active):
            raise HTTPException(409,"O número, a autorização ou o estado do lead mudou. Confira antes de retomar.")
        now=stamp(t.clock())
        if target.mode=="retry_initial":
            job=int(t.conn.execute("SELECT source FROM local_attention WHERE id=?",(target.id,)).fetchone()[0])
            if t.conn.execute("SELECT 1 FROM local_messages WHERE number=? AND kind='initial' AND state='sent'",(target.number,)).fetchone():
                raise HTTPException(409,"Já existe saudação enviada.")
            t.conn.execute("UPDATE local_messages SET state='queued',processed=NULL WHERE id=?",(job,))
            t.conn.execute("DELETE FROM local_lookup_attempts WHERE job=?",(job,))
        elif order["contact_state"]=="approved":
            # Explicit operator confirmation of a real manual send; do not invent
            # a provider receipt or replay the previously cancelled message.
            t.conn.execute("UPDATE commercial_orders SET contact_state='contacted',revision=revision+1,updated_at=? WHERE lead_key=?",(now,chat["lead_key"]))
            q.ops._record_contact(t.leads.get_lead(chat["lead_key"]),"contact","whatsapp","sent",now,"contacted")
        if target.mode=="manual_contact":
            t.conn.execute("UPDATE local_sales SET phase='talk' WHERE number=? AND phase='render'",(target.number,))
        q.ops.record_event(chat["lead_key"],"local_recovered",{"mode":target.mode,"alert":target.id},now)
        t.conn.execute("UPDATE local_attention SET acknowledged=unixepoch() WHERE id=?",(target.id,))
    return {"ok":True}

@router.get("/closings")
def closings():
    """Pending local handoffs survive browser and QR session restarts."""
    with access() as t:
        return [
            dict(row)
            for row in t.conn.execute(
                """SELECT l.name,c.number,c.owner,s.closed_at,s.reason,s.services,s.job
            FROM local_sales s JOIN local_chats c USING(number) JOIN leads l USING(lead_key)
            WHERE s.phase='closed' AND c.state='human' ORDER BY s.closed_at,c.number"""
            )
        ]


@router.post("/assumed")
def assumed(target: Target):
    with access() as t, t.transaction():
        t.conn.execute(
            """UPDATE local_sales SET phase='assumed' WHERE number=? AND phase='closed'
            AND EXISTS(SELECT 1 FROM local_chats WHERE number=? AND owner=?)""",
            (target.number, target.number, target.owner),
        )
        t.conn.execute("""UPDATE local_attention SET acknowledged=unixepoch() WHERE number=? AND kind='purchase'
            AND EXISTS(SELECT 1 FROM local_chats WHERE number=? AND owner=?)""",(target.number,target.number,target.owner))
    return {"ok": True}


@router.post("/revoke")
def revoke(target: Target):
    if bridge.view["owner"] != target.owner:
        raise HTTPException(409, "Confira o número de origem.")
    with access() as t, t.transaction():
        removed = t.conn.execute(
            "DELETE FROM local_permissions WHERE owner=? AND number=?",
            (target.owner, target.number),
        ).rowcount
        if removed:
            LocalQueue(t, target.owner).stop(target.number)
    return {"removed": bool(removed)}


class WebAction(BaseModel):
    command: Literal["tick", "enable", "disable", "skip", "retry", "sent"] = "tick"
    key: str = ""


def last_triage(db):
    cycle = db.execute("""SELECT c.id, m.spec, m.state FROM agency_cycles c
        JOIN agency_missions m ON m.id=c.mission_id
        WHERE c.state='done' ORDER BY c.id DESC LIMIT 1""").fetchone()
    if not cycle:
        return ""
    import json
    spec = json.loads(cycle[1])
    counts = {}
    for (reason,) in db.execute("SELECT explanation FROM agency_candidates WHERE cycle_id=?", (cycle[0],)):
        label = reason if not spec.get("auto_queue") else reason.split(" · ")[-1]
        if not spec.get("auto_queue"):
            label = "fila automática desativada"
        counts[label] = counts.get(label, 0) + 1
    parts = ["Última busca concluída", "com Gemini" if spec.get("ai") else "sem Gemini"]
    if cycle[2] != "active":
        parts.append("busca inativa")
    parts.extend(f"{n} × {label}" for label, n in counts.items())
    if not counts:
        parts.append("nenhuma nova avaliação registrada")
    return " · ".join(parts)


@router.post("/web-draft")
def web_draft(body: WebAction, request: Request):
    if not getattr(request.app.state, "web_drafts", False):
        return {"available": False}
    owner = bridge.view["owner"] if bridge.view["state"] == "ready" else ""
    with access() as tasks:
        if body.command == "sent":
            if not body.key or not web_greetings.confirm(tasks, body.key):
                raise HTTPException(409, "Esta conversa já saiu da fila.")
        q = LocalQueue(tasks, owner)
        waiting = tasks.conn.execute("SELECT count(*) FROM local_messages m JOIN local_chats c USING(number) WHERE m.state='queued' AND c.owner=?", (owner,)).fetchone()[0]
        latest = tasks.conn.execute("""SELECT l.name,m.state,
            (SELECT e.kind FROM commercial_order_events e WHERE e.lead_key=c.lead_key
                ORDER BY e.id DESC LIMIT 1) AS event
            FROM local_messages m JOIN local_chats c USING(number) JOIN leads l ON l.lead_key=c.lead_key
            WHERE m.kind='initial' AND c.owner=? ORDER BY m.id DESC LIMIT 1""", (owner,)).fetchone()
        return dict(
            available=True,
            recentInitial=dict(latest) if latest else None,
            candidates=sum(1 for _ in q.candidates()),
            waiting=waiting,
            nextAt=q.usage()["next"],
            usage=q.usage(),
            globalPause=tasks.agency_paused(),
            base=Path(tasks.conn.execute("PRAGMA database_list").fetchone()[2]).name,
            localState=bridge.view["state"],
            triage=last_triage(tasks.conn),
            connected=bool(owner),
            paused=bridge.paused,
            hours=hours(datetime.now()),
            **web_greetings.tick(q, body.command, body.key),
        )


class ApprovedGreeting(Target):
    lead_key: str
    name: str
    body: str = Field(min_length=1, max_length=4000)
    confirmed: Literal[True]


@router.post("/approve-greeting")
def approve_greeting(body: ApprovedGreeting, request: Request):
    if not getattr(request.app.state, "web_drafts", False):
        raise HTTPException(403, "Disponível no desktop.")
    if (
        bridge.view["state"] != "ready"
        or bridge.view["owner"] != body.owner
        or bridge.paused
    ):
        raise HTTPException(409, "Conecte a conta correta e retome a fila local.")
    with access() as tasks:
        opened = web_greetings.approve(LocalQueue(tasks, body.owner), body)
    return {"opened": opened, "queued": True}


class WebReceipt(Target):
    digest: str = Field(pattern="^[0-9a-f]{64}$")
    id: str = Field(min_length=1, max_length=500)
    at: int


@router.post("/web-receipt")
def receipt(body: WebReceipt, request: Request):
    internal(request, body.owner)
    with access() as tasks:
        try:
            return {
                "accepted": web_greetings.confirm(
                    tasks,
                    "",
                    owner=body.owner,
                    number=body.number,
                    digest=body.digest,
                    mid=body.id,
                    at=body.at,
                )
            }
        except TaskConflict:
            return {"accepted": False}


@router.post("/{operation}")
def queue(operation: Literal["authorize", "test", "takeover"], body: Action):
    if body.owner != bridge.view["owner"] or bridge.view["state"] != "ready":
        raise HTTPException(409, "Confira a conta conectada.")
    with access() as t, t.transaction():
        q = LocalQueue(t, body.owner)
        if operation == "authorize":
            q.authorize(body.key, body.number, body.body)
        elif operation == "test":
            if bridge.paused or t.agency_paused():
                raise HTTPException(409,"Retome os agentes e a fila local antes de testar.")
            q.test(body.number,commercial=body.commercial,from_phone=body.from_phone,ack_uncertain=body.ack_uncertain)
        else:
            q.stop(body.number)
    return {}
