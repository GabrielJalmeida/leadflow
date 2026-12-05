"""One local worker, with SQLite claims independent of process lifetime."""
from contextlib import closing
import json
import logging
from pathlib import Path
import threading
from time import monotonic

from ..config import Settings
from .model import GeminiGateway, ModelFailure, SimulationGateway, render
from .store import TaskStore

log = logging.getLogger(__name__)


class AutomationWorker:
    def __init__(self, gateway_factory=None):
        self.gateway_factory = gateway_factory or (
            lambda mode, settings: SimulationGateway() if mode == "simulation" else GeminiGateway(settings.gemini_api_key))
        self.stop = threading.Event()
        self.thread = None

    def run_once(self, settings):
        with closing(TaskStore(settings.db_path)) as store:
            claim = store.claim(settings.gemini_model, bool(settings.gemini_api_key), settings.llm_call_cap)
        if not claim:
            return False
        done = threading.Event()
        def pulse():
            while not done.wait(20):
                try:
                    with closing(TaskStore(settings.db_path)) as store:
                        if not store.heartbeat(claim["id"], claim["claim_token"]):
                            return
                except Exception:
                    return
        heartbeat = threading.Thread(target=pulse, daemon=True)
        heartbeat.start()
        started = monotonic()
        result, usage, error, retry = None, None, None, False
        try:
            facts = json.loads(claim["input_json"])
            usage = self.gateway_factory(claim["mode"], settings).generate(facts, claim["model"])
            result = render(facts, usage)
        except ModelFailure as exc:
            error, retry = exc.code, exc.retryable
        except Exception:
            error = "internal"
        finally:
            done.set()
            heartbeat.join(timeout=1)
        with closing(TaskStore(settings.db_path)) as store:
            store.finish(claim, result, usage, int((monotonic()-started)*1000), error, retry)
        return True

    def start(self, ready=lambda: True):
        if self.thread and self.thread.is_alive():
            return
        self.stop.clear()
        def loop():
            while not self.stop.is_set():
                try:
                    if ready():
                        settings = Settings.load()
                        if Path(settings.db_path).is_file():
                            self.run_once(settings)
                except Exception:
                    # Avoid raw provider/database error dumps or credential data.
                    log.warning("Autopilot: ciclo interrompido; tentará novamente.")
                self.stop.wait(1)
        self.thread = threading.Thread(target=loop, daemon=True, name="leadflow-autopilot")
        self.thread.start()

    def shutdown(self):
        self.stop.set()
        if self.thread:
            self.thread.join(timeout=5)
