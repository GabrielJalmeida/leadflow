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

**Current version:** `v0.2.0-alpha.1` (`0.2.0a1` package version)

**Current focus:** desktop alpha for evidence-based prospecting, safer assisted sales and observable outcomes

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
- [Testing](#testing)
- [Roadmap](#roadmap)
- [Product direction](#product-direction)

---

## What is LeadFlow?

LeadFlow is an open-source **lead research, qualification and opportunity intelligence application** designed to find real businesses, investigate them, verify evidence, audit their digital presence and explain **why a company may be a strong commercial opportunity**.

It has now expanded beyond discovery into a local-first sales workflow: persistent lead lifecycle, contact queue, batch queueing, follow-ups, sales pipeline, reusable prompts and AI-assisted preparation of site concepts, visual concepts and prototypes.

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
Queue contacts + follow-ups + sales stages
  ↓
Prepare proposals / concepts with AI
```

The project started from a practical problem: manually prospecting local businesses for web-development services one by one. The current product is therefore optimized first for **the operator who needs to find, contact and follow up with many potential clients without repeating the same manual work every day**.

> **Core safety rule:** false association is worse than missing information.

If LeadFlow is unsure whether a website, phone number or social profile really belongs to the intended company, it prefers to keep the field unresolved instead of attaching potentially wrong data.

---

## Current product focus

The desktop alpha covers the daily prospecting workflow, from identifying businesses to preparing the next sales action. The Windows x64 build has been run successfully by the project owner.

| Workspace | What it does |
|---|---|
| **Descobrir** | Searches by segment and region, with live progress, reviewable evidence and partial results. |
| **Revisar and Pipeline** | Qualifies leads and tracks their sales stage, with reversible actions and interaction history. |
| **Hoje and follow-ups** | Surfaces upcoming and overdue sales actions. |
| **Proposals and prototypes** | Stores briefs, proposals and preview links. Opens the selected AI with a prepared prompt. |
| **Autopilot** | Evaluates saved research with a separate evidence-based commercial score, exposes missing evidence, and prepares durable drafts; single-lead Gemini access is explicitly opt-in. |
| **Results** | Summarizes locally recorded discovery, review, contact, reply, interest, payment and publication activity. |
| **Installation and backup** | Shows the installed version, checks public Windows releases, provides manual download links and creates a copy-safe support diagnostic. |

LeadFlow can prepare WhatsApp messages and queue contacts for review. The operator sends the message and records the outcome.

## Latest improvements

This update focuses on five operational improvements:

1. **Clearer daily starting point:** Hoje directs the operator to review existing leads or search for new ones and puts current WhatsApp, payment and production work in one place.
2. **Safer WhatsApp handoff:** the first message is sent by the operator and must be explicitly confirmed in LeadFlow. The configured agent handles only the bounded response cases in its rules. Unclear requests, changes to price or scope, delivery dates, hosting, contracts and payment decisions remain with the operator; a refusal or request for a person pauses the automated flow.
3. **Results dashboard:** the new Resultados view summarizes events explicitly recorded in LeadFlow. Its percentages compare stage volumes in the same time window; they are directional volume comparisons, not conversion rates for a tracked cohort. Prepared messages are not counted as sent until confirmed.
4. **Manual release check:** Instalação e backup can check public GitHub releases and open the Windows ZIP, checksum and release notes. It does not download, install or replace the running app.
5. **Copy-safe diagnostics and support recovery:** the local diagnostic reports version, basic runtime/database status, configured-provider flags and recovery steps. It excludes lead names, message content, local paths and API keys.

The conversion dashboard depends on the operator confirming real actions and recording outcomes. It describes recorded activity and should not be interpreted as proof that a customer received a message, paid, or published a site unless that event was confirmed in the app.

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

LeadFlow is a **local-first alpha** with a React workspace, a local FastAPI application and a Windows desktop build. The development source includes F.01–F.08 plus the current operational improvements described above. It supports assisted lead review, sales and delivery; persistent simulated conversations; the WhatsApp Cloud API connector; and a local site workbench. The project owner confirmed that the previous portable Windows executable is functional. This source update needs a fresh Windows package before it can be called a verified executable release. Live WhatsApp use still depends on the operator's Meta account, phone, webhook and business configuration.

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
| Durable draft-only Autopilot | ✅ Development slice |
| Automated response detection | 🕒 Later |
| Cloud accounts / login | 🕒 Later |
| Billing / subscriptions | 🕒 Later |
| Automated outreach | 🕒 Later / controlled |

---

## Autopilot (development preview)

1. Open a saved lead with a reviewed, matched/probable identity, no previous contact and an eligible stage.
2. In **Autopilot · Rascunho IA**, choose simulation, create a draft task and resume the globally paused worker.
3. Review the saved draft, task events and invocation usage; copy it manually when appropriate. Recent tasks also appear in **Hoje**.
4. Real Gemini access is separately opt-in. The configured BYOK model is pinned to each task, and a persistent daily reservation limit applies only to Autopilot. Null usage/cost means unknown, not zero; a provider key may incur charges according to its plan.

The model selects a bounded angle/style from non-identifying categorical facts; Python validates the choice and renders from the versioned BRL catalog (R$ 99 creation / R$ 49 monthly). The draft worker saves drafts locally and runs only while the local API is running. Lifecycle updates during assisted operation depend on the operator’s manual confirmations.

Schema 15 adds assisted orders and delivery records and separates real production from simulation. Existing production jobs migrate as simulations. LeadFlow backs up existing databases before migration. To return to an older executable, restore its pre-migration backup and retain a separate copy of the newer database.

---

### Commercial prospecting (F.03)

Open **Autopilot** in the navigation (or **Abrir no Autopilot** on completed research). Choose a saved run, inspect the separate commercial score and its evidence coverage, and save the evaluation. Unknown signals earn no points; the existing lead score remains unchanged. Manual observations require a source reference and are attributed to the operator. No new search or AI quota is consumed.

Use **Testar simulação** to exercise the real task/worker/persistence path in an isolated temporary database, with synthetic data and no network. For real saved leads, review identity and commercial eligibility, select up to twenty eligible leads with current saved assessments, then create simulation drafts and resume the worker. No contact is sent, no stage is changed, and real Gemini is not used by the batch action.

### Simulated conversations (F.04)

In a saved lead, open **Autopilot · Conversa simulada** and enter a sample reply. LeadFlow keeps a local history and classifies explicit Portuguese replies, including questions about price, interest, objections, postponement, refusal and opt-outs. Ambiguous messages and terms outside the catalog go to review.

Follow-up and preliminary proposal drafts require registered interest. The simulator uses the catalog prices and leaves scope and delivery terms for confirmation. A refusal or opt-out closes the simulation. The conversation stays separate from real lead history and requires neither a provider key nor the draft worker.

### Human Gateway (F.05)

1. Register interest in the simulated conversation and save an objective and scope in **Briefing e prévia**.
2. In **Produção**, prepare a concept package. Extract it and take its prompt, brief and skill to your production tool. Import the resulting PNG, then approve it or request adjustments.
3. After approving the concept, confirm a simulated sale and prepare the website package. This package includes the approved concept. Import a static site ZIP with `index.html` at the root.
4. Use **Hoje → Produção assistida · Pendências** to reopen unfinished work. Each submission and its review are kept by version.

The flow uses the existing lead and briefing. It stores bounded PNGs and ZIPs in the backed-up local database. Downloads are attachments for manual review. The production tool is opened manually. The workbench below provides a local check of the `index.html` submitted for review.

### Site workbench (F.06)

In the **Site estático** card, open **Abrir especificação do site** to save the headline, introduction, main section and accent color. The SiteSpec references the saved brief and approved concept and accompanies the production package. You can also download a reusable, static draft generated from the specification.

Use **Revisar site vN** after importing a ZIP. The desktop and mobile previews render a static projection of its root `index.html`, including supported local styles and images. The report checks title, language, viewport, H1, image alt attributes and missing local files. Scripts, forms and external links are inactive in the preview. Review any interaction or behavior separately before a future release.

### Assisted commercial operation (F.07)

1. Start from **Hoje → Revisar leads → Revisar**. The centered review window includes a Google search for the company. Select **Não encontrei site · Avançar** to continue or **Tem site · Ignorar** to exclude an existing website from this prospecting flow.
2. Select **Iniciar no WhatsApp**. A new WhatsApp tab opens with the contact and configured greeting. Review and send the message yourself, then return to LeadFlow and confirm that it was sent. The app does not count a prepared message as a sent contact.
3. Resume the lead in **Hoje → Conversas com clientes**. With WhatsApp Business connected, the LeadFlow records incoming replies automatically and handles clear price, interest and objection messages. When the integration is offline, paste customer replies. Interest enables the choice between a concept PNG and a prototype ZIP, with a starter brief based on the lead. ZIP previews run locally and external prototype publication remains manual.
4. Use the red, yellow and green indicators in **Hoje** for creative work, payment and other activity. Confirm payment against your bank statement. The delivery record tracks the approved site version, public URL and hosting project when you publish it.

### WhatsApp Business connection and promotional image

The desktop remains local. The following environment variables configure the official WhatsApp Cloud API. Set them in the shell that starts LeadFlow. Use your own values from Meta and keep the credentials private.

| Environment variable | Value |
|---|---|
| `LEADFLOW_WA_PHONE_ID` | Meta phone number ID, which differs from the WhatsApp number |
| `LEADFLOW_WA_API_VERSION` | Active Graph API version configured in the Meta app, in `vN.0` format |
| `LEADFLOW_WA_TOKEN` | Cloud API access token with WhatsApp messaging permission for that number |
| `LEADFLOW_WA_APP_SECRET` | Meta app secret used to verify callbacks |
| `LEADFLOW_WA_VERIFY_TOKEN` | Private verification string you choose for the webhook subscription |

For a manual first contact and automatic follow-up on the same number, use an eligible WhatsApp Business account integrated in coexistence mode and verify the account in the Meta dashboard. Keep LeadFlow running. Expose only the exact **GET/POST `/webhooks/whatsapp`** route via a public TLS reverse proxy or tunnel that forwards to the local LeadFlow port. Set the upstream Host to `127.0.0.1`, keep the raw request body and signature header intact, and exclude the route's query strings from access logs. Keep the rest of the desktop API and frontend private. Subscribe the callback to the WhatsApp Business Account's `messages` field and use the same verification string in LeadFlow and Meta.

- In **Configurações → Mensagem padrão → Panfleto e atendimento no WhatsApp**, upload a PNG or JPEG up to 5 MiB. This saves the image locally. Use **Copiar panfleto** in the lead dialog and paste it into WhatsApp Web when using the manual chat.
- For text and image in one first message, configure the name and language of a Meta-approved promotional template with an image header and a fixed body with no variables. Select **Enviar texto e panfleto** once per authorized lead. In this mode, the Meta template supplies the text and LeadFlow uploads the saved panfleto. **Iniciar no WhatsApp** uses the local greeting text as before. The two options are alternative first-contact paths.
- Enter the exact approved offer in Settings and enable automatic replies. LeadFlow begins responding when the Meta webhook receives a reply from a lead linked to this number. For previously opened chats, use **Vincular conversa ao agente**. The service records incoming message IDs locally, does not repeat an uncertain dispatch and uses a conservative limit below the customer-service window.
- The current response logic uses bounded Portuguese rules and the configured offer; it is not open-ended negotiation. It can handle clear price, interest and simple objections. Ambiguous requests, changes to price or scope, delivery dates, hosting, contracts, payment decisions and requests for human assistance are routed to the operator. A refusal or opt-out stops the automated flow. Use **Assumir conversa** to pause the agent for a lead. Confirm bank payments, send production files and publish websites yourself.

Meta references are available in the [WhatsApp Business documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/), the [business messaging policy](https://whatsappbusiness.com/policy/) and [webhook verification documentation](https://developers.facebook.com/docs/graph-api/webhooks/getting-started).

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

The queue is intentionally **not an automatic sender**. The user remains responsible for the final send action.

### Follow-ups

Follow-ups are stored against the lead, with a scheduled date/time and note. This makes the daily workflow explicit instead of relying on memory:

```text
Contacted
  ↓
Schedule follow-up
  ↓
Follow-up due
  ↓
Review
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

1. Look for the portable Windows x64 ZIP in [GitHub Releases](https://github.com/GabrielJalmeida/leadflow/releases). You can also build it from source using the command below.
2. Extract the whole ZIP. Keep `_internal` next to `LeadFlow.exe` and open the executable.
3. Open **Instalação e backup** to configure your providers and check which database is active.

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
```

On Windows, use `scripts\build-desktop.bat` and `scripts\start-desktop.bat` for the integrated app. For frontend development, run `python -m leadflow_agent api` in one terminal and `npm --prefix frontend run dev` in another. The API uses port 8765 and the Vite dev server uses 5173.

### Browser / UX capability

```bash
python -m pip install -e ".[browser]"
python -m playwright install chromium
```

The optional browser audit uses Chromium in source installations. The portable Windows build supports technical website auditing.

---

## Configuration

The **Instalação e backup** panel checks provider connectivity and manages the local database, backups and restoration. On Windows, the managed data directory is `%LOCALAPPDATA%\LeadFlow`. Create a backup from this panel before moving or replacing a database.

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
Gemini      → planning, extraction, investigation and optional visual analysis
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

The application does **not** silently send outreach messages.

---

## Validation and build

The project includes a Windows packaging workflow. Build a fresh portable executable from the repository root on Windows with Python 3.12 x64 and Node.js 22 LTS:

```bash
scripts\build-windows.bat
```

The package and SHA-256 file are written to `dist\windows`. The GitHub Actions workflow can also package a release when manually triggered by a maintainer. Before replacing an existing installation, create a database backup in **Instalação e backup**. The in-app version check is informational and never installs an update automatically.

---

## Roadmap

| Phase | Scope |
|---|---|
| **A–D · Delivered** | Lead research and qualification, sales workspace, onboarding, credential protection and portable Windows packaging. |
| **E · Skipped** | Formal commercial pilot. |
| **F · In progress** | F.01–F.08 cover evidence-based prospecting through assisted WhatsApp and delivery. This update adds recorded-operation metrics and improves the first-contact confirmation, daily worklist, release information and support diagnostics. Meta production setup and real-world commercial operation still depend on the owner's account and configuration. |
| **G · In progress** | The first operational support slice now includes a manual release check and local diagnostics. Secure multi-user hosting, authentication, billing, automated deployment and SaaS scaling remain future work. |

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

MIT — see [`LICENSE`](LICENSE).

---

## Disclaimer

LeadFlow is a research and workflow tool. Search results, AI outputs and commercial classifications require human judgment. The application should not be treated as an authoritative source of business identity, legal status, contact ownership or guaranteed commercial intent.

## Raw Discovery / Leads brutos

A busca oferece dois modos:

- **Leads qualificados**: usa perfil, filtros, investigação e auditorias normalmente.
- **Leads brutos / sem filtros**: retorna candidatos descobertos do segmento/local para inspeção manual, sem aplicar os filtros comerciais do perfil e sem gastar recursos com investigação/auditorias profundas. Sanitização básica, deduplicação e exclusão de leads já presentes na biblioteca continuam ativas.

Use o modo bruto quando a intenção for explorar a cobertura do segmento ou avaliar manualmente empresas que normalmente seriam descartadas pelo workflow de qualificação.
