from contextlib import closing
from types import SimpleNamespace

from leadflow_agent.agent import LeadResearchAgent
from leadflow_agent.autopilot.director import Mission, prioritize, board
from leadflow_agent.autopilot.store import TaskStore
from leadflow_agent.config import Settings
from leadflow_agent.models import Lead, Evidence, IdentityStatus, WebsiteStatus, SearchGoal, QueryPlan, ResearchReport, InvestigationCandidate
from leadflow_agent.runtime import RunController, RunBudget, BudgetKind
from leadflow_agent.services.investigator import InvestigationResult, LeadInvestigator, build_investigation_queries
from leadflow_agent.storage import LeadStore
from test_investigator import FakeWeb, BatchExtractor

def mission(**kw):
    return Mission(**dict(dict(id="1"*32, segment="barbearias", city="Santos", target=10,
                              calls=20, provider="tavily", ai=True, auto_queue=True), **kw))

def test_mission_limits_are_explicit():
    req = mission().request(Settings(tavily_api_key="test", gemini_api_key="test"))
    assert req.limit == 30 and req.agency_qualification_target == 10
    assert req.budgets.max_search_calls == 20 and req.budgets.max_llm_calls == 10
    assert req.features.investigation_limit == 8 and not req.features.audit_websites
    req = mission(calls=12).request(Settings(tavily_api_key="test", gemini_api_key="test"))
    assert req.features.investigation_limit == 4 and req.max_queries == 4

def test_search_prioritizes_phone_no_site_and_stops_only_at_qualified_goal():
    controller = RunController(RunBudget(max_search_calls=20, max_llm_calls=10))
    good = [Lead(f"Loja Exemplo {n}", city="Santos", state="SP", phone=f"139990000{n:02d}") for n in range(1, 7)]
    existing = Lead("Empresa com site", city="Santos", state="SP", phone="13999000100",
        website="https://empresa.example", website_status=WebsiteStatus.PRESENT)
    missing = Lead("Empresa sem contato", city="Santos", state="SP")
    class Places:
        name = "fake"
        def search_places(self, query, goal, **kw):
            controller.consume(BudgetKind.SEARCH)
            return [existing, missing, *good]
    class Investigator:
        calls = []
        def investigate(self, lead, goal, **kw):
            self.calls.append(lead.name)
            controller.consume(BudgetKind.SEARCH)
            controller.consume(BudgetKind.SEARCH)
            controller.consume(BudgetKind.LLM)
            lead.identity_status = IdentityStatus.MATCHED
            lead.website_status = WebsiteStatus.NOT_FOUND
            lead.evidence.append(Evidence("fixture","website_not_found",target_field="website"))
            return InvestigationResult(lead, searches_used=2, extraction_calls=1)
    inv = Investigator()
    agent = LeadResearchAgent(local_search=Places(), investigator=inv, run_controller=controller)
    report = agent.research(SearchGoal("lojas","Santos",state="SP",limit=9), max_queries=2,
        investigate=True, investigation_limit=8, agency_qualification_target=3)
    assert len(inv.calls) == 3
    assert all("Loja Exemplo" in n for n in inv.calls)
    assert sum(l.website_status==WebsiteStatus.NOT_FOUND for l in report.leads)==3
    assert controller.usage.search_calls <= 20

def test_website_investigation_reserves_two_searches_even_with_address_and_phone():
    lead = Lead("Loja Exemplo", city="Santos", state="SP", phone="13999000001", address="Rua Exemplo 10")
    goal = SearchGoal("lojas","Santos",state="SP")
    assert len(build_investigation_queries(lead,goal)) >= 2
    candidate = InvestigationCandidate(name=lead.name,city=lead.city,state="SP",phone=lead.phone,
        address=lead.address,source="fake",source_url="https://evidence.example/1",confidence=.95)
    result = LeadInvestigator(web_search=FakeWeb(), extractor=BatchExtractor([candidate])).investigate(lead,goal)
    assert result.searches_used == 2
    assert lead.website_status == WebsiteStatus.NOT_FOUND
    class FailingSecond(FakeWeb):
        def search_web(self, *args, **kwargs):
            if self.calls: raise OSError("offline")
            return super().search_web(*args, **kwargs)
    other = Lead(lead.name,city=lead.city,state="SP",phone=lead.phone,address=lead.address)
    LeadInvestigator(web_search=FailingSecond(),extractor=BatchExtractor([candidate])).investigate(other,goal)
    assert other.website_status == WebsiteStatus.UNKNOWN

def test_cycle_caps_qualified_not_discovery_and_preserves_rejected(tmp_path):
    path = str(tmp_path/"data.db")
    def good(n):
        return Lead(f"Loja Exemplo {n}",city="Santos",state="SP",phone=f"139990000{n:02d}",
            identity_status=IdentityStatus.MATCHED,website_status=WebsiteStatus.NOT_FOUND,
            evidence=[Evidence("fixture","website_not_found",target_field="website")])
    leads = [good(n) for n in range(1,5)]
    leads.append(Lead("Sem evidência",city="Santos",phone="13999000009",identity_status=IdentityStatus.MATCHED))
    with closing(LeadStore(path)) as db:
        run=db.save_report(ResearchReport(goal=SearchGoal("lojas","Santos"),plan=QueryPlan([]),leads=leads,
            queries_executed=[],local_results_seen=5,duplicates_removed=0,started_at="a",finished_at="b"))
    spec=mission(target=2)
    with closing(TaskStore(path)) as t:
        with t.transaction():
            t.conn.execute("INSERT INTO agency_missions VALUES(?,?,'active','a')",(spec.id,spec.model_dump_json()))
            t.conn.execute("INSERT INTO agency_cycles VALUES(1,?,'x','assessing',?,'a','')",(spec.id,run))
        prioritize(t,dict(id=1,run_id=run),spec)
        prioritize(t,dict(id=1,run_id=run),spec)
        assert len(t.leads.list_queue())==2
        assert t.conn.execute("SELECT count(*) FROM agency_candidates").fetchone()[0]==5
        assert t.conn.execute("SELECT count(*) FROM agency_candidates WHERE explanation LIKE '%Meta de qualificados atingida'").fetchone()[0]==2

        cycle=board(t,SimpleNamespace(progress={},warning=""))["items"][0]["cycles"][0]
        assert (cycle["total"],cycle["queued_total"])==(5,2)
