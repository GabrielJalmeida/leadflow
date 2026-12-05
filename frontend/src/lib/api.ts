import type {
  ContactPreparation, LibraryResponse, LifecycleStatus, QueueResponse, FollowUpResponse,
  LeadFlowSettings, InteractionResponse, Health, LeadCard, ProfileCatalog, ProviderCatalog,
  ResearchContract, RunSnapshot, SearchPayload, SegmentCatalog, ProposalDraft, SavedProposal, LeadReview, LeadBrief, SavedBrief, TemplateVersion,
  InstallationProvider, InstallationPreferences, InstallationStatus, AutomationTask, AutomationPolicy, AutomationMode, ProspectingRun, ProspectingView, DraftBatch,
} from './types'

const API_BASE = (import.meta.env.VITE_LEADFLOW_API || '/api/v1').replace(/\/+$/, '')
export class ApiError extends Error {
  constructor(message: string, public status: number, public detail?: unknown) {
    super(message)
    this.name = 'ApiError'
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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

export const api = {
  autopilotDiagnostic: () => request<{ ok: boolean; state: string; mode: string; result: { message: string } | null; events: string[]; isolated: boolean; network_calls: number }>('/autopilot/prospecting/simulation-check', { method: 'POST', body: '{}' }),
  prospectingRuns: () => request<{ items: ProspectingRun[] }>('/autopilot/prospecting/runs'),
  prospectingRun: (id: number) => request<ProspectingView>(`/autopilot/prospecting/runs/${id}`),
  evaluateProspecting: (id: number) => request<ProspectingView>(`/autopilot/prospecting/runs/${id}/evaluate`, { method: 'POST', body: '{}' }),
  observeProspecting: (leadKey: string, observation: { criterion: string; status: 'confirmed' | 'absent' | 'unknown'; reference: string }) => request(`/autopilot/prospecting/leads/${encodeURIComponent(leadKey)}/observations`, { method: 'POST', body: JSON.stringify(observation) }),
  prospectingDrafts: (id: number, leadKeys: string[]) => request<DraftBatch>(`/autopilot/prospecting/runs/${id}/drafts`, { method: 'POST', body: JSON.stringify({ lead_keys: leadKeys }) }),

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
  scheduleDataChange: (mode: 'move' | 'restore', path: string) => request<{ restart_required: boolean }>('/setup/data-change', { method: 'POST', body: JSON.stringify({ mode, path }) }),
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
