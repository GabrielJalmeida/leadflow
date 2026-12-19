import { WebDraft } from './components/WebDraft'
import { ClosingAlert } from './components/ClosingAlert'
import { AttentionAlert } from './components/AttentionAlert'
import {request} from './lib/api'
import { Projects } from "./components/Projects"
import { Office } from './components/Office'
import { Agency } from './components/Agency'
import { WhatsAppConnectionPanel } from './components/WhatsAppConnectionPanel'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowSyncRegular, CloudCheckmarkRegular, ErrorCircleRegular, SearchRegular, SendRegular, OpenRegular, DismissRegular } from '@fluentui/react-icons'
import { api } from './lib/api'
import type { LeadCard, LeadFlowSettings, LifecycleStatus, RunSnapshot, SearchPayload } from './lib/types'
import { providerLabel, runStatusLabel } from './lib/ptBR'
import { NavRail, Jump } from './components/NavRail'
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

import {viewLabels,useNavigation,sectionOf} from './lib/navigation'
import {AgencySwitch} from './components/AgencySwitch'
import {SectionTabs} from './components/NavRail'
import {count} from './lib/stages'

function App() {
  const [view, setView] = useNavigation()
  const [focus, setFocus] = useState<{id:string;filter:string}>()
  const [prospectingRun, setProspectingRun] = useState<number | undefined>()
  const [reviewDialog, setReviewDialog] = useState<LeadCard | null>(null)
  const [inspectorSection, setInspectorSection] = useState<InspectorSection>()
  const [archiveNotice, setArchiveNotice] = useState<LeadCard | null>(null)
  const [run, setRun] = useState<RunSnapshot | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchMessage, setBatchMessage] = useState<string | null>(null)
  const [focusQueue,queueFocus]=useState('')
  const [operatorIndex, setOperatorIndex] = useState(0)
  const [operatorBusy, setOperatorBusy] = useState(false)
  const [operatorMessage, setOperatorMessage] = useState<string | null>(null)
  const { result, selectedLead, setResult, setSelectedLead, updateLead, reset } = useWorkspaceStore()
  const queryClient = useQueryClient()

  const health = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 15000 })
  const installation = useQuery({ queryKey: ['installation'], queryFn: api.installation, enabled: health.isSuccess, staleTime: 30_000 })
  const [offeredSetup, setOfferedSetup] = useState(false)
  useEffect(() => {
    if (!offeredSetup && (health.data?.database_ready === false)) {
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
  const library = useQuery({ queryKey: ['leads', libraryStatus], queryFn: () => api.listLeads(libraryStatus), enabled: health.isSuccess && ['leads','accepted','contacted','ignored','hidden','review','pipeline','today'].includes(view) })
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
    void queryClient.invalidateQueries({queryKey:['agency']})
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
    onSuccess: item=>{
      refreshLead(item.lead)
      queueFocus(item.lead.lead_key||'')
      setSelectedLead(null)
      setReviewDialog(null)
      setView('queue')
    },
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

  const displayLeads = view === 'discover' ? (result?.leads ?? []) : view === 'queue' ? (queue.data?.items.map(item => item.lead) ?? []) : view === 'followups' ? (followUps.data?.items.map(item => item.lead) ?? []) : view === 'settings' || view === 'metrics' || view === 'whatsapp' ? [] : (library.data?.leads ?? [])
  const worklists = {
    leads: library.data?.leads ?? [],
    loading: !library.data && (library.isPending || health.isPending),
    error: library.isError || health.isError,
    onSelect: openLead,
    onRetry: () => { if (apiOnline) void library.refetch(); else void health.refetch() },
  }
  const daily=queue.data?.usage
  async function adjustLimit(){
    const limit=window.prompt('Limite diário de primeiros contatos pelo WhatsApp (1 a 100)',String(daily?.limit??20))
    if(limit===null)return
    if(!Number.isInteger(+limit)||+limit<1||+limit>100){setLastError('Informe um número inteiro de 1 a 100.');return}
    try{
      await request('/autopilot/contact-cap',{method:'PUT',body:JSON.stringify({limit:+limit})})
      await queue.refetch()
    }catch(e){setLastError(e instanceof Error?e.message:'Falha ao definir o limite.')}
  }
  const operatorItems = queue.data?.items ?? []
  useEffect(()=>{
    if(view!=='queue'||!focusQueue||queue.isFetching)return
    const index=operatorItems.findIndex(item=>item.lead.lead_key===focusQueue)
    if(index>=0){setOperatorIndex(index);queueFocus('')}
  },[view,focusQueue,operatorItems,queue.isFetching])
  const operatorItem = operatorItems[operatorIndex] ?? null
  useEffect(() => {
    if (operatorItems.length === 0) { setOperatorIndex(0); return }
    setOperatorIndex((current) => Math.min(current, operatorItems.length - 1))
  }, [operatorItems.length])
  const selectedLeads = displayLeads.filter((lead) => lead.lead_key && selectedKeys.has(lead.lead_key))
  const selectedForContact = selectedLeads.filter(lead => ['new','accepted'].includes(lead.lifecycle?.status ?? 'new')&&!lead.lifecycle?.last_contacted_at)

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

  const [draft,edit]=useState('')
  const [preparedFor,preparedKey]=useState('')
  const [opened,setOpened]=useState('')
  const [viaWhats,setViaWhats]=useState(false)
  const key=operatorItem?.lead.lead_key||''
  useEffect(()=>{
    let active=true
    preparedKey('');setOpened('');setViaWhats(false);edit('')
    if(operatorItem&&key&&view==='queue')api.prepareContact(operatorItem.lead,operatorItem.message||undefined).then(r=>{
      if(active){edit(r.message);preparedKey(key)}
    }).catch(e=>{if(active)setOperatorMessage(e.message)})
    return ()=>{active=false}
  },[key,view,operatorItem?.message])
  function skip(){
    if(operatorItems.length>1){setOperatorIndex((operatorIndex+1)%operatorItems.length);setOperatorMessage('Lead mantido na fila.')}
    else setOperatorMessage('Fim da fila. O lead continua disponível.')
  }
  function discard(){if(window.confirm('Arquivar este lead?'))void finishOperator('ignored')}
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(view!=='queue'||!key||operatorBusy||selectedLead||reviewDialog||document.querySelector('dialog[open]')||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return
      if(e.target instanceof Element&&e.target.closest('input,textarea,select,button,a,[contenteditable]'))return
      const actions:Record<string,()=>void>={z:()=>{if(archiveNotice?.archive)restoreMutation.mutate(archiveNotice)},'?':()=>setOperatorMessage('Enter abre · E edita · → ou espaço pula · X descarta · Z restaura o último descarte'),Enter:()=>void openOperatorContact(),ArrowRight:skip,' ':skip,x:discard,e:()=>document.getElementById('queue-text')?.focus()}
      if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]()}
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  })
  async function openOperatorContact() {
    if (!operatorItem || operatorBusy || opened===key || preparedFor!==key || !draft.trim()) return
    const tab=window.open('about:blank','_blank')
    if(!tab){setOperatorMessage('Permita abrir a conversa no navegador e tente novamente.');return}
    tab.opener=null
    let sentToTab=false
    setOperatorBusy(true)
    setOperatorMessage(null)
    try {
      const prepared = await api.prepareContact(operatorItem.lead, draft)
      let url = prepared.channel === 'instagram' ? prepared.instagram_url : prepared.whatsapp_url
      if(prepared.channel==='whatsapp'&&prepared.whatsapp_number){
        if(!operatorItem.triage&&operatorItem.lead.review?.status!=='reviewed'){
          if(operatorItem.lead.review?.status||!window.confirm('Conferiu a empresa e o número? Confirmar a revisão para abrir o WhatsApp.')){
            setOperatorMessage('Confira as evidências do lead antes de abrir a conversa.');return
          }
          await api.saveReview(key,'reviewed','Empresa e telefone conferidos na fila')
        }
        const start=await api.startWhatsApp(key)
        if(!start.url||new URL(start.url).searchParams.get('phone')!==prepared.whatsapp_number)throw new Error('O número mudou. Atualize a fila.')
        if(start.mode==='inspect_local'){
          if(tab.closed)throw new Error('A janela de contato foi fechada.')
          tab.location.replace(start.url);sentToTab=true
          const status:Record<string,string>={queued:'Na fila',sending:'Enviando',sent:'Enviada',uncertain:'Envio incerto',cancelled:'Cancelada'}
          setOperatorMessage('Conversa aberta para conferência · '+(status[start.local_state||'']||'Vinculada ao QR')+'. Veja o Histórico local em Conversas. Não repita um envio pendente ou incerto.')
          return
        }
        url='https://web.whatsapp.com/send?phone='+prepared.whatsapp_number+'&text='+encodeURIComponent(prepared.message)
        setViaWhats(true)
      }
      if (!url) {
        setOperatorMessage('Este lead não possui uma rota de contato disponível.')
        return
      }
      try { await navigator.clipboard.writeText(prepared.message) } catch { /* clipboard is optional */ }
      if(tab.closed)throw new Error('A janela de contato foi fechada.')
      tab.location.replace(url);sentToTab=true;setOpened(key)
      setOperatorMessage('Contato aberto. A mensagem foi copiada quando o navegador permitiu.')
    } catch (error) {
      setLastError(error instanceof Error ? error.message : 'Não foi possível preparar o contato.')
    } finally {
      if(!sentToTab)tab.close()
      setOperatorBusy(false)
    }
  }

  async function finishOperator(status: LifecycleStatus) {
    if (!operatorItem || operatorBusy || !operatorItem.lead.lead_key) return
    setOperatorBusy(true)
    setOperatorMessage(null)
    try {
      let lead:LeadCard
      if(status==='contacted'&&viaWhats){
        const {order}=await api.operationForLead(key)
        if(!order)throw new Error('Conversa não vinculada. Confira o atendimento.')
        lead=(await api.recordOperation(key,order.revision,{action:'sent',sent_verified:true,message:draft.trim()})).lead
      }else{
        lead=(await api.updateLifecycle(key,status,operatorItem.lead.lifecycle?.note)).lead
      }
      onLifecycleSaved(lead)
      setOperatorIndex((current) => Math.max(0, Math.min(current, operatorItems.length - 2)))
      setOperatorMessage(status === 'contacted' ? 'Lead marcado como contatado. Avançando.' : 'Lead retirado da fila. Avançando.')
    } catch (error) {
      setLastError(error instanceof Error ? error.message : 'Não foi possível atualizar o lead.')
    } finally {
      setOperatorBusy(false)
    }
  }


  const [localFirst,setLocalFirst]=useState(false)
  const [inboxFirst,setInboxFirst]=useState(true)
  function navigate(next:View) {
    setInboxFirst(next==='whatsapp'&&view!=='settings')
    setSelectedLead(null)
    setInspectorSection(undefined)
    setFocus(undefined)
    setView(next)
  }
  useEffect(()=>{setSelectedLead(null);setReviewDialog(null)},[view,setSelectedLead])
  return (
    <div className="app-stage">
      <div className="app-shell">
        <NavRail view={view} onView={navigate} />
        <main className="workspace">
          <div className="workspace-head"><header className="topbar"><div className="topbar__context"><span className="workspace-label">{sectionOf(view)[1]}</span><span className="topbar-divider" /><span>{viewLabels[view]}</span></div><AgencySwitch/><Jump onView={navigate}/><div className="topbar__status">{apiOnline ? <StatusDot tone="online" label="Conectado" /> : <StatusDot tone="offline" label="Sem conexão" />}<span className="configured-providers">{providerSummary}</span></div></header>
          {apiOnline && <><ClosingAlert/><AttentionAlert/><WebDraft onLocal={()=>{navigate('whatsapp');setInboxFirst(false);setLocalFirst(true)}} office={view==='office'}/></>}</div>
          <div className="workspace-body">
            <section className="primary-pane">
              <SectionTabs view={view} onView={navigate}/>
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
              {view === 'discover' && run?.db_run_id && result && terminal.has(run.status) && <div className="batch-toolbar"><span>Pesquisa persistida · qualificação comercial complementar</span><button className="button button--quiet" onClick={() => { setProspectingRun(run.db_run_id!); setView('autopilot') }}>Análise comercial</button></div>}
              {view === 'office' ? <Office onLocal={()=>{navigate('whatsapp');setLocalFirst(true)}} onConnection={()=>{setLocalFirst(false);navigate('whatsapp');setInboxFirst(false)}} onInbox={()=>{setLocalFirst(false);navigate('whatsapp');setInboxFirst(true)}} onView={navigate} onMission={(id,filter='all')=>{navigate('agency');setFocus({id,filter})}}/> : view === 'installation' ? <InstallationPanel installation={installation.data} failed={installation.isError || health.isError}
                onRefresh={refreshInstallation} onFinish={() => navigate('office')} />
                : view === 'projects' ? <Projects onOpen={openLead} onView={navigate}/>
                : view === 'agency' ? <Agency focus={focus} onOpen={openLead} onView={setView} providers={providers.data}
                  onRun={id => { setProspectingRun(id); setView('autopilot') }} />
                : view === 'whatsapp' ? <WhatsAppConnectionPanel localFirst={localFirst} inboxFirst={inboxFirst} onOpen={lead => openLead(lead, 'operations')} onSetup={() => setView('installation')} />
                : view === 'autopilot' ? <ProspectingPanel initialRun={prospectingRun} onRun={setProspectingRun} onSelect={openLead} onDiscover={() => setView('agency')} />
                : view === 'metrics' ? <ConversionMetricsPanel />
                : view === 'today' ? <DailyWorklist {...worklists} onReview={() => setView('review')} onDiscover={() => setView('agency')} />
                : view === 'review' ? <ReviewWorklist {...worklists} />
                : view === 'settings' ? <SettingsPanel onWhatsApp={() => setView('whatsapp')} health={health.data} value={settingsQuery.data?.settings} saving={settingsMutation.isPending} onSave={(value: LeadFlowSettings) => settingsMutation.mutate(value)} /> : view === 'pipeline' ? (
                <SalesPipeline leads={library.data?.leads ?? []} loading={library.isPending && apiOnline}
                  failed={library.isError || health.isError} onRetry={() => { if (apiOnline) void library.refetch(); else void health.refetch() }}
                  onSelect={openLead} moving={lifecycleMutation.isPending || restoreMutation.isPending}
                  onMove={(lead, status) => lifecycleMutation.mutate({ lead, status })} />
              ) : <section className="results-surface">
                <div className="results-toolbar"><div><p className="eyebrow">{view === 'discover' ? 'Fluxo de oportunidades' : viewLabels[view]}</p><h2>{view === 'discover' ? (result ? `${returned} novas empresas encontradas` : 'Resultados') : view === 'followups' ? `${followUps.data?.count ?? 0} acompanhamentos` : count(displayLeads.length,'lead','leads')}</h2></div>{view === 'queue' && queue.data && <div className="results-summary"><span>{queue.data.count} na fila</span>{daily&&<button className="button" onClick={adjustLimit}>WhatsApp · {daily.sent} de {daily.limit} hoje · {daily.reserved} reservados</button>}</div>}</div>
                {view === 'queue' && operatorItem && (
                  <div className="operator-card" aria-label="Modo operador da fila">
                    <div className="operator-card__head">
                      <div>
                        <p className="eyebrow">Contato individual</p>
                        <strong>{operatorIndex + 1} / {operatorItems.length}</strong>
                      </div>
                      <span>Enter abre · → pula · X descarta · Z restaura · ? ajuda</span>
                    </div>
                    <div className="operator-card__body">
                      <div className="operator-card__lead">
                        <strong>{operatorItem.lead.name}</strong>
                        <span>{[operatorItem.lead.location?.city, operatorItem.lead.location?.state].filter(Boolean).join(' · ') || 'Localidade não informada'}</span>
                        <span>{operatorItem.lead.segment} · {operatorItem.lead.website?.url||'Site não confirmado'}</span>
                        {operatorItem.triage?<details><summary>Nota comercial {operatorItem.triage.score} · Por quê?</summary>{operatorItem.triage.reason}</details>:<span>Potencial {operatorItem.lead.opportunity?.score??'—'}</span>}
                        <button className="button" onClick={()=>openLead(operatorItem.lead)}>Ver evidências</button>
                        <span>{operatorItem.lead.contact?.phone || operatorItem.lead.contact?.email || 'Sem contato principal'}</span>
                      </div>
                      <label>Mensagem · E para editar<textarea id="queue-text" rows={4} maxLength={4000} value={draft} disabled={preparedFor!==key||operatorBusy||opened===key} onChange={e=>{edit(e.target.value);setOpened('')}}/></label>
                      <div className="operator-card__actions">
                        <button className="button button--quiet" type="button" onClick={() => setOperatorIndex((current) => Math.max(0, current - 1))} disabled={operatorIndex === 0 || operatorBusy}>← Anterior</button>
                        <button className="button button--primary" type="button" onClick={openOperatorContact} disabled={operatorBusy||opened===key||preparedFor!==key||!draft.trim()}><OpenRegular /> Abrir conversa · Enter</button>
                        <button className="button button--quiet" type="button" onClick={() => void finishOperator('contacted')} disabled={operatorBusy||opened!==key}>Já enviei</button>
                        <button className="button button--quiet" type="button" onClick={() => skip()} disabled={operatorBusy}>Pular</button>
                        {opened===key&&<button className="button" disabled={operatorBusy} onClick={()=>setOpened('')}>Não enviei</button>}
                        <button className="button" disabled={operatorBusy} onClick={discard}>Descartar</button>
                      </div>
                    </div>
                    {operatorMessage && <div className="operator-card__message" role="status">{operatorMessage}</div>}
                  </div>
                )}
                {view!=='queue' && displayLeads.length > 0 && (
                  <div className="batch-toolbar">
                    <span><strong>{selectedLeads.length}</strong> selecionados</span>
                    <div>
                      <button className="button button--quiet" type="button" onClick={() => setSelectedKeys(new Set())} disabled={!selectedLeads.length || batchBusy}><DismissRegular /> Limpar</button>
                      <button className="button button--quiet" type="button" onClick={queueSelected} disabled={!selectedForContact.length || batchBusy}><SendRegular /> {batchBusy ? 'Processando…' : 'Adicionar à fila'}</button>
                    </div>
                  </div>
                )}
                {batchMessage && <div className="batch-message" role="status">{batchMessage}</div>}
                {!apiOnline && health.isError ? <div className="empty-state"><CloudCheckmarkRegular /><h3>Inicie a Conectado</h3><p>Abra outro terminal na raiz do projeto e execute <code>leadflow api</code>.</p><button className="button button--quiet" onClick={() => health.refetch()}><ArrowSyncRegular /> Tentar novamente</button></div>
                : displayLeads.length === 0 ? <div className="empty-state"><div className="empty-signal"><SearchRegular /></div><h3>{view === 'discover' ? 'Sem resultados para exibir' : 'Nenhum lead nesta visão'}</h3><p>{view === 'discover' ? 'A busca exclui empresas que já estão na biblioteca.' : 'Leads mudam de visão conforme você os aceita, ignora, esconde, coloca na fila ou marca como contatado.'}</p></div>
                : <LeadTable leads={displayLeads} selected={selectedLead} selectedKeys={selectedKeys} onSelectionChange={toggleSelection} onToggleAll={toggleAll} onSelect={openLead} />}
              </section>}
            </section>
            {selectedLead && <LeadInspector key={selectedLead.lead_key || selectedLead.name} lead={selectedLead} section={inspectorSection} onLeadUpdated={refreshLead}
              onStartWhatsApp={lead => { setSelectedLead(null); setReviewDialog(lead) }}
              moving={lifecycleMutation.isPending || restoreMutation.isPending} onRestore={lead => restoreMutation.mutate(lead)} settings={settingsQuery.data?.settings} onClose={() => { setSelectedLead(null); setInspectorSection(undefined) }} onLifecycle={(lead, status) => lifecycleMutation.mutate({ lead, status })} onEnqueue={(lead, message) => enqueueMutation.mutate({ lead, message })} />}
          </div>
          {reviewDialog && <WhatsAppStartDialog key={reviewDialog.lead_key} lead={reviewDialog}
            onQueue={()=>enqueueMutation.mutate({lead:reviewDialog})} onUpdate={onLifecycleSaved} onClose={() => setReviewDialog(null)} onStarted={() => {
              setReviewDialog(null)
              setView('today')
            }} />}
          <footer className="statusbar"><div><StatusDot tone={apiOnline ? 'online' : 'offline'} label={apiOnline ? 'Conectado' : 'Desconectado'} /></div><div>{usage && view === 'discover' && <span>Buscas {usage.search_calls ?? 0} · IA {usage.llm_calls ?? 0} · HTTP {usage.website_audits ?? 0} · Navegador {usage.browser_audits ?? 0} · Visual {usage.visual_audits ?? 0}</span>}<span>Dados locais</span></div></footer>
        </main>
      </div>
    </div>
  )
}

export default App
