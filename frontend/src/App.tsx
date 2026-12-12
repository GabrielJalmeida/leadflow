import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowSyncRegular, CloudCheckmarkRegular, ErrorCircleRegular, SearchRegular, SendRegular, OpenRegular, DismissRegular } from '@fluentui/react-icons'
import { api } from './lib/api'
import type { LeadCard, LeadFlowSettings, LifecycleStatus, RunSnapshot, SearchPayload } from './lib/types'
import { providerLabel, runStatusLabel } from './lib/ptBR'
import { NavRail } from './components/NavRail'
import type { View } from './components/NavRail'
import { ProspectingPanel } from './components/ProspectingPanel'
import { ConversionMetricsPanel } from './components/ConversionMetricsPanel'
import { DailyWorklist, ReviewWorklist } from './components/CommercialWorklists'
import type { InspectorSection } from './components/CommercialWorklists'
import { stageLabel } from './lib/commercial'
import { SearchPanel } from './components/SearchPanel'
import { PartialRunSummary, RunProgressPanel } from './components/RunProgressPanel'
import { LeadTable } from './components/LeadTable'
import { LeadInspector } from './components/LeadInspector'
import { WhatsAppStartDialog } from './components/WhatsAppStartDialog'
import { SettingsPanel } from './components/SettingsPanel'
import { InstallationPanel } from './components/InstallationPanel'
import { SalesPipeline } from './components/SalesPipeline'
import { StatusDot } from './components/StatusDot'
import { useWorkspaceStore } from './store/useWorkspaceStore'

const terminal = new Set(['completed', 'partial_budget', 'partial_results', 'cancelled', 'failed'])

const viewLabels: Record<View, string> = {
  autopilot: 'Autopilot', metrics: 'Resultados', installation: 'Instalação e backup', today: 'Hoje', review: 'Revisão de leads', pipeline: 'Pipeline',
  discover: 'Descobrir', queue: 'Fila de contato', followups: 'Follow-ups', contacted: 'Contactados', ignored: 'Ignorados', accepted: 'Aceitos', hidden: 'Escondidos', settings: 'Configurações',
}

function App() {
  const [view, setView] = useState<View>('discover')
  const [prospectingRun, setProspectingRun] = useState<number | undefined>()
  const [reviewDialog, setReviewDialog] = useState<LeadCard | null>(null)
  const [inspectorSection, setInspectorSection] = useState<InspectorSection>()
  const [archiveNotice, setArchiveNotice] = useState<LeadCard | null>(null)
  const [run, setRun] = useState<RunSnapshot | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchMessage, setBatchMessage] = useState<string | null>(null)
  const [operatorIndex, setOperatorIndex] = useState(0)
  const [operatorBusy, setOperatorBusy] = useState(false)
  const [operatorMessage, setOperatorMessage] = useState<string | null>(null)
  const { result, selectedLead, setResult, setSelectedLead, updateLead, reset } = useWorkspaceStore()
  const queryClient = useQueryClient()

  const health = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 15000 })
  const installation = useQuery({ queryKey: ['installation'], queryFn: api.installation, enabled: health.isSuccess, staleTime: 30_000 })
  const [offeredSetup, setOfferedSetup] = useState(false)
  useEffect(() => {
    if (!offeredSetup && (installation.data?.first_run || health.data?.database_ready === false)) {
      setOfferedSetup(true)
      setView('installation')
    }
  }, [health.data?.database_ready, installation.data?.first_run, offeredSetup])

  async function refreshInstallation() {
    return Promise.all([
      installation.refetch(),
      health.refetch(),
      queryClient.invalidateQueries({ queryKey: ['providers'] }),
    ])
  }
  const segments = useQuery({ queryKey: ['segments'], queryFn: api.segments, enabled: health.isSuccess })
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: api.profiles, enabled: health.isSuccess })
  const providers = useQuery({ queryKey: ['providers'], queryFn: api.providers, enabled: health.isSuccess })
  const followUps = useQuery({ queryKey: ['follow-ups'], queryFn: () => api.followUps(false), enabled: health.isSuccess && view === 'followups', refetchInterval: 30000 })
  const libraryStatus = view === 'ignored' ? 'ignored' : view === 'accepted' ? 'accepted' : view === 'hidden' ? 'hidden' : view === 'contacted' ? 'contacted' : 'all'
  const library = useQuery({ queryKey: ['leads', libraryStatus], queryFn: () => api.listLeads(libraryStatus), enabled: health.isSuccess && view !== 'discover' && view !== 'queue' && view !== 'settings' && view !== 'installation' && view !== 'autopilot' && view !== 'metrics' })
  const queue = useQuery({ queryKey: ['queue'], queryFn: api.getQueue, enabled: health.isSuccess && view === 'queue', refetchInterval: 5000 })
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: api.settings, enabled: health.isSuccess && health.data.database_ready !== false, staleTime: 5 * 60 * 1000, retry: 1 })
  const settingsMutation = useMutation({ mutationFn: api.updateSettings, onSuccess: (response) => {
    queryClient.setQueryData(['settings'], response)
    void queryClient.invalidateQueries({ queryKey: ['template-versions'] })
  }, onError: (error) => setLastError(error instanceof Error ? error.message : 'Não foi possível salvar as configurações.') })

  const start = useMutation({
    mutationFn: api.startRun,
    onSuccess: (snapshot) => { setLastError(null); reset(); setRun(snapshot) },
    onError: (error) => setLastError(error instanceof Error ? error.message : 'Não foi possível iniciar a busca.'),
  })
  const statusQuery = useQuery({ queryKey: ['run', run?.id], queryFn: () => api.getRun(run!.id), enabled: Boolean(run?.id && !terminal.has(run.status)), refetchInterval: 650 })
  useEffect(() => {
    const snapshot = statusQuery.data
    if (!snapshot) return
    setRun(current => {
      if (!current || current.id !== snapshot.id || terminal.has(current.status)) return current
      if (current.status === 'cancelling' && !terminal.has(snapshot.status)) return current
      return snapshot
    })
  }, [statusQuery.data])
  const resultQuery = useQuery({ queryKey: ['run-result', run?.id], queryFn: () => api.getResult(run!.id), enabled: Boolean(run?.id && terminal.has(run.status) && run.status !== 'failed'), retry: 2 })
  useEffect(() => { if (resultQuery.data) setResult(resultQuery.data) }, [resultQuery.data, setResult])
  useEffect(() => { if (run?.status === 'failed') setLastError(run.error?.message || 'A pesquisa falhou.') }, [run])

  const cancel = useMutation({ mutationFn: () => api.cancelRun(run!.id), onSuccess: setRun, onError: (error) => setLastError(error instanceof Error ? error.message : 'Não foi possível cancelar.') })
  function refreshLead(lead: LeadCard) {
    updateLead(lead)
    void queryClient.invalidateQueries({ queryKey: ['leads'] })
    void queryClient.invalidateQueries({ queryKey: ['queue'] })
    void queryClient.invalidateQueries({ queryKey: ['follow-ups'] })
    void queryClient.invalidateQueries({ queryKey: ['prospecting-run'] })
  }

  function openLead(lead: LeadCard, section?: InspectorSection) {
    if (section === 'review' && lead.lead_key && ['new', 'accepted', 'queued'].includes(lead.lifecycle?.status ?? 'new')) {
      setSelectedLead(null)
      setReviewDialog(lead)
      return
    }
    setInspectorSection(section)
    setSelectedLead(lead)
    if (section && selectedLead?.lead_key === lead.lead_key && inspectorSection === section) {
      const target = document.getElementById(section === 'production-real' ? 'lead-production' : `lead-${section}`)
      target?.scrollIntoView({ block: 'start' })
      target?.focus({ preventScroll: true })
    }
  }

  function onLifecycleSaved(lead: LeadCard) {
    refreshLead(lead)
    if (lead.archive) setArchiveNotice(lead)
    else setArchiveNotice(current => current?.lead_key === lead.lead_key ? null : current)
  }

  const restoreMutation = useMutation({
    mutationFn: (lead: LeadCard) => api.restoreLead(lead.lead_key!, lead.archive!.token),
    onSuccess: ({ lead }) => onLifecycleSaved(lead),
    onError: (error) => {
      setLastError(error instanceof Error ? error.message : 'Não foi possível desfazer a ação.')
      void queryClient.invalidateQueries({ queryKey: ['leads'] })
    },
  })

  const lifecycleMutation = useMutation({
    mutationFn: ({ lead, status }: { lead: LeadCard; status: LifecycleStatus }) => api.updateLifecycle(lead.lead_key!, status, lead.lifecycle?.note),
    onSuccess: ({ lead }) => onLifecycleSaved(lead),
    onError: (error) => setLastError(error instanceof Error ? error.message : 'Não foi possível atualizar o lead.'),
  })
  const enqueueMutation = useMutation({
    mutationFn: ({ lead, message }: { lead: LeadCard; message?: string }) => api.enqueue(lead.lead_key!, message),
    onSuccess: (item) => refreshLead(item.lead),
    onError: (error) => setLastError(error instanceof Error ? error.message : 'Não foi possível adicionar à fila.'),
  })

  const isRunning = Boolean(run && !terminal.has(run.status))
  const apiOnline = health.isSuccess
  const returned = result?.run?.returned_results ?? result?.leads?.length ?? 0
  const requested = result?.run?.requested_results ?? 0
  const usage = result?.run?.usage
  const quotaPartial = Boolean(result && run?.status !== 'cancelled' && result.run.quota_fulfilled === false && requested > returned)
  const providerSummary = useMemo(() => {
    const configured = health.data?.configured
    if (!configured) return '—'
    const names = Object.entries(configured).filter(([, value]) => value).map(([name]) => providerLabel(name))
    return names.length ? names.join(' · ') : 'nenhum provedor'
  }, [health.data])

  function startSearch(payload: SearchPayload) {
    setView('discover')
    setRun(null)
    setResult(null)
    setSelectedKeys(new Set())
    setBatchMessage(null)
    start.mutate({ ...payload, exclude_existing_leads: true })
  }

  useEffect(() => {
    setSelectedKeys(new Set())
    setBatchMessage(null)
    setOperatorMessage(null)
    setOperatorIndex(0)
  }, [view])

  const displayLeads = view === 'discover' ? (result?.leads ?? []) : view === 'queue' ? (queue.data?.items.map(item => item.lead) ?? []) : view === 'followups' ? (followUps.data?.items.map(item => item.lead) ?? []) : view === 'settings' || view === 'metrics' ? [] : (library.data?.leads ?? [])
  const worklists = {
    leads: library.data?.leads ?? [],
    loading: !library.data && (library.isPending || health.isPending),
    error: library.isError || health.isError,
    onSelect: openLead,
    onRetry: () => { if (apiOnline) void library.refetch(); else void health.refetch() },
  }
  const operatorItems = queue.data?.items ?? []
  const operatorItem = operatorItems[operatorIndex] ?? null
  useEffect(() => {
    if (operatorItems.length === 0) { setOperatorIndex(0); return }
    setOperatorIndex((current) => Math.min(current, operatorItems.length - 1))
  }, [operatorItems.length])
  const selectedLeads = displayLeads.filter((lead) => lead.lead_key && selectedKeys.has(lead.lead_key))
  const selectedForContact = selectedLeads.filter(lead => !['hidden', 'ignored'].includes(lead.lifecycle?.status ?? ''))

  function toggleSelection(lead: LeadCard, checked: boolean) {
    if (!lead.lead_key) return
    setSelectedKeys((current) => {
      const next = new Set(current)
      if (checked) next.add(lead.lead_key!)
      else next.delete(lead.lead_key!)
      return next
    })
  }

  function toggleAll(checked: boolean) {
    setSelectedKeys((current) => {
      const next = new Set(current)
      displayLeads.forEach((lead) => {
        if (!lead.lead_key) return
        if (checked) next.add(lead.lead_key)
        else next.delete(lead.lead_key)
      })
      return next
    })
  }

  async function queueSelected() {
    if (!selectedForContact.length || batchBusy) return
    setBatchBusy(true)
    setBatchMessage(null)
    try {
      const results = await Promise.allSettled(selectedForContact.map((lead) => api.enqueue(lead.lead_key!, undefined)))
      const ok = results.filter((item) => item.status === 'fulfilled').length
      const failed = results.length - ok
      setBatchMessage(`${ok} lead${ok === 1 ? '' : 's'} colocado${ok === 1 ? '' : 's'} na fila${failed ? ` · ${failed} falha${failed === 1 ? '' : 's'}` : ''}.`)
      queryClient.invalidateQueries({ queryKey: ['queue'] })
      queryClient.invalidateQueries({ queryKey: ['leads'] })
      setSelectedKeys(new Set())
    } finally {
      setBatchBusy(false)
    }
  }

  async function openSelectedBatch() {
    if (!selectedForContact.length || batchBusy) return
    setBatchBusy(true)
    setBatchMessage(null)
    const windows = selectedForContact.map((lead) => ({ lead, window: window.open('', '_blank') }))
    try {
      const results = await Promise.allSettled(windows.map(async ({ lead, window: popup }) => {
        const prepared = await api.prepareContact(lead)
        const url = prepared.channel === 'instagram' ? prepared.instagram_url : prepared.whatsapp_url
        if (popup && url) {
          popup.location.href = url
          return true
        }
        if (popup && !url) popup.close()
        return false
      }))
      const opened = results.filter((item) => item.status === 'fulfilled' && item.value).length
      const blocked = results.length - opened
      setBatchMessage(`${opened} contato${opened === 1 ? '' : 's'} aberto${opened === 1 ? '' : 's'} em lote${blocked ? ` · ${blocked} sem rota ou bloqueado` : ''}. O envio continua manual.`)
    } finally {
      setBatchBusy(false)
    }
  }


  async function openOperatorContact() {
    if (!operatorItem || operatorBusy) return
    setOperatorBusy(true)
    setOperatorMessage(null)
    try {
      const prepared = await api.prepareContact(operatorItem.lead, operatorItem.message || undefined)
      const url = prepared.channel === 'instagram' ? prepared.instagram_url : prepared.whatsapp_url
      if (!url) {
        setOperatorMessage('Este lead não possui uma rota de contato disponível.')
        return
      }
      try { await navigator.clipboard.writeText(prepared.message) } catch { /* clipboard is optional */ }
      window.open(url, '_blank', 'noopener,noreferrer')
      setOperatorMessage('Contato aberto. A mensagem foi copiada quando o navegador permitiu.')
    } catch (error) {
      setLastError(error instanceof Error ? error.message : 'Não foi possível preparar o contato.')
    } finally {
      setOperatorBusy(false)
    }
  }

  async function finishOperator(status: LifecycleStatus) {
    if (!operatorItem || operatorBusy || !operatorItem.lead.lead_key) return
    setOperatorBusy(true)
    setOperatorMessage(null)
    try {
      const { lead } = await api.updateLifecycle(operatorItem.lead.lead_key, status, operatorItem.lead.lifecycle?.note)
      onLifecycleSaved(lead)
      setOperatorIndex((current) => Math.max(0, Math.min(current, operatorItems.length - 2)))
      setOperatorMessage(status === 'contacted' ? 'Lead marcado como contactado. Avançando.' : 'Lead retirado da fila. Avançando.')
    } catch (error) {
      setLastError(error instanceof Error ? error.message : 'Não foi possível atualizar o lead.')
    } finally {
      setOperatorBusy(false)
    }
  }


  return (
    <div className="app-stage"><div className="ambient ambient--one" aria-hidden="true" /><div className="ambient ambient--two" aria-hidden="true" />
      <div className="app-shell">
        <NavRail view={view} onView={setView} />
        <main className="workspace">
          <header className="topbar"><div className="topbar__context"><span className="workspace-label">LeadFlow</span><span className="topbar-divider" /><span>{viewLabels[view]}</span></div><div className="topbar__status">{apiOnline ? <StatusDot tone="online" label="API local" /> : <StatusDot tone="offline" label="API indisponível" />}<span className="configured-providers">{providerSummary}</span></div></header>
          <div className="workspace-body">
            <section className="primary-pane">
              {view === 'discover' && <SearchPanel segments={segments.data} profiles={profiles.data} providers={providers.data} health={health.data} preferredProvider={installation.data?.preferences.provider} browserAuditAvailable={installation.data?.python.browser_audit} running={isRunning || start.isPending} onSearch={startSearch} onCancel={() => run && cancel.mutate()} />}
              {view === 'discover' && isRunning && run && <RunProgressPanel run={run} pollingError={statusQuery.isError} />}
              {lastError && <div className="message-bar message-bar--error" role="alert"><ErrorCircleRegular /><div><strong>Não foi possível concluir a operação.</strong><span>{lastError}</span></div><button className="icon-button" onClick={() => setLastError(null)} aria-label="Dispensar erro">×</button></div>}
              {archiveNotice?.archive && <div className="message-bar archive-notice" role="status">
                <span>{archiveNotice.name} foi {archiveNotice.lifecycle?.status === 'hidden' ? 'escondido' : 'ignorado'}.</span>
                <button type="button" className="button button--quiet" disabled={restoreMutation.isPending || lifecycleMutation.isPending}
                  onClick={() => restoreMutation.mutate(archiveNotice)}>Desfazer</button>
                <button type="button" className="icon-button" aria-label="Dispensar aviso" onClick={() => setArchiveNotice(null)}>×</button>
              </div>}
              {view === 'discover' && run?.status === 'cancelled' && <div className="message-bar message-bar--warning" role="status">Pesquisa cancelada.</div>}
              {view === 'discover' && quotaPartial && result && <PartialRunSummary summary={result.run} />}
              {view === 'discover' && run?.db_run_id && result && terminal.has(run.status) && <div className="batch-toolbar"><span>Pesquisa persistida · qualificação comercial complementar</span><button className="button button--quiet" onClick={() => { setProspectingRun(run.db_run_id!); setView('autopilot') }}>Abrir no Autopilot</button></div>}
              {view === 'installation' ? <InstallationPanel installation={installation.data} failed={installation.isError || health.isError}
                onRefresh={refreshInstallation} onFinish={() => setView('discover')} />
                : view === 'autopilot' ? <ProspectingPanel initialRun={prospectingRun} onRun={setProspectingRun} onSelect={openLead} onDiscover={() => setView('discover')} />
                : view === 'metrics' ? <ConversionMetricsPanel />
                : view === 'today' ? <DailyWorklist {...worklists} onReview={() => setView('review')} onDiscover={() => setView('discover')} />
                : view === 'review' ? <ReviewWorklist {...worklists} />
                : view === 'settings' ? <SettingsPanel health={health.data} value={settingsQuery.data?.settings} saving={settingsMutation.isPending} onSave={(value: LeadFlowSettings) => settingsMutation.mutate(value)} /> : view === 'pipeline' ? (
                <SalesPipeline leads={library.data?.leads ?? []} loading={library.isPending && apiOnline}
                  failed={library.isError || health.isError} onRetry={() => { if (apiOnline) void library.refetch(); else void health.refetch() }}
                  onSelect={openLead} moving={lifecycleMutation.isPending || restoreMutation.isPending}
                  onMove={(lead, status) => lifecycleMutation.mutate({ lead, status })} />
              ) : <section className="results-surface">
                <div className="results-toolbar"><div><p className="eyebrow">{view === 'discover' ? 'Fluxo de oportunidades' : viewLabels[view]}</p><h2>{view === 'discover' ? (result ? `${returned} novas empresas encontradas` : 'Resultados') : view === 'followups' ? `${followUps.data?.count ?? 0} acompanhamentos` : `${displayLeads.length} leads`}</h2></div>{view === 'queue' && queue.data && <div className="results-summary"><span>{queue.data.count} na fila</span><span>Envio manual</span></div>}</div>
                {view === 'queue' && operatorItem && (
                  <div className="operator-card" aria-label="Modo operador da fila">
                    <div className="operator-card__head">
                      <div>
                        <p className="eyebrow">Modo operador</p>
                        <strong>{operatorIndex + 1} / {operatorItems.length}</strong>
                      </div>
                      <span>Envio manual · próximo lead automático</span>
                    </div>
                    <div className="operator-card__body">
                      <div className="operator-card__lead">
                        <strong>{operatorItem.lead.name}</strong>
                        <span>{[operatorItem.lead.location?.city, operatorItem.lead.location?.state].filter(Boolean).join(' · ') || 'Localidade não informada'}</span>
                        <span>{operatorItem.lead.contact?.phone || operatorItem.lead.contact?.email || 'Sem contato principal'}</span>
                      </div>
                      <div className="operator-card__actions">
                        <button className="button button--quiet" type="button" onClick={() => setOperatorIndex((current) => Math.max(0, current - 1))} disabled={operatorIndex === 0 || operatorBusy}>← Anterior</button>
                        <button className="button button--primary" type="button" onClick={openOperatorContact} disabled={operatorBusy}><OpenRegular /> Abrir contato</button>
                        <button className="button button--quiet" type="button" onClick={() => void finishOperator('contacted')} disabled={operatorBusy}>✓ Contactado e próximo</button>
                        <button className="button button--quiet" type="button" onClick={() => void finishOperator('ignored')} disabled={operatorBusy}>→ Pular</button>
                        <button className="button button--quiet" type="button" onClick={() => setOperatorIndex((current) => Math.min(operatorItems.length - 1, current + 1))} disabled={operatorIndex >= operatorItems.length - 1 || operatorBusy}>Próximo →</button>
                      </div>
                    </div>
                    {operatorMessage && <div className="operator-card__message" role="status">{operatorMessage}</div>}
                  </div>
                )}
                {displayLeads.length > 0 && (
                  <div className="batch-toolbar">
                    <span><strong>{selectedLeads.length}</strong> selecionados</span>
                    <div>
                      <button className="button button--quiet" type="button" onClick={() => setSelectedKeys(new Set())} disabled={!selectedLeads.length || batchBusy}><DismissRegular /> Limpar</button>
                      <button className="button button--quiet" type="button" onClick={queueSelected} disabled={!selectedForContact.length || batchBusy}><SendRegular /> {batchBusy ? 'Processando…' : 'Adicionar à fila'}</button>
                      <button className="button button--primary" type="button" onClick={openSelectedBatch} disabled={!selectedForContact.length || batchBusy}><OpenRegular /> Abrir lote</button>
                    </div>
                  </div>
                )}
                {batchMessage && <div className="batch-message" role="status">{batchMessage}</div>}
                {!apiOnline && health.isError ? <div className="empty-state"><CloudCheckmarkRegular /><h3>Inicie a API local</h3><p>Abra outro terminal na raiz do projeto e execute <code>leadflow api</code>.</p><button className="button button--quiet" onClick={() => health.refetch()}><ArrowSyncRegular /> Tentar novamente</button></div>
                : displayLeads.length === 0 ? <div className="empty-state"><div className="empty-signal"><SearchRegular /></div><h3>{view === 'discover' ? 'Sua próxima oportunidade ainda não está aqui.' : 'Nenhum lead nesta visão'}</h3><p>{view === 'discover' ? 'A próxima busca procura empresas que ainda não estão na sua biblioteca local.' : 'Leads mudam de visão conforme você os aceita, ignora, esconde, coloca na fila ou marca como contactado.'}</p></div>
                : <LeadTable leads={displayLeads} selected={selectedLead} selectedKeys={selectedKeys} onSelectionChange={toggleSelection} onToggleAll={toggleAll} onSelect={openLead} />}
              </section>}
            </section>
            {selectedLead && <LeadInspector key={selectedLead.lead_key || selectedLead.name} lead={selectedLead} section={inspectorSection} onLeadUpdated={refreshLead}
              onStartWhatsApp={lead => { setSelectedLead(null); setReviewDialog(lead) }}
              moving={lifecycleMutation.isPending || restoreMutation.isPending} onRestore={lead => restoreMutation.mutate(lead)} settings={settingsQuery.data?.settings} onClose={() => { setSelectedLead(null); setInspectorSection(undefined) }} onLifecycle={(lead, status) => lifecycleMutation.mutate({ lead, status })} onEnqueue={(lead, message) => enqueueMutation.mutate({ lead, message })} />}
          </div>
          {reviewDialog && <WhatsAppStartDialog key={reviewDialog.lead_key} lead={reviewDialog}
            onUpdate={refreshLead} onClose={() => setReviewDialog(null)} onStarted={() => {
              setReviewDialog(null)
              setView('today')
            }} />}
          <footer className="statusbar"><div><StatusDot tone={apiOnline ? 'online' : 'offline'} label={apiOnline ? 'Núcleo conectado' : 'Núcleo desconectado'} /><span>Contrato {health.data?.frontend_contract_version ?? '—'}</span></div><div>{usage && view === 'discover' && <span>Buscas {usage.search_calls ?? 0} · IA {usage.llm_calls ?? 0} · HTTP {usage.website_audits ?? 0} · Navegador {usage.browser_audits ?? 0} · Visual {usage.visual_audits ?? 0}</span>}<span>LeadFlow alfa</span></div></footer>
        </main>
      </div>
    </div>
  )
}

export default App
