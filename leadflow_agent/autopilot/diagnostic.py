"""An end-to-end synthetic diagnostic, isolated from the user's lead database."""
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from ..config import Settings
from ..models import Lead, IdentityStatus, QueryPlan, ResearchReport, SearchGoal
from ..storage import LeadStore
from .store import TaskStore
from .worker import AutomationWorker


def simulation_check():
    with TemporaryDirectory(prefix="leadflow-diagnostic-") as folder:
        path = str(Path(folder) / "smoke.sqlite3")
        lead = Lead("Exemplo fictício de diagnóstico", city="Exemplo", identity_status=IdentityStatus.MATCHED, identity_confidence=1.0)
        with closing(LeadStore(path)) as store:
            store.save_report(ResearchReport(goal=SearchGoal("diagnóstico", "Exemplo"), plan=QueryPlan([]),
                leads=[lead], queries_executed=[], local_results_seen=1, duplicates_removed=0, started_at="diagnostic", finished_at="diagnostic"))
            store.save_review(lead.stored_key, "reviewed", "Dado sintético exclusivo deste diagnóstico")
        with closing(TaskStore(path)) as tasks:
            task, _ = tasks.create(lead.stored_key, "diagnostic", "simulation", "deterministic-v1")
            tasks.update_settings(False, False, 1)
        worker = AutomationWorker()
        worker.run_once(Settings(db_path=path))
        # Reopen the temporary database, proving the persisted outcome is recoverable.
        with closing(TaskStore(path)) as tasks:
            saved = tasks.get(task["id"])
            return {"ok": saved["state"] == "succeeded", "state": saved["state"], "mode": "simulation",
                    "result": saved["result"], "events": [e["kind"] for e in saved["events"]],
                    "isolated": True, "network_calls": 0}
