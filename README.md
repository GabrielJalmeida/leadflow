<div align="center">

# LeadFlow Agent

### Evidence-driven lead research, qualification and sales workflow for digital-service opportunities.

**Local-first · BYOK · Open source · Explainable scoring · Sales-oriented · Security-aware**

![Status](https://img.shields.io/badge/status-alpha-orange)
![Python](https://img.shields.io/badge/python-3.11%2B-blue)
![Desktop](https://img.shields.io/badge/desktop-Windows%20x64-0078D4)
![License](https://img.shields.io/badge/license-MIT-green)
![Architecture](https://img.shields.io/badge/architecture-local--first-informational)
![BYOK](https://img.shields.io/badge/providers-BYOK-blueviolet)

**Candidate version:** `v0.2.0-alpha.13 / C4 corrective patch` (`0.2.0a13` package version; Alpha validation, not Beta)

**Current focus:** local agent-driven digital agency, evidence-based prospecting, WhatsApp recovery and quality-gated site previews

</div>

---

## Table of contents

- [What is LeadFlow?](#what-is-leadflow)
- [Current product focus](#current-product-focus)
- [Latest improvements](#latest-improvements)
- [Project status](#project-status)
- [Autopilot (development preview)](#autopilot-development-preview)
- [Sales workflow](#sales-workflow)
- [AI and prompt personalization](#ai-and-prompt-personalization)
- [Architecture](#architecture)
- [Intelligence layers](#intelligence-layers)
- [Installation](#installation)
- [Configuration](#configuration)
- [Quick start](#quick-start)
- [Search profiles](#search-profiles)
- [Raw Discovery / Leads brutos](#raw-discovery--leads-brutos)
- [Advanced filters](#advanced-filters)
- [Runtime safety](#runtime-safety)
- [Providers](#providers)
- [Security model](#security-model)
- [Validation and build](#validation-and-build)
- [Roadmap](#roadmap)
- [Product direction](#product-direction)

---

## What is LeadFlow?

LeadFlow is an open-source **lead research, qualification and opportunity intelligence application** designed to find real businesses, investigate them, verify evidence, audit their digital presence and explain **why a company may be a strong commercial opportunity**.

It has expanded into a local-first, agent-driven digital agency: mission planning, evidence-based qualification, authorized WhatsApp contact, contextual negotiation, prototype production, independent visual review, verified preview delivery and explicit human handoff at purchase intent. The existing CRM and manual tools remain available as LeadFlow Core.

It is not a static lead database and it does not assume that one search result equals one company.

LeadFlow works more like a research analyst and sales workspace:

```text
Goal
  ↓
Plan search queries
  ↓
Search public evidence
  ↓
Extract real businesses
  ↓
Deduplicate + resolve identity
  ↓
Investigate uncertain data
  ↓
Audit website / browser UX / visual quality
  ↓
Classify opportunity
  ↓
Rank + explain + persist
  ↓
Manage lead lifecycle
  ↓
Queue authorized contacts + contextual follow-ups
  ↓
Produce responsive preview + independent quality veto
  ↓
Verified image + Netlify link → purchase intent → human handoff
```

The project started from a practical problem: manually prospecting local businesses for web-development services one by one. The current product is therefore optimized first for **the operator who needs to find, contact and follow up with many potential clients without repeating the same manual work every day**.

> **Core safety rule:** false association is worse than missing information.

If LeadFlow is unsure whether a website, phone number or social profile really belongs to the intended company, it prefers to keep the field unresolved instead of attaching potentially wrong data.

---

## Current product focus

The desktop alpha is organized around the **Hoje / Escritório** agent workspace. LeadFlow Core remains available for manual work and troubleshooting.

![LeadFlow agent office — demonstration](docs/escritorio-3d.png)

| Workspace | What it does |
|---|---|
| **Hoje / Escritório** | 3D, 2D and list views of real task state, persistent attention alerts, pending work and purchase intent. |
| **Piloto automático** | Natural-language mission planning, scheduled research, qualification and queue automation. |
| **LeadFlow Core / Leads** | Evidence, lead lifecycle, contact queue and manual controls. |
| **Pipeline / Clientes** | Sales stages, briefings, orders and delivery work. |
| **Conversas** | Official Meta Cloud API, optional experimental WhatsApp QR connector, linked conversations, test laboratory and contact recovery. |
| **Produção / Qualidade** | Contextual site preview generation, desktop/mobile checks, independent visual approval and verified Netlify link plus image. |
| **Configurações** | Provider credentials, templates, offer, database selection and backups. |

Agent Office 3D is adapted from [Vitor Menoli's open-source project](https://github.com/vitormenoli/agent-office-3d) under its [MIT license](frontend/src/agent-office/LICENSE).

---

## Latest improvements

C0–C1 stabilization protects the selected database, pauses restored or switched data, prevents repeated automatic queueing for linked recipients, and transfers legacy purchase acceptances to human closing instead of publishing a final site. No new integration or schema. See [C0–C1 validation](docs/CONCLUSAO_C0_C1.md).

The v14 series, especially v14.12, already includes:

1. **WhatsApp recovery:** a proven pre-dispatch lookup failure is retried up to three times with minimum waits of 30 and 90 seconds. Exact phone/LID mapping and recent proven inbound routes are supported. Uncertain delivery or mismatched identity is never retried automatically.
2. **Return to the agent:** a valid inbound message can recover a lookup-held conversation. After an authorized manual contact, use **Devolver atendimento ao agente**. Explicit human takeover, refusal, withdrawn consent and purchase intent remain protected.
3. **Quality agent:** independent Gemini producer and reviewer calls, 20 visual references across seven segments, desktop/mobile render checks, seven scored dimensions (each ≥85, mean ≥90), six attempts per cycle. No preview is released without approval.
4. **Verified preview delivery:** the approved screenshot and HTTPS Netlify link are delivered together only after checking the exact approved HTML. Hosting setup is required. Definitive publication and payments are separate.
5. **Better sales conversation:** contextual Gemini replies, structured briefing, follow-up tasks, voice transcription by default when not explicitly disabled and written replies. Purchase intent and failed transcription/production/delivery generate persistent visible alerts.
6. **Agent operation:** a natural-language mission command, broader qualification, agent office and isolated second-number test laboratory. SQLite schema 28 migrates with backup and preserves credentials and session data.

See [CHANGELOG.md](CHANGELOG.md), the [master plan](LEADFLOW_PLANO_MESTRE_v14.md) and [v14.12 test report](RELATORIO_TESTES_V14_12.md).

---

## Why LeadFlow is different

Traditional lead scrapers often optimize for quantity. LeadFlow is being built around **evidence quality, identity safety, commercial context and operational memory**.

| Traditional approach | LeadFlow |
|---|---|
| Search result = lead | Search result = evidence |
| Missing website = automatically good lead | Website state must be investigated |
| Same business name = same company | Identity requires corroborating evidence |
| One generic score | Separate identity, technical, UX, visual and opportunity signals |
| Re-search everything | Persistent cache + business memory + lifecycle |
| Provider failures crash the run | Retries, budgets, circuit breakers and partial completion |
| Fixed lead criteria | Search profiles + advanced filters |
| Forget what happened yesterday | Persistent contact, follow-up and sales state |
| Contact one lead at a time | Batch queue + operator workflow |
| One fixed AI workflow | Editable prompts + AI choice per task |

---

## Project status

LeadFlow is a **local-first alpha** with a React/TypeScript workspace, local FastAPI API and Windows packaging workflow. This candidate is based on v14.12 (Python package 0.2.0a13), including the agent office, local QR and official Cloud API integration, authorized contact automation, sales agent, quality review and Netlify preview delivery. Explicit inbound site inquiries (including new numbers) can initiate local-channel sales without a previous search; unrelated messages remain excluded. Preview production runs separately from transport, and visual review now also requires an explicit aesthetic score of 8/10 and shares the Gemini daily budget. See [C2–C3 validation](docs/CONCLUSAO_C2_C3.md) and the [C4 HTTP 400 fix](docs/C4_HTTP400.md) and [C4 production revision fix](docs/C4_REVISAO_PRODUCAO.md). The latest test report covers simulated transport and provider scenarios; it does not verify the user's live WhatsApp, Gemini or Netlify credentials or a newly built Windows executable.

The validation work exists to answer two separate questions:

1. **Can LeadFlow find enough relevant companies?**
2. **When it returns a lead, can the user trust the identity, contact route, website attribution and commercial opportunity?**

A request for 10 leads is treated as a real fulfillment target, but the application does not fabricate weak results merely to reach `10/10`. When the requested number cannot be reached safely, the UI exposes the partial result and the observed candidate/rejection counts.

### Implemented product capabilities

| Capability | Status |
|---|:---:|
| Search planning | ✅ |
| Web discovery | ✅ |
| Local/business discovery | ✅ |
| Structured business extraction | ✅ |
| Deduplication | ✅ |
| Conservative entity resolution | ✅ |
| Lead Investigator | ✅ |
| Persistent search cache | ✅ |
| Persistent lead memory | ✅ |
| Data-quality guardrails | ✅ |
| Website technical audit | ✅ |
| Browser / mobile UX audit | ✅ |
| Screenshot generation | ✅ |
| Multimodal visual intelligence | ✅ |
| Opportunity Intelligence | ✅ |
| Search profiles | ✅ |
| Advanced filters | ✅ |
| Runtime budgets | ✅ |
| Circuit breakers | ✅ |
| Cancellation | ✅ |
| Provider capability registry | ✅ |
| SQLite persistence + migrations | ✅ |
| Local FastAPI application API | ✅ |
| React/TypeScript frontend | ✅ Functional |
| Lead lifecycle | ✅ |
| Contact queue | ✅ |
| Batch queueing | ✅ |
| Manual operator mode | ✅ |
| Follow-ups | ✅ |
| Sales pipeline | ✅ |
| Restorable lead states | ✅ |
| Prompt personalization | ✅ |
| AI selection per task | ✅ |
| Site / visual / prototype prompt preparation | ✅ |
| Proposals, briefs and previews in SQLite | ✅ |
| Windows x64 portable build | ✅ |
| Windows credential vault, backup and restore | ✅ |
| Mission-driven Autopilot and durable tasks | ✅ |
| Linked WhatsApp response detection and contextual replies | ✅ Configurable |
| Cloud accounts / login | 🕒 Later |
| Billing / subscriptions | 🕒 Later |
| Authorized local first-contact queue | ✅ Experimental QR / opt-in |
| Voice transcription → written reply | ✅ Local QR, Gemini |
| Independent quality gate + image / verified URL | ✅ Netlify configuration required |
| Agent office + purchase intent alerts | ✅ |

---

## Autopilot (development preview)

1. Configure a search provider (Tavily or Brave) and Gemini in **Configurações → Provedores e backup**.
2. In **Piloto automático**, enter a mission such as “Buscar 10 oficinas mecânicas em Fortaleza/CE, sem site e com WhatsApp”. Review the interpreted fields, then start the mission.
3. Agents investigate and qualify candidates, queue eligible contacts and track activity. Approve first contact only where the business previously agreed to receive the offer, or import valid authorizations.
4. Connect **Conversas → WhatsApp local · QR**, resume agents and the local queue. The official Cloud API remains a separate configuration.
5. After interest, the commercial agent prepares a brief, produces a preview and waits for quality approval and verified hosting. Purchase intent appears in the global attention banner; the operator handles closing/payment.

### Commercial prospecting (F.03)

The historical F.03 saved-assessment and draft-only paths remain available. Current missions automate investigation and eligibility checks, avoid duplicate contacts and expose rejection reasons rather than fabricating results. The search target is a goal, not a guarantee.

### Simulated conversations (F.04)

Saved-lead simulation remains isolated. In the local QR laboratory, use a second number you own to test price questions, preview requests, voice transcription and purchase intent without affecting real leads, payments or publication. Test modes and real WhatsApp are distinct.

### Human Gateway (F.05)

The original manual production and review tools remain available under Core. In the current automated flow, explicit purchase intent is recorded before attempting a reply, the conversation is handed to the operator and the global banner highlights the sale. A customer request for a person, refusal, and unresolved issues also stop or transfer automation. The agent does not charge a customer or purchase domains.

### Site workbench (F.06)

Manual concept PNG and static ZIP review remains available. The automated preview uses structured site content, segment-specific layouts and illustrative assets; technical checks and an independent multimodal reviewer must approve the exact rendered artifact. [Quality skill and references](docs/REFERENCIAS_QUALIDADE.md). A maximum of six attempts is allowed per quality cycle; rejections remain visible. Configure Netlify in **Conversas → WhatsApp local · QR → Prévia online**. Only a verified HTTPS URL and matching approved image are released together. Preview sites are public by link, not access-controlled.

### Assisted commercial operation (F.07)

- The contact queue can open a personalized WhatsApp draft for manual sending; mark it sent only after actual dispatch.
- Registered prior authorization can enable the local QR agent to send the first message; schedule, queue pauses, shared daily quotas and refusal handling apply.
- The commercial agent processes written messages and transcribes linked audio via Gemini; it responds with text, does not mention the owner unprompted, and follows the configured offer.
- If a lookup fails before dispatch, the local connector retries safely or waits for a valid inbound message. In **Recuperação de contatos**, reconcile previously failed or manually opened contacts. Never resend an uncertain delivery.

![First contact confirmation — synthetic example](docs/confirmacao-whatsapp.png)

![Persistent closing alert — synthetic example](docs/fechamento.png)

### WhatsApp Business connection and promotional image

**Official Cloud API:** configure the number and credentials through **Conversas → Conexão**. Keep tokens private and use the existing number-verification flow. Webhook delivery is separate from number verification: subscribe the WhatsApp Business Account to messages and expose only the verified webhook route via HTTPS. Keep the desktop API private.

**Experimental local QR:** Node.js 22+, Chrome or Edge, and a working internet connection are needed. Select **Conectar ou restaurar sessão**; existing sessions and credentials are kept locally and are not bundled in Git. The connector is unofficial and can cause account restrictions. It is distinct from the Meta Cloud API. No automatic resend of an uncertain delivery.

- Configure the approved offer and promotional image (PNG/JPEG up to 5 MiB) in **Configurações**. For the official API, template name and language must correspond to an actual Meta approval.
- The local QR flow supports authorization records and first-contact confirmation. Only link authorized conversations; honor withdrawal and opt-outs.
- Automatic replies depend on linked conversations, available provider/model, active queue and relevant settings. The local audio path transcribes by default; answers are written.
- A current Netlify token is required for automatic online previews. Payment and final delivery remain human-controlled.

Meta references: [WhatsApp Business documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/), [messaging policy](https://whatsappbusiness.com/policy/) and [webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started).

---

## Sales workflow

The operational layer is designed around the daily prospecting loop rather than a traditional CRM-first model.

### Lead lifecycle

A lead can move through these states:

```text
NEW
 ↓
ACCEPTED
 ↓
QUEUED
 ↓
CONTACTED
 ↓
AWAITING_RESPONSE
 ↓
RESPONDED
 ↓
PROPOSAL_SENT
 ↓
NEGOTIATING
 ↓
WON / LOST
```

Operational states such as `IGNORED` and `HIDDEN` are also supported and remain reversible.

### Persistent contact queue

The queue supports:

- adding one lead or multiple selected leads;
- opening the next lead for manual contact;
- moving to previous/next items;
- marking a lead as contacted and advancing;
- skipping a lead without deleting it;
- keeping queue state in SQLite.

The manual queue remains available. The separate local QR sender can dispatch eligible authorized contacts, with limits, verified identity, pauses and delivery reconciliation.

### Follow-ups

Follow-ups are stored against the lead, with a scheduled date/time and note. The local commercial agent can schedule bounded follow-ups in eligible linked conversations. This makes the daily workflow explicit instead of relying on memory:

```text
Contacted
  ↓
Schedule follow-up
  ↓
Follow-up due
  ↓
Eligible linked conversation / review
  ↓
Contact again / respond / propose / close
```

### Persistent memory between searches

LeadFlow keeps a local memory of businesses and their operational state so repeated searches can avoid recycling the same already-processed companies.

This allows the intended workflow:

```text
Monday    → find + contact new businesses
Tuesday   → search again → prioritize businesses not already processed
Wednesday → continue from the remaining pool
```

The goal is not to guarantee infinite unique leads; the system must still respect relevance, identity and quality constraints.

---

## AI and prompt personalization

The frontend includes a dedicated configuration area for personalizing the operator workflow.

### Editable message template

A global message template can be configured once and then reused across leads. Individual contact preparation can still override the template when needed.

### Editable AI prompts

Separate prompt templates are available for:

- site / copy concepts;
- visual/image concepts;
- prototype/site generation.

The prompts can use lead variables so the same template can be adapted to each company automatically.

### Supported prompt variables

```text
{{name}}
```

Public business name used for personalization.

```text
{{segment}}
```

Business segment/niche used in the search.

```text
{{city}}
```

Lead city.

```text
{{state}}
```

Lead state / UF.

```text
{{opportunity_type}}
```

Commercial opportunity inferred by LeadFlow, such as `NEW_SITE`, `REBUILD`, `REDESIGN` or `OPTIMIZATION`.

```text
{{lead_context}}
```

Consolidated lead context available to the prompt, including identity, evidence, contact and opportunity signals.

### AI selection

The application keeps AI selection task-specific rather than forcing one provider for everything. The operator can configure separate choices for text, images and prototype/site work.

LeadFlow does not require a single AI vendor for the entire sales workflow.

---

## Architecture

```mermaid

flowchart TD

    A[Search Goal] --> B[Query Planner]

    B --> C[Search Provider]

    C --> D[Evidence]

    D --> E[Business Extractor]

    E --> F[Quality Gate]

    F --> G[Deduplication]

    G --> H[Entity Resolution]

    H --> I{Investigate?}

    I -- Yes --> J[Lead Investigator]

    I -- No --> K[Lead Memory]

    J --> K

    K --> L{Website known?}

    L -- Yes --> M[HTTP Website Audit]

    M --> N[Browser / UX Audit]

    N --> O[Visual Intelligence]

    L -- No --> P[Opportunity Intelligence]

    O --> P

    P --> Q[Profiles + Filters]

    Q --> R[Ranked Leads]

    R --> S[(SQLite)]

    R --> T[CSV / JSON]

    R --> U[Local FastAPI]

    U --> V[React Workspace]

    V --> W[Queue / Follow-up / Pipeline]

    W --> X[AI Prompt Preparation]

```

### Architectural principles

- **Evidence before assumptions** — external search data is treated as evidence, not truth.
- **Identity before enrichment** — a candidate field is not attached until it plausibly belongs to the same business.
- **Independent intelligence layers** — technical health, browser UX, visual quality and commercial opportunity remain separate.
- **Local-first** — research and sales state live locally in SQLite.
- **BYOK** — users bring their own provider credentials.
- **Bounded execution** — agents operate inside explicit runtime budgets.
- **Provider portability** — business logic depends on capabilities, not one vendor.
- **Reversible operations** — hiding, ignoring and other organizational actions should not silently destroy lead history.
- **Safe failure** — partial useful results are preferable to runaway retries or hard crashes.

---

## Intelligence layers

LeadFlow intentionally avoids collapsing everything into one misleading score.

### 1. Identity Confidence

Answers:

> **Are these details really about the same business?**

Identity states:

```text
UNVERIFIED
MATCHED
PROBABLE_MATCH
AMBIGUOUS
MISMATCH
```

Strong signals include normalized phone numbers, domains and consistent social/business evidence. Same name alone is not enough.

---

### 2. Website Technical Health

The HTTP auditor measures objective website signals such as:

- HTTP response status;
- HTTPS;
- redirects;
- response time;
- `<title>`;
- meta description;
- viewport configuration;
- forms;
- phone links;
- email links;
- WhatsApp links.

This produces a **technical score**, not an SEO score and not an aesthetic judgment.

---

### 3. Browser / UX Health

With the optional Playwright capability, LeadFlow opens the website in a real Chromium browser and can observe:

- mobile horizontal overflow;
- visible contact CTAs;
- WhatsApp / telephone actions;
- basic navigation presence;
- JavaScript/page errors;
- desktop rendering;
- mobile rendering;
- full-page screenshots.

This produces a deterministic **Browser UX score**.

---

### 4. Visual Quality

Desktop and mobile screenshots can optionally be reviewed by a multimodal model.

Visual Intelligence evaluates visible presentation dimensions such as:

- overall presentation;
- desktop quality;
- mobile quality;
- modernity;
- visual hierarchy;
- brand coherence;
- readability;
- visible conversion clarity;
- model confidence.

A visual score is **subjective AI-assisted analysis**. It cannot overwrite HTTP facts, identity evidence or browser measurements.

---

### 5. Opportunity Intelligence

LeadFlow converts verified evidence into an explainable commercial hypothesis.

Current opportunity types:

| Type | Meaning |
|---|---|
| `NEW_SITE` | No official website was identified after bounded investigation |
| `REBUILD` | Existing website has severe availability/technical problems |
| `REDESIGN` | Existing site works but shows strong modernization potential |
| `OPTIMIZATION` | Site has a reasonable base with visible improvement opportunities |
| `REVIEW_NEEDED` | More evidence or human review is required |
| `LOW_OPPORTUNITY` | Current evidence indicates weak fit for the selected goal |

LeadFlow also distinguishes:

```text
READY   → identity confidence is sufficient for action
VERIFY  → review identity/evidence before approaching the business
```

A company with a broken site may be a stronger commercial opportunity than a company with no site at all — but only when LeadFlow has enough confidence that the site really belongs to that company.

---

## Fulfillment and quality validation

If the operator requests `N` leads, LeadFlow attempts to return `N` **eligible** results, not merely `N` raw records.

The discovery stage tracks:

```text
requested
unique candidates
prequalified candidates
filter rejections
final returned leads
```

When the result is partial, the UI exposes the shortage rather than presenting a false success state.

---

## Requirements

### Core

- Python **3.11+**
- SQLite (included with Python)
- API keys only for the providers you choose to use

The core intentionally relies heavily on the Python standard library.

### Optional browser auditing

- Playwright
- Chromium runtime

### Frontend development

- Node.js / npm
- React 19
- TypeScript
- Vite

See `frontend/package.json` for the exact frontend dependency set.

---

## Installation

### Windows desktop

1. Look for the portable Windows x64 ZIP in [GitHub Releases](https://github.com/GabrielJalmeida/leadflow/releases). This branch is the C0–C1 Alpha candidate; a newly verified executable is not claimed. You can build it from source using the command below.
2. Extract the whole ZIP. Keep `_internal` next to `LeadFlow.exe` and open the executable.
3. Open **Configurações → Provedores e backup** to configure your providers and check which database is active.

The portable package includes its runtime. To **build** it, install Python 3.12 x64 and Node.js 22 LTS, then run this from the repository root in CMD:

```cmd
scripts\build-windows.bat
```

The portable ZIP and SHA-256 file are written to `dist\windows`.

### Develop from source

Install the local API and frontend dependencies from the repository root:

```bash
python -m pip install -e ".[api]"
npm --prefix frontend ci
npm --prefix frontend run build
```

On Windows, use `Iniciar-LeadFlow.cmd` after the frontend build, or `scripts\build-desktop.bat` and `scripts\start-desktop.bat` for the integrated app. For frontend development, run `python -m leadflow_agent api` in one terminal and `npm --prefix frontend run dev` in another. The API uses port 8765 and the Vite dev server uses 5173.

### Browser / UX capability

```bash
python -m pip install -e ".[browser]"
python -m playwright install chromium
```

The optional browser audit uses Chromium in source installations. The portable Windows build supports technical website auditing.

---

## Configuration

The **Configurações → Provedores e backup** panel checks provider connectivity and manages the local database, backups and restoration. On Windows, the managed data directory is `%LOCALAPPDATA%\LeadFlow`. Create a backup from this panel before moving or replacing a database.

LeadFlow uses your own API keys. The Windows desktop can store them in the current user's DPAPI vault. Source installations also support local `.env` configuration. If you move from source to the portable app, check the active database and enter any provider keys previously available only in the source project's `.env`.

Use **Configurações** for editable message and AI prompt templates. To enable optional prompt autofill, open the Chrome or Edge extension manager, enable developer mode and load the [browser extension](browser-extension/) as an unpacked extension. Review the prompt in the destination tab before submitting it.

From a source installation, `python -m leadflow_agent setup` configures credentials and `python -m leadflow_agent doctor` checks the environment.

---

## Quick start

### Basic search

```bat
python -m leadflow_agent search --segment "marcenaria" --city "Praia Grande" --state SP --limit 10 --provider tavily
```

### Search + bounded investigation

```bat
python -m leadflow_agent search --segment "marcenaria" --city "Praia Grande" --state SP --limit 10 --provider tavily --investigate --investigation-limit 3 --investigation-budget 2
```

### Full website intelligence stack

```bat
python -m leadflow_agent search --segment "marcenaria" --city "Praia Grande" --state SP --limit 10 --provider tavily --investigate --investigation-limit 3 --investigation-budget 2 --audit-websites --audit-limit 3 --browser-audit --browser-audit-limit 3 --visual-audit --visual-audit-limit 3
```

### Local API

The local application API is served by FastAPI and binds to localhost for local use.

```bash
python -m leadflow_agent api
```

The React frontend can then use the local application API for search runs, lead lifecycle, queue, follow-ups and configuration.

---

## Search profiles

List profiles:

```bash
python -m leadflow_agent profiles
```

Current profiles include:

```text
balanced
website-sales
new-site
redesign
visual-redesign
ready-only
instagram-first
phone-first
```

Profiles are defaults. Advanced flags can override them.

---

## Advanced filters

LeadFlow supports filtering by:

- website state;
- Instagram presence;
- phone presence;
- email presence;
- `READY` / `VERIFY` state;
- opportunity type;
- minimum Opportunity Score;
- maximum technical score;
- maximum Browser UX score;
- maximum Visual Quality score;
- minimum visual confidence;
- presence of any usable contact channel.

When filters are restrictive, LeadFlow can build a larger candidate pool before filtering instead of pretending that the first `N` discovered businesses are valid matches.

---

## Runtime safety

LeadFlow uses bounded execution rather than open-ended autonomous loops.

Current controls include:

- explicit search/LLM/audit budgets;
- provider capability checks;
- retries with backoff for transient errors;
- circuit breakers;
- cancellation;
- partial-result reporting;
- conservative URL/SSRF-oriented checks for website auditing;
- prompts that treat web content as untrusted input.

The local application also keeps the API bound to localhost for local workflows.

---

## Providers

Current provider adapters include:

```text
Tavily      → web evidence
Brave       → web + local/business discovery
Outscraper  → local/business results
Gemini      → planning, extraction, investigation, conversation, audio transcription and visual quality review
Netlify     → optional verified preview hosting
```

Provider availability depends on the keys configured in your installation.

---

## Security model

LeadFlow is designed around the following boundaries:

- secrets are not part of lead evidence;
- provider credentials should remain local and redacted from public output;
- web pages are treated as untrusted content;
- website auditing uses SSRF-oriented safety checks;
- browser auditing blocks private-network targets;
- local APIs use host/origin safeguards;
- lead identity is conservative by design;
- user actions remain explicit for outreach.

The application does not treat a public phone number as authorization. Automatic first contact is restricted to documented prior permission, with daily limits and stop controls. Uncertain delivery is not repeated automatically. The official Cloud API and experimental local QR connector are independent.

---

## Validation and build

The v14.12 package report records **377 Python tests passed / 1 skipped**, **14 Node tests passed / 1 skipped**, a successful frontend build and Python wheel. These were controlled tests, not real account sends or a newly verified Windows executable. The repository contains source rather than generated build artifacts. See [test report](RELATORIO_TESTES_V14_12.md) and [CI configuration](.github/workflows/ci.yml).

The project includes a Windows packaging workflow. Build a fresh portable executable from the repository root on Windows with Python 3.12 x64 and Node.js 22 LTS:

```bash
scripts\build-windows.bat
```

The package and SHA-256 file are written to `dist\windows`. The GitHub Actions workflow can also package a release when manually triggered by a maintainer. Before replacing an existing installation, create a database backup in **Configurações → Provedores e backup**. The in-app version check is informational and never installs an update automatically.

---

## Roadmap

| Phase | Scope |
|---|---|
| **A–D · Delivered** | Lead research and qualification, sales workspace, onboarding, credential protection and portable Windows packaging. |
| **E · Skipped** | Formal commercial pilot. |
| **F · In progress** | Agent-driven research, qualification, authorized contact, contextual conversation, independent quality approval and preview delivery are implemented; real-world validation of external accounts remains pending. |
| **G · In progress** | Local diagnostics, session recovery and database management are implemented. Secure multi-user hosting, billing, definitive deployment and SaaS scaling remain future work. |

---

## Product direction

The long-term goal is not to become another generic CRM or scraping dashboard.

LeadFlow is being shaped around one high-value workflow:

```text
Find
 ↓
Understand
 ↓
Qualify
 ↓
Contact
 ↓
Follow up
 ↓
Prepare proposal
 ↓
Create site/visual concept
 ↓
Negotiate
 ↓
Win
```

The software should remove repetitive manual work while keeping the final commercial decisions in the operator's hands.

The most important future metric is therefore not raw lead count. It is the efficiency and quality of the path from:

> **new business discovered → meaningful contact → proposal → sale.**

---

## License

MIT — see [`LICENSE`](LICENSE). Third-party dependencies and Agent Office 3D retain their respective licenses. Public visual references are original illustrative concept boards; third-party reference screenshots from earlier local packages are not redistributed here.

---

## Disclaimer

LeadFlow is a research and workflow tool. Search results, AI outputs and commercial classifications require human judgment. The application should not be treated as an authoritative source of business identity, legal status, contact ownership or guaranteed commercial intent.

## Raw Discovery / Leads brutos

A busca oferece dois modos:

- **Leads qualificados**: usa perfil, filtros, investigação e auditorias normalmente.
- **Leads brutos / sem filtros**: retorna candidatos descobertos do segmento/local para inspeção manual, sem aplicar os filtros comerciais do perfil e sem gastar recursos com investigação/auditorias profundas. Sanitização básica, deduplicação e exclusão de leads já presentes na biblioteca continuam ativas.

Use o modo bruto quando a intenção for explorar a cobertura do segmento ou avaliar manualmente empresas que normalmente seriam descartadas pelo workflow de qualificação.
