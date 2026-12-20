"""Local campaign coordinator. Only the existing WhatsApp worker may send replies."""
from contextlib import closing
from datetime import datetime
from hashlib import sha256
import json
import logging
from pathlib import Path
import threading
from typing import Literal, Annotated

from pydantic import BaseModel, ConfigDict, Field

from ..config import Settings
from ..contact import DEFAULT_CONTACT_TEMPLATE, render_contact_template, resolve_contact_route
from ..errors import classify_error
from ..search_service import (SearchBudgets, SearchFeatures, SearchRequest,
                              execute_search, validate_search_request)
from .calendar_service import schedule_info, budget, reserve
from .production import ProductionStore
from .production_files import InvalidArtifact, validate_artifact
from .prospecting import ProspectingStore
from .site_spec import SiteSpecStore
from .store import TaskConflict, TaskMissing, TaskStore, encode, stamp


class Mission(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    segment: str = Field(min_length=1, max_length=120)
    city: str = Field(min_length=1, max_length=120)
    state: str = Field(default="", pattern=r"^([A-Z]{2})?$")
    target: int = Field(ge=1, le=100)
    calls: int = Field(ge=1, le=50)
    provider: Literal["tavily", "brave"]
    hour: int | None = Field(default=None, ge=0, le=23)
    days: list[Annotated[int, Field(ge=0, le=6)]] = Field(default_factory=lambda:list(range(7)), min_length=1,max_length=7)
    offset: int | None = Field(default=None, ge=-12, le=14)
    ai: bool = False
    instagram: bool = False
    no_site: bool = True
    preview: bool = False
    auto_queue: bool = False
    min_score: int = Field(default=20, ge=0, le=100)

    def llm_budget(self):
        return max(10, self.calls // 2 + (min(8, self.calls // 5) if self.calls > 20 else 0))

    def request(self, settings):
        if not getattr(settings, self.provider + "_api_key"):
            raise TaskConflict(f"Configure {self.provider.title()} em Instalação e backup.")
        if self.ai and not settings.gemini_api_key:
            raise TaskConflict("Configure o Gemini ou desmarque a investigação com IA.")
        qualified_goal = self.target if self.auto_queue and self.no_site else None
        # Separate discovery volume from the requested number of qualified leads.
        # Keep the user-selected search ceiling and reserve the matching Gemini budget.
        discovery = min(8 if self.calls > 20 else 4, max(1, self.calls // 3)) if qualified_goal and self.ai else (
            max(1, self.calls // 3) if self.ai else min(20, self.calls))
        return validate_search_request(SearchRequest(
            segment=self.segment, city=self.city, state=self.state,
            limit=min(100, self.target * 3) if qualified_goal else self.target,
            agency_qualification_target=qualified_goal,
            provider=self.provider, no_ai=not self.ai, fulfill_quota=False,
            max_queries=discovery, contact_strategy="multichannel", profile="balanced",
            refresh_cache=self.hour is not None or qualified_goal is not None,
            features=SearchFeatures(investigate=self.ai,
                investigation_limit=min(25, max(0, (self.calls - discovery) // 2)) if qualified_goal else min(self.target, max(1,self.calls//3)),
                audit_websites=not bool(qualified_goal), audit_limit=0 if qualified_goal else 3),
            budgets=SearchBudgets(max_search_calls=self.calls, max_llm_calls=self.llm_budget(), max_website_audits=3),
        ), settings)


def schedule(tasks, mission, settings):
    spec = encode(mission.model_dump())
    with tasks.transaction():
        old = tasks.conn.execute("SELECT spec FROM agency_missions WHERE id=?", (mission.id,)).fetchone()
        if old:
            if Mission.model_validate_json(old[0]) != mission:
                raise TaskConflict("Identificador de missão já utilizado.")
            return
        try:
            mission.request(settings)
        except ValueError as exc:
            raise TaskConflict(str(exc)) from exc
        for row in tasks.conn.execute("SELECT spec FROM agency_missions WHERE state!='ended'"):
            other = Mission.model_validate_json(row[0])
            if (other.segment.casefold(), other.city.casefold(), other.state) == (
                    mission.segment.casefold(), mission.city.casefold(), mission.state):
                raise TaskConflict("Já existe uma missão para este segmento e cidade. Encerre a anterior primeiro.")
        tasks.conn.execute("INSERT INTO agency_missions VALUES(?,?,'active',?)",
                           (mission.id, spec, stamp(tasks.clock())))


def change(tasks, key, action):
    with tasks.transaction():
        state = {"pause": "paused", "resume": "active", "end": "ended"}[action]
        if not tasks.conn.execute("UPDATE agency_missions SET state=? WHERE id=? AND state!='ended'",
                                  (state, key)).rowcount:
            raise TaskMissing("Missão encerrada ou inexistente.")


def triage(assessment, route, mission):
    if not assessment["identity_ok"]:
        return False, "Aguardando evidência de identidade"
    if not route.whatsapp_number or route.channel != "whatsapp":
        return False, "Sem rota de WhatsApp para a fila"
    if mission.no_site and not any(c["criterion"]=="no_website" and c["status"]=="confirmed"
                                   for c in assessment["criteria"]):
        return False, "Ausência de site sem evidência suficiente"
    if assessment["score"] < mission.min_score:
        return False, f"Nota abaixo do mínimo de {mission.min_score}"
    return True, f"Triagem aprovada · mínimo {mission.min_score}"


def queue_candidate(db, lead, route, occupied):
    key = lead["lead_key"]
    if (lead["lifecycle"]["status"]!="new" or lead["lifecycle"].get("last_contacted_at")
            or lead.get("review") or db.execute("SELECT 1 FROM commercial_orders WHERE lead_key=?", (key,)).fetchone()):
        return "Histórico anterior preservado"
    if route.whatsapp_number in occupied:
        return "Número já vinculado ou na fila"
    if db.execute("SELECT 1 FROM contact_queue WHERE lead_key=?", (key,)).fetchone():
        return "Fila anterior preservada"
    db.execute("INSERT INTO contact_queue(lead_key,status) VALUES(?,'queued')",(key,))
    db.execute("UPDATE leads SET lifecycle_status='queued',updated_at=CURRENT_TIMESTAMP WHERE lead_key=?",(key,))
    occupied.add(route.whatsapp_number)
    return "Na fila de contato"


def prioritize(tasks, cycle, mission):
    # Evaluation is idempotent. A crash after saving the search never repeats provider calls.
    result = ProspectingStore(tasks).evaluate_run(cycle["run_id"])
    with tasks.transaction():
        db = tasks.conn
        occupied = set()
        if mission.auto_queue:
            occupied.update(r[0] for r in db.execute("SELECT recipient FROM whatsapp_threads"))
            # History belongs to the recipient, not just the lead key. The same
            # number can reappear under another business name or source.
            occupied.update(r[0] for r in db.execute("SELECT number FROM local_chats"))
            occupied.update(resolve_contact_route(lead).whatsapp_number
                            for lead in tasks.leads.list_leads()
                            if lead["lifecycle"].get("last_contacted_at")
                            or lead["lifecycle"]["status"] in {"contacted", "awaiting_response", "responded", "proposal_sent", "negotiating", "won", "lost"})
            occupied.update(resolve_contact_route(r["lead"]).whatsapp_number for r in tasks.leads.list_queue())
        cycle_queued = db.execute("SELECT count(*) FROM agency_candidates WHERE cycle_id=? AND explanation LIKE '%Na fila de contato'", (cycle["id"],)).fetchone()[0]
        # Strong evidence first, so the best candidates use the limited queue.
        def rank(item):
            route=resolve_contact_route(item["lead"])
            passed,_=triage(item["assessment"],route,mission)
            return (passed, bool(mission.instagram and route.instagram_url),item["assessment"]["score"])
        for item in sorted(result["items"],key=rank,reverse=True):
            lead, assessment = item["lead"], item["assessment"]
            if db.execute("SELECT 1 FROM agency_candidates WHERE cycle_id=? AND lead_key=?", (cycle["id"], lead["lead_key"])).fetchone():
                continue
            route = resolve_contact_route(lead)
            signals = [c for c in assessment["criteria"] if c["status"] == "confirmed"]
            priority = 0
            reasons = []
            if mission.no_site and any(c["criterion"] == "no_website" for c in signals):
                priority += 1
                reasons.append("Ausência de site investigada")
            if mission.instagram and route.instagram_url:
                priority += 1
                reasons.append("Instagram encontrado")
            if not assessment["identity_ok"]:
                reasons.append("Identidade incerta")
            if not route.whatsapp_number:
                reasons.append("Sem número para WhatsApp")
            if mission.auto_queue:
                passed, decision = triage(assessment, route, mission)
                reasons.append(decision)
                if passed:
                    if cycle_queued >= mission.target:
                        reasons.append("Meta de qualificados atingida")
                    else:
                        outcome = queue_candidate(db, lead, route, occupied)
                        reasons.append(outcome)
                        cycle_queued += outcome == "Na fila de contato"
            db.execute("""INSERT OR IGNORE INTO agency_candidates
                (lead_key,cycle_id,score,priority,explanation) VALUES(?,?,?,?,?)""",
                (lead["lead_key"], cycle["id"], assessment["score"], priority,
                 " · ".join(reasons) or "Ordenado pela pontuação comercial"))
        db.execute("UPDATE agency_cycles SET state='done' WHERE id=?", (cycle["id"],))


def prepare_preview(tasks, on_start=None):
    # Only a recorded, real interest in a participating mission can open a new job.
    db = tasks.conn
    eligible = """
        SELECT a.lead_key FROM agency_candidates a JOIN agency_cycles c ON c.id=a.cycle_id
        JOIN agency_missions m ON m.id=c.mission_id JOIN leads l ON l.lead_key=a.lead_key
        JOIN commercial_orders o ON o.lead_key=a.lead_key
        WHERE m.state='active' AND json_extract(m.spec,'$.preview')=1 AND a.preview_error IS NULL
        AND o.contact_state='interested' AND o.payment_state='none'
        AND l.lifecycle_status NOT IN ('ignored','hidden','lost','won')
        AND NOT EXISTS (SELECT 1 FROM production_requests p WHERE p.mode='real' AND p.lead_key=a.lead_key)
        AND NOT EXISTS (SELECT 1 FROM commercial_deployments d WHERE d.lead_key=a.lead_key)
        ORDER BY o.updated_at LIMIT 1"""
    candidate = db.execute(eligible).fetchone()
    if not candidate:
        return
    key = candidate[0]
    try:
        with tasks.transaction():
            current = db.execute(eligible).fetchone()
            if not current or current[0] != key:
                return
            if on_start:
                on_start()
            production = ProductionStore(tasks)
            job = production._create(key, "site", False, "real", True)
            site = SiteSpecStore(production)
            facts = job["context"]
            location = " · ".join(str(facts[k]) for k in ("city", "state") if facts.get(k))
            theme = {"headline": (facts["company"] or "Apresentação")[:140],
                     "intro": " · ".join(filter(None, (facts.get("segment"), location)))[:280],
                     "section": "services", "accent": "#5149be"}
            from .projects import memory
            brief = memory(db,key)
            if brief["approved"]:
                theme["content"] = brief["services"]
            site._save(job["id"], 0, theme)
            _, content = site.export_draft(job["id"])
            validate_artifact("site", content)
            production._upload(job["id"], job["revision"], "local", content, sha256(content).hexdigest())
    except (TaskConflict, TaskMissing, ValueError, InvalidArtifact):
        with tasks.transaction():
            db.execute("UPDATE agency_candidates SET preview_error='Revisar produção manualmente' WHERE lead_key=?", (key,))


class Director:
    def __init__(self):
        self.stop = threading.Event()
        self.progress = {}
        self.working = None
        self.thread = None
        self.warning = ""

    def start(self, ready):
        self.stop.clear()

        def loop():
            recovered = False
            while not self.stop.wait(2):
                try:
                    settings = Settings.load()
                    if not ready() or not Path(settings.db_path).is_file():
                        continue
                    with closing(TaskStore(settings.db_path)) as tasks:
                        if not recovered:
                            with tasks.transaction():
                                tasks.conn.execute("""UPDATE agency_cycles SET state='interrupted',
                                  note='Busca interrompida antes de salvar. Sem repetição automática.'
                                  WHERE state='searching'""")
                                tasks.conn.execute("UPDATE managed_sites SET state='uncertain',note='Interrupção durante a publicação' WHERE state='working'")
                            recovered = True
                        self.tick(tasks, settings, datetime.now())
                        self.warning = ""
                except Exception:
                    self.warning = "O coordenador encontrou uma falha local. Confira Instalação e backup."
                    logging.getLogger(__name__).warning("Falha no ciclo local da agência.")

        self.thread = threading.Thread(target=loop, daemon=True, name="leadflow-director")
        self.thread.start()

    def shutdown(self):
        self.stop.set()
        if self.thread:
            self.thread.join(timeout=5)

    def tick(self, tasks, settings, now):
        self.measured = None
        from .managed_sites import advance
        advance(tasks)
        if tasks.agency_paused():
            return
        try:
            self._advance(tasks, settings, now)
        finally:
            self.working = None
            if self.measured is not None:
                with tasks.transaction():
                    tasks.conn.execute("""INSERT OR IGNORE INTO cycle_times
                        SELECT id,? FROM agency_cycles WHERE state IN ('done','failed','interrupted') AND id=?""",
                        (stamp(tasks.clock()), self.measured))

    def _advance(self, tasks, settings, now):
        db = tasks.conn
        pending = db.execute("""SELECT c.*,m.spec FROM agency_cycles c JOIN agency_missions m
            ON m.id=c.mission_id WHERE c.state='assessing' AND m.state='active' ORDER BY c.id LIMIT 1""").fetchone()
        if pending:
            self.measured = pending["id"]
            try:
                self.working = "analysis"
                prioritize(tasks, pending, Mission.model_validate_json(pending["spec"]))
            except (ValueError, TaskConflict, TaskMissing):
                with tasks.transaction():
                    db.execute("UPDATE agency_cycles SET state='failed',note='Abra a pesquisa no Autopilot para revisar.' WHERE id=?", (pending["id"],))
            return
        self.working="studio"
        prepare_preview(tasks, lambda: setattr(self, "working", "studio"))
        self.working = None
        for row in db.execute("SELECT spec FROM agency_missions WHERE state='active' ORDER BY created_at").fetchall():
            mission = Mission.model_validate_json(row[0])
            info = schedule_info(db, json.loads(row[0]), now)
            if not info["due"]:
                continue
            slot = info["slot"]
            if db.execute("SELECT 1 FROM agency_cycles WHERE mission_id=? AND slot=?", (mission.id, slot)).fetchone():
                continue
            with tasks.transaction():
                cursor = db.execute("""INSERT OR IGNORE INTO agency_cycles(mission_id,slot,state,started_at)
                    SELECT id,?,'searching',? FROM agency_missions WHERE id=? AND state='active'""",
                    (slot, stamp(tasks.clock()), mission.id))
                if not cursor.rowcount:
                    continue
                cycle_id = cursor.lastrowid
                self.measured = cycle_id
                denied = reserve(tasks, mission, cycle_id)
                if denied:
                    db.execute("UPDATE agency_cycles SET state='failed',note=? WHERE id=?",
                               (f"Cota diária insuficiente para {denied.title()}. Ciclo sem pesquisa.",cycle_id))
                    return

            def cancelled():
                return self.stop.is_set() or tasks.agency_paused() or db.execute(
                    "SELECT state FROM agency_missions WHERE id=?", (mission.id,)).fetchone()[0] != "active"

            try:
                if cancelled():
                    raise TaskConflict("Busca interrompida antes de iniciar.")
                self.working = "search"
                execute_search(mission.request(settings), settings=settings, cycle_id=cycle_id,
                               cancel_check=cancelled, progress_callback=lambda p: self.progress.update({cycle_id: p}))
            except Exception as exc:
                code = classify_error(exc, secrets=settings.secret_values()).code.value
                reason = str(exc) if isinstance(exc, TaskConflict) else {
                    "provider_auth": "Credencial recusada. Verifique o provedor.",
                    "provider_rate_limit": "Limite do provedor atingido.",
                    "network": "Sem conexão com o provedor.",
                }.get(code, "Falha na busca. Confira o provedor e as configurações.")
                stopped = cancelled() or code == "cancelled"
                with tasks.transaction():
                    db.execute("UPDATE agency_cycles SET state=?,note=? WHERE id=? AND state='searching'",
                               ("interrupted" if stopped else "failed",
                                "Busca interrompida. A cota deste ciclo não será reutilizada." if stopped else reason, cycle_id))
            finally:
                self.progress.pop(cycle_id, None)
            return


def board(tasks, director):
    db = tasks.conn
    rows = []
    for row in db.execute("SELECT * FROM agency_missions ORDER BY state='ended',created_at DESC"):
        cycles = []
        for cycle in db.execute("""SELECT c.*,r.run_status,r.usage_json,b.rates,b.provider,(SELECT finished_at FROM cycle_times WHERE cycle_id=c.id) AS finished_at,
            (SELECT COUNT(*) FROM agency_candidates WHERE cycle_id=c.id) AS total,
            (SELECT COUNT(*) FROM agency_candidates WHERE cycle_id=c.id AND explanation LIKE '%Na fila de contato') AS queued_total
            FROM agency_cycles c LEFT JOIN mission_reservations b ON b.cycle=c.id LEFT JOIN research_runs r ON r.id=c.run_id
            WHERE mission_id=? ORDER BY c.id DESC LIMIT 7""", (row["id"],)):
            entry = dict(cycle)
            entry["usage"] = json.loads(entry.pop("usage_json") or "{}")
            rates = json.loads(entry.pop("rates") or "{}")
            u = entry["usage"]
            search = rates.get(str(entry["provider"])+"_rate",0)
            ai = rates.get("gemini_rate",0)
            known = (not u.get("search_calls") or search) and (not u.get("llm_calls") or ai)
            entry["cost"] = (search*u.get("search_calls",0)+ai*u.get("llm_calls",0)) if known and u and rates else None
            entry["progress"] = director.progress.get(cycle["id"])
            cycles.append(entry)
        rows.append({**dict(row), "spec": json.loads(row["spec"]), "cycles": cycles, "calendar": schedule_info(db, json.loads(row["spec"]), datetime.now())})
    return {"items": rows, "warning": director.warning, "budget":budget(tasks)}


def candidates(tasks, key):
    db = tasks.conn
    template = tasks.leads.get_app_settings({"contact_message_template": DEFAULT_CONTACT_TEMPLATE})
    items = []
    saved=db.execute("SELECT spec FROM agency_missions WHERE id=?",(key,)).fetchone()
    json_auto=bool(saved and json.loads(saved[0]).get("auto_queue"))
    for row in db.execute("""SELECT a.*,o.contact_state,o.payment_state,w.notice,p.state AS production
          FROM agency_candidates a JOIN agency_cycles c ON c.id=a.cycle_id
          JOIN leads l ON l.lead_key=a.lead_key
          LEFT JOIN commercial_orders o ON o.lead_key=a.lead_key
          LEFT JOIN whatsapp_threads w ON w.lead_key=a.lead_key
          LEFT JOIN production_requests p ON p.lead_key=a.lead_key AND p.mode='real' AND p.kind='site'
          WHERE c.mission_id=? AND l.lifecycle_status NOT IN ('ignored','hidden','lost','won')
          AND COALESCE(o.contact_state,'') NOT IN ('declined','opted_out')
          AND NOT EXISTS (SELECT 1 FROM commercial_deployments d WHERE d.lead_key=a.lead_key)
          ORDER BY w.notice IS NOT NULL DESC, o.contact_state='interested' DESC,
          a.priority DESC,a.score DESC,l.name""", (key,)):
        lead = tasks.leads.get_lead(row["lead_key"])
        lifecycle = lead["lifecycle"]
        fresh = not row["contact_state"] and lifecycle["status"] in ("new", "accepted", "queued") and not lifecycle.get("last_contacted_at")
        if json_auto and lifecycle["status"]!="queued":
            fresh=False
        draft = render_contact_template(lead, str(template["contact_message_template"])) if fresh else None
        items.append({**dict(row), "lead": lead, "draft": draft})
    return {"items": items}
