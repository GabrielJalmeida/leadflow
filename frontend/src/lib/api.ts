import type {
  ContactPreparation, LibraryResponse, LifecycleStatus, QueueResponse, FollowUpResponse,
  LeadFlowSettings, InteractionResponse, Health, LeadCard, ProfileCatalog, ProviderCatalog,
  ResearchContract, RunSnapshot, SearchPayload, SegmentCatalog, ProposalDraft, SavedProposal, LeadReview, LeadBrief, SavedBrief, TemplateVersion,
  InstallationProvider, InstallationPreferences, InstallationStatus, DesktopReleaseCheck, SetupDiagnostics, AutomationTask, AutomationPolicy, AutomationMode, ProspectingRun, ProspectingView, DraftBatch,
  SimulatedConversation, SimulatedConversationAction, LeadProduction, ProductionJob, ProductionKind, ProductionSource, ProductionSummary, SiteSpec, SiteSpecSettings, SiteReport,
  ProductionMode, CommercialApproach, CommercialOperation, CommercialPending, OperationAction, WhatsAppPreferences, WhatsAppThread, ConversionMetrics,
} from './types'

const API_BASE = (import.meta.env.VITE_LEADFLOW_API || '/api/v1').replace(/\/+$/, '')
export class ApiError extends Error {
  constructor(message: string, public status: number, public detail?: unknown) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new ApiError('Não foi possível conectar à API local. Verifique se o LeadFlow está em execução.', 0)
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = body?.detail ?? body
    const message = typeof detail === 'string' ? detail : typeof detail?.message === 'string' ? detail.message : `LeadFlow API respondeu ${response.status}`
    throw new ApiError(message, response.status, detail)
  }
  if (body === null) throw new ApiError('A API local retornou uma resposta inválida. Verifique a configuração e a versão do backend.', response.status)
  return body as T
}

export type WhatsAppConnection = {
  configured: boolean
  windows: boolean
  source: 'windows' | 'environment' | 'off' | 'error'
  phone_id: string
  version: string
  signals: Partial<Record<'number' | 'name' | 'checked' | 'challenge' | 'incoming' | 'subscribed', string>>
}

export type Tunnel = { installed: boolean; running: boolean; url: string; error: string }
export type Assistant = { ai: boolean; available: boolean; instructions: string; limit: number; calls: number }
type WhatsAppRow = {preview: string; lead_key: string; name: string; paused: number; notice: string | null; updated_at: string; contact_state: string; payment_state: string}

const connectionPath = '/whatsapp/connection'
export type Mission = {
  id: string; segment: string; city: string; state: string; calls: number; target: number; hour: number | null; days?: number[]; offset?:number|null
  auto_queue?:boolean; min_score?:number; ai: boolean; instagram: boolean; no_site: boolean; preview: boolean; provider: string
}
type Cycle = {
  id: number; run_id: number | null; state: string; note: string; started_at: string; finished_at?:string|null; cost?:number|null; total: number; queued_total?: number
  usage: Record<string, number>; run_status: string | null; progress?: {candidates: number; queries: number}
}
type Candidate = {
  lead: LeadCard; score: number; explanation: string; draft: string | null; notice: string | null
  contact_state: string | null; payment_state: string | null; production: string | null; preview_error: string | null
}
export type Budget = {policy: Record<string,number|null>;used:Record<string,number>;day:string}
type MissionBoard = {budget:Budget;warning: string; items: {spec: Mission; state: string; calendar:{next:string;missed:number;due:boolean}; cycles: Cycle[]}[]}
export type OfficeData = {
  ready:boolean; warning:string; working:string|null; observed:string; providers:string[]
  missions: {id:string; spec:Mission; state:string; stage:string|null; note:string; started_at:string|null; due:boolean;
    found:number; fresh:number; pending:number; previews:number; progress?:{candidates:number;queries:number}|null}[]
  channel:{configured:boolean;enabled:boolean;offer:boolean;attention:number;queued:number;sending:number;ai:boolean;limit:number;calls:number}
  feed:{at_time:string;role:string;subject:string;label:string}[]
}
export const api = {
  delivery: (key:string,version:number)=>API_BASE+'/autopilot/projects/client/'+encodeURIComponent(key)+'/delivery/'+version,
  office: () => request<OfficeData>('/autopilot/office',{cache:'no-store'}),
  missions: () => request<MissionBoard>('/autopilot/agency'),
  candidates: (id:string) => request<{items: Candidate[]}>('/autopilot/agency/' + id),
  launch: (mission: Mission) => request<{id:string}>('/autopilot/agency', {method:'POST', body:JSON.stringify(mission)}),
  control: ({id,action}:{id:string; action:string}) => request(action==='now'?'/autopilot/calendar/'+id:'/autopilot/agency/' + id + '/' + action,{method:'POST',body:'{}'}),
  tunnel: () => request<Tunnel>('/whatsapp/tunnel'),
  toggleTunnel: (start: boolean) => request<Tunnel>('/whatsapp/tunnel', { method: start ? 'POST' : 'DELETE', body: '{}' }),
  assistant: () => request<Assistant>('/whatsapp/agent'),
  saveAssistant: (values: Pick<Assistant, 'ai' | 'instructions' | 'limit'>) => request<Assistant>('/whatsapp/agent', { method: 'PUT', body: JSON.stringify(values) }),
  inbox: () => request<{ items: WhatsAppRow[] }>('/whatsapp/inbox'),
  inboxLead: (key: string) => request<LeadCard>('/whatsapp/inbox/' + encodeURIComponent(key)),
  connection: () => request<WhatsAppConnection>(connectionPath, { cache: 'no-store' }),
  saveConnection: (values: Record<string, string>) => request<WhatsAppConnection>(connectionPath, { method: 'PUT', body: JSON.stringify(values) }),
  disconnect: () => request<WhatsAppConnection>(connectionPath, { method: 'DELETE', headers: { 'Content-Type': 'application/json' } }),
  checkConnection: () => request<WhatsAppConnection>(connectionPath + '/check', { method: 'POST', body: '{}' }),
  subscribeConnection: (waba: string) => request<WhatsAppConnection>(connectionPath + '/subscribe?waba=' + encodeURIComponent(waba), { method: 'POST', body: '{}' }),
  autopilotDiagnostic: () => request<{ ok: boolean; state: string; mode: string; result: { message: string } | null; events: string[]; isolated: boolean; network_calls: number }>('/autopilot/prospecting/simulation-check', { method: 'POST', body: '{}' }),
  prospectingRuns: () => request<{ items: ProspectingRun[] }>('/autopilot/prospecting/runs'),
  conversionMetrics: (days: number) => request<ConversionMetrics>(`/autopilot/metrics?days=${days}`),
  prospectingRun: (id: number) => request<ProspectingView>(`/autopilot/prospecting/runs/${id}`),
  evaluateProspecting: (id: number) => request<ProspectingView>(`/autopilot/prospecting/runs/${id}/evaluate`, { method: 'POST', body: '{}' }),
  observeProspecting: (leadKey: string, observation: { criterion: string; status: 'confirmed' | 'absent' | 'unknown'; reference: string }) => request(`/autopilot/prospecting/leads/${encodeURIComponent(leadKey)}/observations`, { method: 'POST', body: JSON.stringify(observation) }),
  prospectingDrafts: (id: number, leadKeys: string[]) => request<DraftBatch>(`/autopilot/prospecting/runs/${id}/drafts`, { method: 'POST', body: JSON.stringify({ lead_keys: leadKeys }) }),

  simulatedConversation: (leadKey: string) =>
    request<SimulatedConversation>(`/autopilot/conversations/${encodeURIComponent(leadKey)}`),
  recordSimulatedConversation: (leadKey: string, action: SimulatedConversationAction & { revision: number; request_id: string }) =>
    request<SimulatedConversation>(`/autopilot/conversations/${encodeURIComponent(leadKey)}`,
      { method: 'POST', body: JSON.stringify(action) }),
  operationForLead: (leadKey: string) =>
    request<CommercialOperation>(`/autopilot/ops/leads/${encodeURIComponent(leadKey)}`),
  pendingOperations: () => request<{ items: CommercialPending[] }>('/autopilot/ops/pending'),
  whatsAppSettings: () => request<WhatsAppPreferences>('/whatsapp/settings'),
  saveWhatsAppSettings: (settings: Pick<WhatsAppPreferences, 'enabled' | 'offer' | 'template_name' | 'template_language'>) =>
    request<WhatsAppPreferences>('/whatsapp/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  whatsAppFlyerUrl: () => `${API_BASE}/whatsapp/flyer`,
  saveWhatsAppFlyer: (file: File) =>
    request<{ ok: boolean }>('/whatsapp/flyer', { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }),
  deleteWhatsAppFlyer: () => request<{ ok: boolean }>('/whatsapp/flyer', { method: 'DELETE', headers: { 'Content-Type': 'application/json' } }),
  whatsAppThread: (key: string) => request<WhatsAppThread>(`/whatsapp/leads/${encodeURIComponent(key)}`),
  pauseWhatsApp: (key: string, paused: boolean) =>
    request<WhatsAppThread>(`/whatsapp/leads/${encodeURIComponent(key)}/pause`, { method: 'POST', body: JSON.stringify({ paused }) }),
  sendWhatsAppFlyer: (key: string) =>
    request<WhatsAppThread>(`/whatsapp/leads/${encodeURIComponent(key)}/flyer`, { method: 'POST', body: JSON.stringify({ authorized: true }) }),
  startWhatsApp: (leadKey: string) =>
    request<CommercialApproach>(`/autopilot/ops/leads/${encodeURIComponent(leadKey)}/start-whatsapp`,
      { method: 'POST', body: '{}' }),
  prepareApproach: (leadKey: string) =>
    request<CommercialApproach>(`/autopilot/ops/leads/${encodeURIComponent(leadKey)}/approach`),
  recordOperation: (leadKey: string, revision: number, action: OperationAction) =>
    request<{ operation: CommercialOperation; lead: LeadCard }>(`/autopilot/ops/leads/${encodeURIComponent(leadKey)}`,
      { method: 'POST', body: JSON.stringify({ revision, ...action }) }),
  productionForLead: (leadKey: string, mode: ProductionMode) =>
    request<LeadProduction>(`/autopilot/production/leads/${encodeURIComponent(leadKey)}?mode=${mode}`),
  pendingProduction: () => request<{ items: ProductionSummary[] }>('/autopilot/production/pending'),
  createProduction: (leadKey: string, kind: ProductionKind, confirm_simulated_sale: boolean, mode: ProductionMode, sales_preview = false) =>
    request<ProductionJob>(`/autopilot/production/leads/${encodeURIComponent(leadKey)}`,
      { method: 'POST', body: JSON.stringify({ kind, confirm_simulated_sale, mode, sales_preview }) }),
  productionPackageUrl: (id: string) => `${API_BASE}/autopilot/production/requests/${encodeURIComponent(id)}/package`,
  productionArtifactUrl: (id: string, version: number) =>
    `${API_BASE}/autopilot/production/requests/${encodeURIComponent(id)}/artifacts/${version}`,
  importProduction: (job: ProductionJob, source: ProductionSource, file: File) =>
    request<ProductionJob>(`/autopilot/production/requests/${encodeURIComponent(job.id)}/artifact?revision=${job.revision}&source=${source}`,
      { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file }),
  reviewProduction: (job: ProductionJob, decision: 'approve' | 'changes', note: string) =>
    request<ProductionJob>(`/autopilot/production/requests/${encodeURIComponent(job.id)}/review`,
      { method: 'POST', body: JSON.stringify({ revision: job.revision, decision, note }) }),
  siteSpec: (id: string) => request<SiteSpec>(`/autopilot/production/requests/${encodeURIComponent(id)}/site-spec`),
  saveSiteSpec: (id: string, revision: number, fields: SiteSpecSettings) =>
    request<SiteSpec>(`/autopilot/production/requests/${encodeURIComponent(id)}/site-spec`, {
      method: 'PUT', body: JSON.stringify({ ...fields, revision }),
    }),
  siteDraftUrl: (id: string) => `${API_BASE}/autopilot/production/requests/${encodeURIComponent(id)}/site-draft`,
  sitePreviewUrl: (id: string, version?: number) =>
    `${API_BASE}/autopilot/production/requests/${encodeURIComponent(id)}/site-preview${version ? `?version=${version}` : ''}`,
  siteReport: (id: string, version?: number) =>
    request<SiteReport>(`/autopilot/production/requests/${encodeURIComponent(id)}/site-report${version ? `?version=${version}` : ''}`),
  automationPolicy: () => request<AutomationPolicy>('/autopilot/settings'),
  saveAutomationPolicy: (policy: AutomationPolicy) => request<AutomationPolicy>('/autopilot/settings', { method: 'PUT', body: JSON.stringify(policy) }),
  automationTasks: (leadKey?: string) => request<{ items: AutomationTask[] }>(`/autopilot/tasks${leadKey ? `?lead_key=${encodeURIComponent(leadKey)}` : ''}`),
  automationTask: (id: string) => request<AutomationTask>(`/autopilot/tasks/${encodeURIComponent(id)}`),
  createAutomationTask: (leadKey: string, requestId: string, mode: AutomationMode, generation = 0) => request<AutomationTask>('/autopilot/tasks', { method: 'POST', body: JSON.stringify({ lead_key: leadKey, request_id: requestId, mode, generation }) }),
  automationAction: (task: AutomationTask, action: 'cancel' | 'release') => request<AutomationTask>(`/autopilot/tasks/${encodeURIComponent(task.id)}/${action}`, { method: 'POST', body: JSON.stringify({ revision: task.revision }) }),

  health: () => request<Health>('/health'),
  installation: () => request<InstallationStatus>('/setup'),
  saveProviderKey: (provider: InstallationProvider, key: string) => request<{ saved: boolean }>(`/setup/providers/${provider}`, { method: 'PUT', body: JSON.stringify({ key }) }),
  removeProviderKey: (provider: InstallationProvider) => request<{ removed: boolean }>(`/setup/providers/${provider}`, { method: 'DELETE' }),
  testProvider: (provider: InstallationProvider) => request<{ ok: boolean; message: string }>(`/setup/providers/${provider}/test`, { method: 'POST', body: '{}' }),
  recoverKeys: () => request<{ recovered: boolean }>('/setup/recover-credentials', { method: 'POST', body: '{}' }),
  saveInstallationPreferences: (preferences: InstallationPreferences) => request<{ saved: boolean }>('/setup/preferences', { method: 'PUT', body: JSON.stringify(preferences) }),
  finishInstallation: () => request<{ completed: boolean }>('/setup/complete', { method: 'POST', body: '{}' }),
  createBackup: () => request<{ name: string; path: string }>('/setup/backup', { method: 'POST', body: '{}' }),
  checkDesktopUpdates: () => request<DesktopReleaseCheck>('/setup/check-updates', { method: 'POST', body: '{}' }),
  setupDiagnostics: () => request<SetupDiagnostics>('/setup/diagnostics'),
  scheduleDataChange: (mode: 'move' | 'restore' | 'new' | 'select', path: string) => request<{ restart_required: boolean }>('/setup/data-change', { method: 'POST', body: JSON.stringify({ mode, path }) }),
  cancelDataChange: () => request<{ cancelled: boolean }>('/setup/data-change', { method: 'DELETE' }),
  segments: () => request<SegmentCatalog>('/catalog/segments'),
  profiles: () => request<ProfileCatalog>('/catalog/profiles'),
  providers: () => request<ProviderCatalog>('/catalog/providers'),
  startRun: (payload: SearchPayload) => request<RunSnapshot>('/runs', { method: 'POST', body: JSON.stringify(payload) }),
  getRun: (runId: string) => request<RunSnapshot>(`/runs/${encodeURIComponent(runId)}`),
  getResult: async (runId: string) => {
    const response = await request<{ id: string; status: string; result: ResearchContract | null }>(`/runs/${encodeURIComponent(runId)}/result`)
    return response.result
  },
  cancelRun: (runId: string) => request<RunSnapshot>(`/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }),
  listLeads: (status: LifecycleStatus | 'all' = 'all') => request<LibraryResponse>(`/leads?status_filter=${encodeURIComponent(status)}`),
  getQueue: () => request<QueueResponse>('/queue'),
  updateLifecycle: (leadKey: string, status: LifecycleStatus, note = '') => request<{ lead: LeadCard }>(`/leads/${encodeURIComponent(leadKey)}/lifecycle`, { method: 'POST', body: JSON.stringify({ status, note }) }),
  enqueue: (leadKey: string, message?: string) => request<{ lead_key: string; status: string; lead: LeadCard }>(`/leads/${encodeURIComponent(leadKey)}/queue`, { method: 'POST', body: JSON.stringify({ message: message || null }) }),
  restoreLead: (leadKey: string, token: string) => request<{ lead: LeadCard }>(
    `/leads/${encodeURIComponent(leadKey)}/restore`, { method: 'POST', body: JSON.stringify({ token }) },
  ),
  saveReview: (leadKey: string, status: LeadReview['status'], note: string) => request<{ lead: LeadCard }>(
    `/leads/${encodeURIComponent(leadKey)}/review`, { method: 'PUT', body: JSON.stringify({ status, note }) },
  ),
  getBrief: (leadKey: string) => request<{ brief: SavedBrief | null }>(`/leads/${encodeURIComponent(leadKey)}/brief`),
  saveBrief: (leadKey: string, brief: LeadBrief, revision: number) => request<{ brief: SavedBrief }>(
    `/leads/${encodeURIComponent(leadKey)}/brief`, {
      method: 'PUT',
      body: JSON.stringify({ ...brief, preview_url: brief.preview_url.trim() || null, expected_revision: revision }),
    },
  ),
  templateVersions: () => request<{ versions: TemplateVersion[] }>('/settings/template-versions'),
  getProposal: (leadKey: string) => request<{ proposal: SavedProposal | null }>(`/leads/${encodeURIComponent(leadKey)}/proposal`),
  saveProposal: (leadKey: string, draft: ProposalDraft, revision: number) => request<{ proposal: SavedProposal }>(
    `/leads/${encodeURIComponent(leadKey)}/proposal`,
    { method: 'PUT', body: JSON.stringify({ ...draft, expected_revision: revision }) },
  ),
  settings: () => request<{ settings: LeadFlowSettings }>('/settings'),
  updateSettings: (settings: LeadFlowSettings) => request<{ settings: LeadFlowSettings }>('/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  followUps: (dueOnly = false) => request<FollowUpResponse>(`/follow-ups?due_only=${dueOnly}`),
  scheduleFollowUp: (leadKey: string, followUpAt: string, note = '') => request<{ lead: LeadCard }>(`/leads/${encodeURIComponent(leadKey)}/follow-up`, { method: 'POST', body: JSON.stringify({ follow_up_at: followUpAt, note }) }),
  clearFollowUp: (leadKey: string) => request<{ lead: LeadCard }>(`/leads/${encodeURIComponent(leadKey)}/follow-up`, { method: 'DELETE' }),
  interactions: (leadKey: string) => request<InteractionResponse>(`/leads/${encodeURIComponent(leadKey)}/interactions`),
  addInteraction: (leadKey: string, payload: { kind?: string; channel?: string; outcome?: string; note?: string; status?: LifecycleStatus }) => request(`/leads/${encodeURIComponent(leadKey)}/interactions`, { method: 'POST', body: JSON.stringify(payload) }),
  prepareContact: (lead: LeadCard, message?: string) => request<ContactPreparation>('/contact/prepare', { method: 'POST', body: JSON.stringify({ lead, message: message || null }) }),
}
