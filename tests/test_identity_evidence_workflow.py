from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from leadflow_agent.agent import LeadResearchAgent
from leadflow_agent.config import Settings
from leadflow_agent.contracts import lead_card_contract, research_contract
from leadflow_agent.models import Evidence, Lead, QueryPlan, ResearchReport, SearchGoal
from leadflow_agent.search_service import SearchFeatures, SearchRequest, execute_search
from leadflow_agent.storage import LeadStore


def report(*leads: Lead) -> ResearchReport:
    return ResearchReport(
        goal=SearchGoal("marcenaria", "Praia Grande", state="SP", limit=10),
        plan=QueryPlan(["marcenaria"]),
        leads=list(leads), queries_executed=["marcenaria"], local_results_seen=len(leads),
        duplicates_removed=0, started_at="a", finished_at="b",
    )


class IdentityEvidenceWorkflowTests(TestCase):
    def test_domain_discovery_preserves_legacy_key_and_commercial_history(self):
        with TemporaryDirectory() as temp:
            db = Path(temp) / "old.sqlite"
            store = LeadStore(str(db))
            initial = Lead("Marcenaria X", city="Praia Grande", state="SP", phone="13999991111")
            store.save_report(report(initial))
            old_key = "mobile:13999991111"
            with store.conn:
                store.conn.execute("PRAGMA defer_foreign_keys=ON")
                store.conn.execute("UPDATE leads SET lead_key = ?", (old_key,))
                store.conn.execute("UPDATE run_leads SET lead_key = ?", (old_key,))
            store.enqueue_contact(old_key, "Rascunho")
            store.schedule_follow_up(old_key, "2099-02-10T10:00:00Z", "Retornar")
            store.add_interaction(old_key, outcome="Anotação")
            store.close()

            updated = Lead("Marcenaria X", city="Praia Grande", state="SP", phone="+55 13 99999-1111",
                           website="https://example.com")
            store = LeadStore(str(db))
            try:
                new_report = report(updated)
                store.save_report(new_report)
                self.assertEqual(store.existing_lead_keys(), {old_key})
                self.assertEqual(research_contract(new_report)["leads"][0]["lead_key"], old_key)
                self.assertEqual(store.get_lead(old_key)["website"]["url"], "https://example.com")
                self.assertEqual(store.list_queue()[0]["message"], "Rascunho")
                self.assertEqual(store.list_follow_ups()[0]["note"], "Retornar")
                self.assertEqual(store.list_interactions(old_key)[0]["outcome"], "Anotação")

                store.save_report(report(Lead("Marcenaria X", city="Praia Grande", state="SP")))
                saved = store.get_lead(old_key)
                self.assertEqual(saved["website"]["url"], "https://example.com")
                self.assertTrue(saved["contact"]["phone"].endswith("99999-1111"))
            finally:
                store.close()

    def test_shared_domain_does_not_combine_two_units_in_a_run_or_the_database(self):
        def unit(address):
            return Lead("Marcenaria X", city="Praia Grande", state="SP",
                        website="https://example.com", address=address)

        class Provider:
            name = "fixture"

            def search_places(self, query, goal, *, count=20):
                return [unit("Rua A 100"), unit("Rua B 200")]

        search_report = LeadResearchAgent(local_search=Provider()).research(report().goal, max_queries=2)
        self.assertEqual(len(search_report.leads), 2)

        with TemporaryDirectory() as temp:
            store = LeadStore(str(Path(temp) / "units.sqlite"))
            try:
                store.save_report(search_report)
                self.assertEqual(len(store.existing_lead_keys()), 2)
                self.assertEqual(len({item["lead_key"] for item in research_contract(search_report)["leads"]}), 2)
                self.assertIsNone(store.identity_index().match(unit(None)))
            finally:
                store.close()

    def test_new_search_excludes_known_company_even_when_a_domain_is_discovered(self):
        class Provider:
            name = "fixture"

            def search_places(self, query, goal, *, count=20):
                return [
                    Lead("Marcenaria X", city=goal.city, state=goal.state, website="https://example.com"),
                    Lead("Marcenaria Y", city=goal.city, state=goal.state, phone="13999992222"),
                ]

        with TemporaryDirectory() as temp:
            path = str(Path(temp) / "search.sqlite")
            store = LeadStore(path)
            try:
                store.save_report(report(Lead("Marcenaria X", city="Praia Grande", state="SP", phone="13999991111")))
            finally:
                store.close()
            request = SearchRequest("marcenaria", "Praia Grande", state="SP", raw_discovery=True,
                                    max_queries=1, fulfill_quota=False,
                                    features=SearchFeatures(investigate=False, audit_websites=False))
            agent = LeadResearchAgent(local_search=Provider())
            with patch("leadflow_agent.search_service.build_agent", return_value=("fixture", agent)):
                result = execute_search(request, settings=Settings(db_path=path))
            self.assertEqual([item["name"] for item in result.contract["leads"]], ["Marcenaria Y"])
            self.assertEqual(result.contract["run"]["discovery"]["existing_leads_skipped"], 1)

    def test_evidence_does_not_expose_candidates_errors_or_non_web_links(self):
        lead = Lead("Marcenaria X", evidence=[
            Evidence("fonte", "verified_field", "https://example.com/empresa", target_field="phone"),
            Evidence("fonte", "verified_field", "javascript:alert(1)", target_field="socials"),
            Evidence("fonte", "website_not_found", target_field="website"),
            Evidence("fonte", "website_identity_check", "https://unrelated.example", target_field="website"),
            Evidence("fonte", "enrichment_error", detail="erro interno"),
        ])
        public = lead_card_contract(lead)["evidence"]
        self.assertEqual({item["field"]: item["url"] for item in public}, {
            "phone": "https://example.com/empresa", "socials": None, "website": None,
        })
        with TemporaryDirectory() as temp:
            store = LeadStore(str(Path(temp) / "evidence.sqlite"))
            try:
                store.save_report(report(lead))
                self.assertEqual(store.get_lead(lead.stored_key)["evidence"], public)
            finally:
                store.close()
