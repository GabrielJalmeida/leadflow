export type LifecycleStatus = 'new' | 'queued' | 'contacted' | 'accepted' | 'ignored' | 'hidden' | 'awaiting_response' | 'responded' | 'proposal_sent' | 'negotiating' | 'won' | 'lost'

export type RunStatus =
  | 'queued'
  | 'running'
  | 'cancelling'
  | 'completed'
  | 'partial_budget'
  | 'partial_results'
  | 'cancelled'
  | 'failed'

export type InstallationProvider = 'gemini' | 'tavily' | 'brave' | 'outscraper'

export type InstallationPreferences = {
  provider: 'auto' | 'tavily' | 'brave' | 'outscraper'
  search_cap: number
  llm_cap: number
}

export type ConversionMetrics = { days: number; since: string; stages: Array<{ key: string; label: string; count: number; volume_vs_previous_stage: number | null }>; reply_intents: Array<{ intent: string; label: string; count: number }>; closing_notes: string[]; recording_note: string }

export type DesktopReleaseCheck = {
  current_version: string
  status: 'no_release' | 'update_available' | 'current' | 'local_newer' | 'unavailable'
  message?: string
  release: null | {
    tag: string
    version: string
    name: string
    published_at: string
    url: string
    package_name: string
    package_url: string | null
    checksum_name: string | null
    checksum_url: string | null
  }
}

export type SetupDiagnostics = {
  version: string
  platform: string
  python: string
  desktop_mode: boolean
  database_ready: boolean
  database_schema: number | null
  saved_leads: number | null
  backup_count: number
  windows_credential_vault: boolean
  credential_problem: boolean
  providers_configured: Record<InstallationProvider, boolean>
  recovery_steps: string[]
  privacy_note: string
}

export type InstallationStatus = {
  version: string
  completed: boolean
  first_run: boolean
  secure_storage: boolean
  credential_error: string | null
  providers: Record<InstallationProvider, { source: 'environment' | 'dotenv' | 'protected' | 'missing'; configured: boolean }>
  preferences: InstallationPreferences
  limits_saved: boolean
  python: { version: string; browser_audit: boolean }
  data: {
    root: string
    database: string
    backup_directory: string
    logs: string
    artifacts: string
    cache: string
    metadata: { schema: number; leads: number } | null
    problem: string | null
    env_override: boolean
    previous_database: string | null
    pending: { mode: 'move' | 'restore' | 'new' | 'select'; path: string } | null
    pending_error: string | null
    backups: Array<{ name: string; path: string }>
  }
}

export type Health = {
  status: string
  api_version: string
  database_ready?: boolean
  frontend_contract_version: string
  configured: {
    gemini: boolean
    tavily: boolean
    brave: boolean
    outscraper: boolean
  }
}

export type SegmentCatalog = {
  groups: Array<{
    category: string
    items: Array<{ slug: string; label: string; aliases: string[] }>
  }>
  free_text_allowed: boolean
}

export type ProfileCatalog = {
  items: Array<{ slug: string; label: string; description: string }>
}

export type ProviderCatalog = {
  items: Array<{
    slug: string
    label: string
    roles: string[]
    capabilities: string[]
    byok: boolean
    configured: boolean
  }>
}

export type ProposalDraft = {
  offer_title: string
  proposal_text: string
  price: string
  delivery_time: string
  notes: string
}

export type SavedProposal = ProposalDraft & { revision: number }

export type LeadEvidence = {
  field: string
  kind: string
  source: string
  url: string | null
  detail: string
  observed_at: string
}

export type LeadReview = { status: 'reviewed' | 'needs_more'; note: string; reviewed_at: string }
export type LeadBrief = { objective: string; scope: string; preview_url: string }
export type SavedBrief = LeadBrief & { revision: number }
export type TemplateVersion = {
  id: number
  saved_at: string
  templates: Partial<Pick<LeadFlowSettings, 'contact_message_template' | 'site_text_prompt_template' | 'visual_prompt_template' | 'prototype_prompt_template'>>
}

export type LeadCard = {
  lead_key?: string
  name: string
  segment?: string | null
  evidence?: LeadEvidence[]
  review?: LeadReview | null
  archive?: { token: string; previous_status: LifecycleStatus } | null
  location: { city?: string; state?: string; country?: string }
  contact: { phone?: string | null; email?: string | null; socials?: string[] }
  contact_channels?: {
    instagram_url: string | null
    whatsapp_number: string | null
    whatsapp_source: 'explicit' | 'mobile_candidate' | 'phone_candidate' | null
  }
  website: {
    url?: string | null
    status?: string
    technical_score?: number | null
    browser_ux_score?: number | null
    visual_score?: number | null
  }
  identity: { status?: string; confidence?: number }
  lifecycle?: { status: LifecycleStatus; note?: string; last_contacted_at?: string | null; updated_at?: string; follow_up_at?: string | null; follow_up_note?: string }
  opportunity: {
    score?: number
    type?: string
    actionable?: boolean
    service_fit?: string
    reasons?: string[]
    cautions?: string[]
  }
}

export type ResearchContract = {
  contract_version: string
  run: {
    status: string
    stop_reason?: string | null
    started_at?: string
    finished_at?: string
    requested_results?: number
    returned_results?: number
    quota_fulfilled?: boolean
    shortfall?: number
    discovery?: {
      queries_executed?: number
      unique_candidates?: number
      existing_leads_skipped?: number
      prequalified_candidates?: number
      source_results_seen?: number
      duplicates_removed?: number
      quality_rejected?: number
    }
    quality?: {
      filter_candidates_seen?: number
      filter_rejected?: number
      filter_rejection_reasons?: Record<string, number>
      errors?: string[]
    }
    usage?: {
      search_calls?: number
      llm_calls?: number
      website_audits?: number
      browser_audits?: number
      visual_audits?: number
    }
  }
  goal: { segment?: string; city?: string; state?: string; country?: string }
  leads: LeadCard[]
}

export type RunProgress = {
  stage: string
  completed: number
  total: number | null
  candidates: number
  eligible: number | null
  queries: number
  budget: Record<string, { used: number; limit: number }>
}

export type RunSnapshot = {
  id: string
  status: RunStatus
  created_at: string
  started_at?: string | null
  finished_at?: string | null
  provider?: string | null
  db_run_id?: number | null
  progress?: RunProgress | null
  error?: { code: string; message: string; retryable?: boolean } | null
}

export type SearchPayload = {
  segment: string
  city: string
  state: string
  country: string
  limit: number
  max_queries: number
  profile: string
  provider: 'auto' | 'tavily' | 'brave' | 'outscraper'
  no_ai: boolean
  require_phone: boolean
  filter_pool_multiplier: number
  contact_strategy: 'digital-first' | 'multichannel'
  fulfill_quota: boolean
  use_cache: boolean
  refresh_cache: boolean
  cache_ttl_days: number
  use_memory: boolean
  exclude_existing_leads?: boolean
  raw_discovery?: boolean
  filters: {
    website?: 'any' | 'unknown' | 'present' | 'not_found' | 'unreachable'
    instagram?: 'any' | 'present' | 'missing'
    phone?: 'any' | 'present' | 'missing'
    email?: 'any' | 'present' | 'missing'
    readiness?: 'any' | 'ready' | 'verify'
    min_opportunity_score?: number
    require_any_contact: boolean
  }
  features: {
    investigate: boolean
    investigation_limit: number
    investigation_budget: number
    audit_websites: boolean
    audit_limit: number
    audit_timeout: number
    browser_audit: boolean
    browser_audit_limit: number
    browser_timeout: number
    visual_audit: boolean
    visual_audit_limit: number
  }
  budgets: {
    max_search_calls: number
    max_llm_calls: number
    max_website_audits: number
    max_browser_audits: number
    max_visual_audits: number
  }
}

export type ContactPreparation = {
  channel: 'whatsapp' | 'whatsapp_test' | 'instagram' | 'none'
  label: string
  message: string
  whatsapp_number?: string | null
  whatsapp_url?: string | null
  instagram_url?: string | null
  whatsapp_source?: string | null
}

export type LibraryResponse = { leads: LeadCard[]; count: number }
export type FollowUpItem = { lead_key: string; follow_up_at: string; note?: string; lead: LeadCard }
export type FollowUpResponse = { items: FollowUpItem[]; count: number }
export type LeadInteraction = { id: number; lead_key: string; occurred_at: string; kind: string; channel: string; outcome: string; note: string }
export type InteractionResponse = { items: LeadInteraction[] }
export type QueueItem = {
  triage?: {score:number;reason:string} | null
  lead_key: string
  queued_at: string
  status: 'queued' | 'done' | 'ignored' | 'hidden'
  message?: string | null
  last_action_at?: string | null
  lead: LeadCard
}
export type QueueResponse = { items: QueueItem[]; count: number; usage?:{sent:number;reserved:number;limit:number} }


export type LeadFlowSettings = {
  contact_message_template: string
  site_text_prompt_template: string
  visual_prompt_template: string
  prototype_prompt_template: string
  text_ai: 'chatgpt' | 'gemini' | 'claude'
  image_ai: 'chatgpt' | 'gemini' | 'midjourney'
  prototype_ai: 'chatgpt' | 'gemini' | 'v0' | 'lovable' | 'claude'
}

export type AutomationState = 'queued' | 'running' | 'retry_scheduled' | 'blocked' | 'succeeded' | 'failed' | 'cancelled'
export type AutomationMode = 'simulation' | 'gemini'
export type AutomationPolicy = { paused: boolean; real_enabled: boolean; daily_limit: number }
export type AutomationTask = {
  id: string; lead_key: string; state: AutomationState; mode: AutomationMode; model: string
  revision: number; generation: number; attempts: number; created_at: string; updated_at: string
  run_after: string; error_code: string | null; cancel_requested: number
  result: { message: string; angle: string; style: string; evidence_ids: string[]; catalog: { currency: string; creation_minor: number; monthly_minor: number } } | null
  events?: { kind: string; occurred_at: string; detail: string | null }[]
  invocations?: { attempt: number; provider: string; model: string; status: string; total_tokens: number | null; cost_minor: number | null }[]
}

export type CommercialCriterion = {
  criterion: string; label: string; weight: number; points: number
  status: 'confirmed' | 'absent' | 'unknown'; origin: 'research' | 'operator' | 'none'
  reference: { reference?: string; source?: string; detail?: string; url?: string; observed_at?: string; rating?: number; review_count?: number } | null
}
export type ProspectingRun = { id: number; segment: string; city: string; state?: string; finished_at: string; run_status: string; requested_limit: number; lead_count: number; assessed_count: number }
export type ProspectingItem = {
  lead: LeadCard
  assessment: { version: string; score: number; coverage: number; band: 'high' | 'investigate' | 'low'; identity_ok: boolean; criteria: CommercialCriterion[] }
  assessment_state: 'saved' | 'stale' | 'preview'
  assessed_at: string | null; draft_eligible: boolean; blocker: string | null
  latest_task: { id: string; state: AutomationState; mode: AutomationMode } | null
}
export type ProspectingView = { run_id: number; version: string; items: ProspectingItem[]; counts: { leads: number; assessed: number; eligible: number; high: number; investigate: number; low: number; drafts_succeeded: number } }
export type DraftBatch = { created: number; existing: number; blocked: number; items: { lead_key: string; status: 'created' | 'existing' | 'blocked'; task_id?: string; reason?: string }[] }

export type SimulatedConversationState = 'open' | 'interested' | 'review' | 'deferred' | 'declined' | 'opted_out'
export type SimulatedConversationAction = { action: 'reply'; text: string } | { action: 'follow_up' | 'proposal' }
export type SimulatedConversation = {
  state: SimulatedConversationState
  revision: number
  has_older_entries: boolean
  entries: {
    id: number
    action: SimulatedConversationAction['action']
    incoming: string | null
    intent: 'opt_out' | 'decline' | 'review' | 'later' | 'objection' | 'price' | 'interest' | null
    draft: string | null
    state: SimulatedConversationState
    created_at: string
  }[]
}

export type ProductionKind = 'concept' | 'site'
export type ProductionState = 'waiting_human' | 'in_review' | 'revision_requested' | 'approved'
export type ProductionSource = 'chatgpt' | 'local'
export type ProductionSummary = {
  id: string
  lead_key: string
  kind: ProductionKind
  mode: ProductionMode
  state: ProductionState
  revision: number
  parent_id: string | null
  created_at: string
  updated_at: string
}
export type ProductionJob = ProductionSummary & {
  context: {
    company: string; segment: string | null; city: string | null; state: string | null
    objective: string; scope: string; brief_revision: number
  }
  artifacts: {
    version: number; sha256: string; size: number; source: ProductionSource
    created_at: string; decision: 'approve' | 'changes' | null; review_note: string; reviewed_at: string | null
  }[]
}
export type LeadProduction = {
  site_authorized: boolean
  has_brief: boolean
  conversation_state: SimulatedConversationState
  items: ProductionJob[]
}

export type SiteSpecSettings = {
  content?: string
  headline: string
  intro: string
  accent: string
  section: 'about' | 'services' | 'portfolio'
}
export type SiteSpec = {
  site_id: string
  revision: number
  editable: boolean
  settings: SiteSpecSettings
}
export type SiteReport = {
  title: string
  language_declared: boolean
  viewport_declared: boolean
  h1_count: number
  images_without_alt: number
  inactive_links: number
  missing_local_paths: string[]
  limited_assets: boolean
}

export type ProductionMode = 'simulation' | 'real'
export type OperationChannel = 'email' | 'instagram' | 'whatsapp' | 'other'
export type WebsiteReview = 'unknown' | 'exists' | 'none_verified'
export type OperationState = 'approved' | 'contacted' | 'interested' | 'opted_out' | 'declined'
export type OperationPayment = 'none' | 'awaiting_payment' | 'paid'
type CommercialProposal = { offer_title: string; proposal_text: string; price: string; delivery_time: string }
export type OperationAction =
  | { action: 'approve'; channel: OperationChannel; website_review: WebsiteReview; website_reference: string; whatsapp_authorized: boolean }
  | { action: 'sent'; sent_verified: true; message?:string }
  | { action: 'reply'; text: string }
  | { action: 'interest' | 'outgoing' | 'stop' | 'maintenance'; note: string }
  | { action: 'accept'; proposal_revision: number; amount_minor: number; reference: string }
  | { action: 'payment'; amount_minor: number; reference: string; bank_verified: true }
  | { action: 'publish'; artifact_version: number; url: string; hosting_reference: string; published_verified: true }
  | { action: 'rollback'; deployment_id: number; rollback_verified: true }

export type CommercialOperation = {
  can_approve: boolean
  order: {
    revision: number; channel: OperationChannel; website_review: WebsiteReview; website_reference: string
    contact_state: OperationState; payment_state: OperationPayment; proposal_revision: number | null
    accepted_proposal: (CommercialProposal & { amount_minor: number }) | null
  } | null
  proposal: (CommercialProposal & { revision: number }) | null
  events: { id: number; kind: OperationAction['action']; created_at: string;
    data: { text?: string; draft?: string; intent?: string; note?: string; reference?: string } }[]
  deployments: { id: number; artifact_version: number; url: string; hosting_reference: string; kind: 'publish' | 'rollback'; created_at: string }[]
  site: { state: ProductionState; version: number | null } | null
}
export type CommercialPending = {
  lead_key: string; contact_state: OperationState; payment_state: OperationPayment; whatsapp_notice?: string | null
}
export type WhatsAppPreferences = {
  configured: boolean; enabled: boolean; offer: string; template_name: string; template_language: string; has_flyer: boolean
}
export type WhatsAppThread = {
  configured: boolean; enabled: boolean; bound: boolean; paused: boolean; notice: string | null;
  flyer_status: 'queued' | 'sending' | 'sent' | 'failed' | 'uncertain' | 'cancelled' | null
}
export type CommercialApproach = { channel: OperationChannel; message: string; url: string | null; mode?: "inspect_local"; local_state?: string }
