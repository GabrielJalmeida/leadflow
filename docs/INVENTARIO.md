# Inventário v11

41 tabelas da aplicação e 114 operações HTTP documentadas no OpenAPI. O servidor exclusivo do túnel expõe apenas o webhook.

## Destino das telas da v10

| Entrada v10 | Decisão |
|---|---|
| office, today, followups | Hoje · fundir sala, pendências e retornos |
| agency, discover, autopilot | Piloto automático · manter controles avançados em abas |
| accepted, contacted, hidden, ignored, review, queue | Leads · filtros, evidências e fila |
| pipeline, metrics | Pipeline · trocar lista pelo quadro e incorporar resultados |
| whatsapp | Conversas · manter canal e incluir diagnóstico |
| projects | Clientes · manter versões e entregas |
| settings, installation | Configurações · reunir preferências e backup |

## Relações declaradas

As tabelas sem chave estrangeira também constam no diagrama.

```mermaid
erDiagram
  agency_candidates
  agency_cycles |o--o{ agency_candidates : cycle_id
  leads |o--o{ agency_candidates : lead_key
  agency_cycles
  research_runs |o--o{ agency_cycles : run_id
  agency_missions |o--o{ agency_cycles : mission_id
  agency_missions
  agency_offers
  agency_slots
  agency_missions |o--o{ agency_slots : mission_id
  app_settings
  automation_events
  automation_tasks |o--o{ automation_events : task_id
  automation_requests
  automation_tasks |o--o{ automation_requests : task_id
  automation_settings
  automation_tasks
  leads |o--o{ automation_tasks : lead_key
  commercial_assessments
  leads |o--o{ commercial_assessments : lead_key
  research_runs |o--o{ commercial_assessments : run_id
  commercial_deployments
  production_artifacts |o--o{ commercial_deployments : job_id
  production_artifacts |o--o{ commercial_deployments : artifact_version
  commercial_orders |o--o{ commercial_deployments : lead_key
  commercial_order_events
  commercial_orders |o--o{ commercial_order_events : lead_key
  commercial_orders
  leads |o--o{ commercial_orders : lead_key
  commercial_signals
  leads |o--o{ commercial_signals : lead_key
  contact_queue
  leads |o--o{ contact_queue : lead_key
  cycle_times
  agency_cycles |o--o{ cycle_times : cycle_id
  lead_archives
  leads |o--o{ lead_archives : lead_key
  lead_briefs
  leads |o--o{ lead_briefs : lead_key
  lead_interactions
  leads |o--o{ lead_interactions : lead_key
  lead_proposals
  leads |o--o{ lead_proposals : lead_key
  lead_reviews
  leads |o--o{ lead_reviews : lead_key
  leads
  mission_policy
  mission_reservations
  agency_cycles |o--o{ mission_reservations : cycle
  model_invocations
  automation_tasks |o--o{ model_invocations : task_id
  production_artifacts
  production_requests |o--o{ production_artifacts : request_id
  production_requests
  production_requests |o--o{ production_requests : parent_id
  leads |o--o{ production_requests : lead_key
  project_briefs
  agency_offers |o--o{ project_briefs : offer_id
  commercial_orders |o--o{ project_briefs : lead_key
  project_entries
  commercial_orders |o--o{ project_entries : lead_key
  project_pages
  production_requests |o--o{ project_pages : job
  reply_terms
  agency_offers |o--o{ reply_terms : offer
  whatsapp_outbox |o--o{ reply_terms : job
  research_runs
  run_leads
  leads |o--o{ run_leads : lead_key
  research_runs |o--o{ run_leads : run_id
  settings_versions
  simulated_conversation_entries
  leads |o--o{ simulated_conversation_entries : lead_key
  site_specs
  production_requests |o--o{ site_specs : request_id
  whatsapp_inbox
  whatsapp_threads |o--o{ whatsapp_inbox : lead_key
  whatsapp_outbox
  whatsapp_threads |o--o{ whatsapp_outbox : lead_key
  whatsapp_preferences
  whatsapp_threads
  commercial_orders |o--o{ whatsapp_threads : lead_key
```

## API local

Operações anteriores mantidas por compatibilidade com o aplicativo local e a extensão.

| Método | Rota | Decisão |
|---|---|---|
| GET | `/api/v1/autopilot/agency` | Manter |
| POST | `/api/v1/autopilot/agency` | Manter |
| GET | `/api/v1/autopilot/agency/{mission_id}` | Manter |
| POST | `/api/v1/autopilot/agency/{mission_id}/{action}` | Manter |
| POST | `/api/v1/autopilot/calendar/{mission_id}` | Manter |
| PUT | `/api/v1/autopilot/contact-cap` | Adicionar |
| GET | `/api/v1/autopilot/control` | Adicionar |
| PUT | `/api/v1/autopilot/control` | Adicionar |
| GET | `/api/v1/autopilot/conversations/{lead_key}` | Manter |
| POST | `/api/v1/autopilot/conversations/{lead_key}` | Manter |
| GET | `/api/v1/autopilot/metrics` | Manter |
| PUT | `/api/v1/autopilot/mission-policy` | Manter |
| GET | `/api/v1/autopilot/office` | Manter |
| GET | `/api/v1/autopilot/ops/leads/{lead_key}` | Manter |
| POST | `/api/v1/autopilot/ops/leads/{lead_key}` | Manter |
| GET | `/api/v1/autopilot/ops/leads/{lead_key}/approach` | Manter |
| POST | `/api/v1/autopilot/ops/leads/{lead_key}/start-whatsapp` | Manter |
| GET | `/api/v1/autopilot/ops/pending` | Manter |
| GET | `/api/v1/autopilot/production/leads/{lead_key}` | Manter |
| POST | `/api/v1/autopilot/production/leads/{lead_key}` | Manter |
| GET | `/api/v1/autopilot/production/pending` | Manter |
| PUT | `/api/v1/autopilot/production/requests/{job_id}/artifact` | Manter |
| GET | `/api/v1/autopilot/production/requests/{job_id}/artifacts/{version}` | Manter |
| GET | `/api/v1/autopilot/production/requests/{job_id}/package` | Manter |
| POST | `/api/v1/autopilot/production/requests/{job_id}/review` | Manter |
| GET | `/api/v1/autopilot/production/requests/{job_id}/site-draft` | Manter |
| GET | `/api/v1/autopilot/production/requests/{job_id}/site-preview` | Manter |
| GET | `/api/v1/autopilot/production/requests/{job_id}/site-report` | Manter |
| GET | `/api/v1/autopilot/production/requests/{job_id}/site-spec` | Manter |
| PUT | `/api/v1/autopilot/production/requests/{job_id}/site-spec` | Manter |
| GET | `/api/v1/autopilot/projects` | Manter |
| GET | `/api/v1/autopilot/projects/client/{key}` | Manter |
| PUT | `/api/v1/autopilot/projects/client/{key}/brief` | Manter |
| GET | `/api/v1/autopilot/projects/client/{key}/delivery/{version}` | Manter |
| POST | `/api/v1/autopilot/projects/client/{key}/entries` | Manter |
| POST | `/api/v1/autopilot/projects/client/{key}/site` | Manter |
| PUT | `/api/v1/autopilot/projects/offer` | Manter |
| GET | `/api/v1/autopilot/projects/offers/{version}` | Manter |
| POST | `/api/v1/autopilot/prospecting/leads/{lead_key}/observations` | Manter |
| GET | `/api/v1/autopilot/prospecting/runs` | Manter |
| GET | `/api/v1/autopilot/prospecting/runs/{run_id}` | Manter |
| POST | `/api/v1/autopilot/prospecting/runs/{run_id}/drafts` | Manter |
| POST | `/api/v1/autopilot/prospecting/runs/{run_id}/evaluate` | Manter |
| POST | `/api/v1/autopilot/prospecting/simulation-check` | Manter |
| GET | `/api/v1/autopilot/settings` | Manter |
| PUT | `/api/v1/autopilot/settings` | Manter |
| POST | `/api/v1/autopilot/tasks` | Manter |
| GET | `/api/v1/autopilot/tasks` | Manter |
| GET | `/api/v1/autopilot/tasks/{task_id}` | Manter |
| POST | `/api/v1/autopilot/tasks/{task_id}/cancel` | Manter |
| POST | `/api/v1/autopilot/tasks/{task_id}/release` | Manter |
| GET | `/api/v1/catalog/profiles` | Manter |
| GET | `/api/v1/catalog/providers` | Manter |
| GET | `/api/v1/catalog/segments` | Manter |
| POST | `/api/v1/contact/prepare` | Manter |
| GET | `/api/v1/follow-ups` | Manter |
| GET | `/api/v1/health` | Manter |
| GET | `/api/v1/leads` | Manter |
| GET | `/api/v1/leads/{lead_key}/brief` | Manter |
| PUT | `/api/v1/leads/{lead_key}/brief` | Manter |
| POST | `/api/v1/leads/{lead_key}/follow-up` | Manter |
| DELETE | `/api/v1/leads/{lead_key}/follow-up` | Manter |
| GET | `/api/v1/leads/{lead_key}/interactions` | Manter |
| POST | `/api/v1/leads/{lead_key}/interactions` | Manter |
| POST | `/api/v1/leads/{lead_key}/lifecycle` | Manter |
| GET | `/api/v1/leads/{lead_key}/proposal` | Manter |
| PUT | `/api/v1/leads/{lead_key}/proposal` | Manter |
| POST | `/api/v1/leads/{lead_key}/queue` | Manter |
| POST | `/api/v1/leads/{lead_key}/restore` | Manter |
| PUT | `/api/v1/leads/{lead_key}/review` | Manter |
| GET | `/api/v1/queue` | Manter |
| POST | `/api/v1/runs` | Manter |
| GET | `/api/v1/runs/{run_id}` | Manter |
| POST | `/api/v1/runs/{run_id}/cancel` | Manter |
| GET | `/api/v1/runs/{run_id}/result` | Manter |
| GET | `/api/v1/settings` | Manter |
| PUT | `/api/v1/settings` | Manter |
| GET | `/api/v1/settings/template-versions` | Manter |
| GET | `/api/v1/setup` | Manter |
| POST | `/api/v1/setup/backup` | Manter |
| POST | `/api/v1/setup/check-updates` | Manter |
| POST | `/api/v1/setup/complete` | Manter |
| POST | `/api/v1/setup/data-change` | Manter |
| DELETE | `/api/v1/setup/data-change` | Manter |
| GET | `/api/v1/setup/diagnostics` | Manter |
| PUT | `/api/v1/setup/preferences` | Manter |
| PUT | `/api/v1/setup/providers/{provider}` | Manter |
| DELETE | `/api/v1/setup/providers/{provider}` | Manter |
| POST | `/api/v1/setup/providers/{provider}/test` | Manter |
| POST | `/api/v1/setup/recover-credentials` | Manter |
| GET | `/api/v1/whatsapp/agent` | Manter |
| PUT | `/api/v1/whatsapp/agent` | Manter |
| GET | `/api/v1/whatsapp/connection` | Manter |
| PUT | `/api/v1/whatsapp/connection` | Manter |
| DELETE | `/api/v1/whatsapp/connection` | Manter |
| POST | `/api/v1/whatsapp/connection/check` | Manter |
| POST | `/api/v1/whatsapp/connection/diagnose` | Adicionar |
| POST | `/api/v1/whatsapp/connection/discover` | Adicionar |
| POST | `/api/v1/whatsapp/connection/prepare` | Adicionar |
| POST | `/api/v1/whatsapp/connection/route` | Adicionar |
| POST | `/api/v1/whatsapp/connection/subscribe` | Manter |
| GET | `/api/v1/whatsapp/flyer` | Manter |
| PUT | `/api/v1/whatsapp/flyer` | Manter |
| DELETE | `/api/v1/whatsapp/flyer` | Manter |
| GET | `/api/v1/whatsapp/inbox` | Manter |
| GET | `/api/v1/whatsapp/inbox/{key}` | Manter |
| GET | `/api/v1/whatsapp/leads/{key}` | Manter |
| POST | `/api/v1/whatsapp/leads/{key}/flyer` | Manter |
| POST | `/api/v1/whatsapp/leads/{key}/pause` | Manter |
| GET | `/api/v1/whatsapp/settings` | Manter |
| PUT | `/api/v1/whatsapp/settings` | Manter |
| GET | `/api/v1/whatsapp/tunnel` | Manter |
| POST | `/api/v1/whatsapp/tunnel` | Manter |
| DELETE | `/api/v1/whatsapp/tunnel` | Manter |

## Arquivos comparados com a v10

A lista cobre fontes e documentação. O próprio inventário, o relatório de testes e a saída gerada pelo Vite são entregues à parte dessa comparação.

- Adicionado · .github/workflows/ci.yml
- Alterado · CHANGELOG.md
- Adicionado · LEADFLOW_PLANO_MESTRE_v11.md
- Alterado · README.md
- Adicionado · docs/ARQUITETURA.md
- Adicionado · docs/REFERENCIA_v10.md
- Adicionado · docs/RISCOS.md
- Adicionado · docs/escritorio.png
- Alterado · frontend/README.md
- Alterado · frontend/src/App.tsx
- Alterado · frontend/src/components/Agency.tsx
- Adicionado · frontend/src/components/AgencySwitch.tsx
- Alterado · frontend/src/components/CommercialWorklists.tsx
- Adicionado · frontend/src/components/ConnectionAgent.tsx
- Alterado · frontend/src/components/LeadInspector.tsx
- Alterado · frontend/src/components/LeadTable.tsx
- Alterado · frontend/src/components/NavRail.tsx
- Alterado · frontend/src/components/Office.tsx
- Alterado · frontend/src/components/OfficeScene.tsx
- Alterado · frontend/src/components/ProductionPanel.tsx
- Alterado · frontend/src/components/ProspectingPanel.tsx
- Alterado · frontend/src/components/SalesPipeline.tsx
- Alterado · frontend/src/components/SettingsPanel.tsx
- Alterado · frontend/src/components/WhatsAppConnectionPanel.tsx
- Alterado · frontend/src/components/WhatsAppStartDialog.tsx
- Adicionado · frontend/src/components/connection-agent.css
- Alterado · frontend/src/components/office.css
- Alterado · frontend/src/index.css
- Alterado · frontend/src/lib/api.ts
- Alterado · frontend/src/lib/commercial.ts
- Adicionado · frontend/src/lib/navigation.ts
- Adicionado · frontend/src/lib/stages.ts
- Alterado · frontend/src/lib/types.ts
- Alterado · frontend/src/main.tsx
- Alterado · frontend/src/styles.css
- Adicionado · frontend/src/styles/tokens.css
- Alterado · frontend/src/workspace-theme.css
- Alterado · leadflow_agent/__init__.py
- Alterado · leadflow_agent/api.py
- Alterado · leadflow_agent/autopilot/api.py
- Alterado · leadflow_agent/autopilot/conversation.py
- Alterado · leadflow_agent/autopilot/director.py
- Alterado · leadflow_agent/autopilot/office.py
- Alterado · leadflow_agent/autopilot/operations.py
- Alterado · leadflow_agent/autopilot/store.py
- Alterado · leadflow_agent/autopilot/wa_connection.py
- Adicionado · leadflow_agent/autopilot/wa_installer.py
- Alterado · leadflow_agent/autopilot/whatsapp.py
- Alterado · leadflow_agent/autopilot/whatsapp_api.py
- Alterado · leadflow_agent/storage.py
- Alterado · pyproject.toml
- Adicionado · scripts/smoke_ui.py
- Adicionado · tests/test_agency_v11.py
- Alterado · tests/test_whatsapp.py
