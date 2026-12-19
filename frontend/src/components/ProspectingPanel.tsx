import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CommercialCriterion, LeadCard, ProspectingItem } from '../lib/types'
import type { InspectorSection } from './CommercialWorklists'

const taskLabels: Record<string, string> = { queued: 'Na fila', running: 'Executando', retry_scheduled: 'Aguardando tentativa', blocked: 'Bloqueada', succeeded: 'Rascunho pronto', failed: 'Falhou', cancelled: 'Cancelada' }
const signalLabels = { confirmed: 'Confirmado', absent: 'Ausente', unknown: 'Desconhecido' }
const bandLabels = { high: 'Alta prioridade', investigate: 'Investigar', low: 'Baixa pontuação' }

function SignalEditor({ item, criterion, onDone }: { item: ProspectingItem; criterion: CommercialCriterion; onDone: () => void }) {
  const [status, setStatus] = useState(criterion.status)
  const [reference, setReference] = useState(criterion.origin === 'operator' ? criterion.reference?.reference ?? '' : '')
  const mutation = useMutation({ mutationFn: () => api.observeProspecting(item.lead.lead_key!, { criterion: criterion.criterion, status, reference }), onSuccess: onDone })
  return <form className="prospect-observation" onSubmit={e => { e.preventDefault(); mutation.mutate() }}>
    <label className="field"><span>Observação do operador</span><select value={status} onChange={e=>setStatus(e.target.value as typeof status)}>
      <option value="unknown">Desconhecido / não verificado</option><option value="confirmed">Confirmado por mim</option><option value="absent">Ausente após verificação</option>
    </select></label>
    <label className="field"><span>Fonte consultada (URL ou referência)</span><input value={reference} maxLength={500} onChange={e=>setReference(e.target.value)} placeholder="Ex.: página pública, data e constatação" required={status !== 'unknown'} /></label>
    <button className="button button--quiet" disabled={mutation.isPending || (status !== 'unknown' && !reference.trim())}>Salvar observação</button>
    {mutation.error && <p className="settings-help" role="alert">{mutation.error.message}</p>}
  </form>
}

function EvidencePanel({ item, onRefresh }: { item: ProspectingItem; onRefresh: () => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  return <div className="prospect-evidence">
    <p className="settings-help">O score não prova intenção de compra. Dados não verificados não recebem pontos. Observações manuais são atribuídas ao operador.</p>
    {item.assessment.criteria.map(c => <div className="prospect-signal" key={c.criterion}>
      <div className="prospect-signal-top"><strong>{c.label}</strong><span>{c.points}/{c.weight}</span></div>
      <span className="settings-help">{signalLabels[c.status]} · {c.origin === 'research' ? 'Pesquisa existente' : c.origin === 'operator' ? 'Operador' : 'Sem evidência'}</span>
      {c.reference && <p className="prospect-ref">{c.reference.reference || [c.reference.source, c.reference.detail, c.reference.url].filter(Boolean).join(' · ')}
        {c.reference.rating != null && <> · {c.reference.rating}/5 ({c.reference.review_count} avaliações)</>}
        {c.reference.observed_at && <> · {c.reference.observed_at.slice(0, 10)}</>}
      </p>}
      {c.criterion !== 'no_website' && <button type="button" className="button button--quiet" onClick={()=>setEditing(editing === c.criterion ? null : c.criterion)}>{editing === c.criterion ? 'Fechar' : 'Registrar evidência'}</button>}
      {editing === c.criterion && <SignalEditor key={c.criterion} item={item} criterion={c} onDone={()=>{setEditing(null); onRefresh()}} />}
    </div>)}
  </div>
}

export function ProspectingPanel({ initialRun, onRun, onSelect, onDiscover }: { initialRun?: number; onRun: (id: number) => void; onSelect: (lead: LeadCard, section?: InspectorSection) => void; onDiscover: () => void }) {
  const qc = useQueryClient()
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [blocked, setBlocked] = useState<string[]>([])
  const [filter, setFilter] = useState<'all' | 'eligible' | 'missing'>('all')
  const runs = useQuery({ queryKey: ['prospecting-runs'], queryFn: api.prospectingRuns })
  const runId = runs.data?.items.some(r=>r.id===initialRun) ? initialRun : runs.data?.items[0]?.id
  const query = useQuery({ queryKey: ['prospecting-run', runId], queryFn: () => api.prospectingRun(runId!), enabled: runId != null, refetchInterval: 3000 })
  const policy = useQuery({ queryKey: ['autopilot-policy'], queryFn: api.automationPolicy, refetchInterval: 5000 })
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['prospecting-run'] }); void qc.invalidateQueries({ queryKey: ['prospecting-runs'] }); void qc.invalidateQueries({ queryKey: ['autopilot-tasks'] }); void qc.invalidateQueries({ queryKey: ['autopilot-policy'] }) }
  const evaluate = useMutation({ mutationFn: api.evaluateProspecting, onSuccess: data=>{qc.setQueryData(['prospecting-run', data.run_id], data); setNotice('Avaliação comercial salva.'); refresh()} })
  const batch = useMutation({ mutationFn: ({id,keys}:{id:number;keys:string[]}) => api.prospectingDrafts(id, keys), onSuccess: result=>{
    setNotice(`${result.created} tarefa(s) criada(s) · ${result.existing} já existente(s) · ${result.blocked} bloqueada(s).`)
    setBlocked(result.items.filter(x=>x.status==='blocked').map(x=>x.reason || 'Bloqueado')); setSelection(new Set()); refresh()
  } })
  const diagnostic = useMutation({ mutationFn: api.autopilotDiagnostic })
  const changePolicy = useMutation({ mutationFn: api.saveAutomationPolicy, onSuccess: refresh })
  const data=query.data
  const run = runs.data?.items.find(r=>r.id===runId)
  const items=data?.items || []
  const selectable=(i: ProspectingItem)=>i.draft_eligible && i.assessment_state==='saved'
  const available=items.filter(selectable)
  const keys=available.map(i=>i.lead.lead_key!).filter(key=>selection.has(key)).slice(0,20)
  const visible=items.filter(i=>filter==='all' || (filter==='eligible' ? selectable(i) : i.assessment.coverage<100))
  const busy=batch.isPending||evaluate.isPending
  return <section className="results-surface commercial-worklist prospecting-panel">
    <header className="results-toolbar"><div><p className="eyebrow">Central de operação</p><h2>Análise comercial</h2></div><span className="prospect-status" data-paused={policy.data?.paused ?? true}><i />{policy.data?.paused ? 'Pausado' : policy.data ? 'Pronto para processar' : 'Conectando'}</span></header>
    <div className="prospect-intro">
      <p>O Autopilot prepara rascunhos enquanto o LeadFlow está aberto. Você revisa e envia as mensagens.</p>
      <div className="composer-actions">
        <button className="button button--quiet" onClick={onDiscover}>Buscar oportunidades</button>
        {policy.data && <button type="button" className={policy.data.paused ? 'button button--primary' : 'button button--quiet'} disabled={changePolicy.isPending} onClick={()=>changePolicy.mutate({...policy.data!,paused:!policy.data!.paused})}>{changePolicy.isPending?'Atualizando…':policy.data.paused?'Retomar rascunhos':'Pausar rascunhos'}</button>}
      </div>

      {policy.data?.real_enabled && <p className="prospect-cost-note">Gemini real está habilitado nas configurações. Tarefas reais podem consumir a cota configurada.</p>}
      {diagnostic.isError && <p className="settings-help" role="alert">Falha no diagnóstico: {diagnostic.error.message}</p>}
      {changePolicy.isError && <p className="settings-help" role="alert">Não foi possível alterar o Autopilot: {changePolicy.error.message}</p>}
      {diagnostic.data && <div className="prospect-card" role="status">
        <strong>{diagnostic.data.ok?'Simulação concluída com sucesso':'Simulação não concluída'}</strong>
        <p className="settings-help">Diagnóstico isolado: tarefa sintética, worker real, resultado reaberto do SQLite temporário. Nenhum lead ou tarefa acrescentado à biblioteca. Nenhuma chamada de rede.</p>
        {diagnostic.data.result && <p>{diagnostic.data.result.message}</p>}
        <p className="settings-help">{diagnostic.data.events.length} eventos registrados · {diagnostic.data.state}</p>
      </div>}
      {policy.data?.paused && <p className="settings-help">Tarefas existentes aguardam até você retomar o processamento.</p>}
      <details className="prospect-diagnostics"><summary>Diagnóstico técnico</summary>
        <p className="settings-help">Executa uma tarefa fictícia em banco temporário para conferir o worker e a gravação local.</p>
        <button type="button" className="button button--quiet" disabled={diagnostic.isPending} onClick={()=>diagnostic.mutate()}>{diagnostic.isPending?'Verificando…':'Executar diagnóstico'}</button>
        {diagnostic.data && <p role="status">{diagnostic.data.ok?'Diagnóstico concluído':'Diagnóstico falhou'} · {diagnostic.data.events.length} eventos · {diagnostic.data.state}</p>}
      </details>
    </div>
    <div className="prospect-run-heading"><strong>1. Avaliação automática</strong><span>A avaliação usa dados já salvos e não consome IA.</span></div>
    <div className="worklist-toolbar">
      <label className="field"><span>Pesquisa salva</span><select aria-label="Pesquisa salva" value={runId??''} disabled={busy||!runs.data?.items.length} onChange={e=>{onRun(Number(e.target.value));setSelection(new Set());setExpanded(null);setNotice('');setBlocked([])}}>
        {!runs.data?.items.length && <option value="">Nenhuma pesquisa disponível</option>}
        {runs.data?.items.map(r=><option key={r.id} value={r.id}>#{r.id} · {[r.segment,r.city,r.state].filter(Boolean).join(' / ')} · {r.lead_count} leads</option>)}
      </select></label>
      <button className="button" hidden={!items.some(i=>i.assessment_state!=='saved')} disabled={!run||busy} onClick={()=>evaluate.mutate(runId!)}>{evaluate.isPending?'Avaliando…':'Avaliar oportunidades'}</button>
    </div>
    {run && <p className="prospect-intro settings-help">Execução #{run.id} · {run.run_status} · {run.lead_count}/{run.requested_limit} leads persistidos. Avaliação usa os fatos atuais da biblioteca, não um retrato histórico da busca.</p>}
    {data && <>
      <div className="prospect-metrics">
        {[['Encontrados',data.counts.leads],['Avaliação salva',data.counts.assessed],['Elegíveis a rascunho',data.counts.eligible],['Com rascunho salvo',data.counts.drafts_succeeded]].map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}
      </div>
      <div className="worklist-toolbar">
        <label className="field"><span>Exibir</span><select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Todos</option><option value="eligible">Prontos para rascunho</option><option value="missing">Evidências faltantes</option></select></label>
        <button className="button button--quiet" disabled={!available.length||busy} onClick={()=>setSelection(new Set(available.slice(0,20).map(i=>i.lead.lead_key!)))}>Selecionar elegíveis ({Math.min(available.length,20)})</button>
        <button className="button button--quiet" disabled={!selection.size||busy} onClick={()=>setSelection(new Set())}>Limpar</button>
        <button className="button button--primary" disabled={!keys.length||busy} onClick={()=>batch.mutate({id:runId!,keys})}>{batch.isPending?'Criando tarefas…':`Criar tarefas de rascunho (${keys.length})`}</button>
      </div>
      <p className="settings-help prospect-batch-note">A ação em lote cria tarefas locais controladas. Para usar o Gemini em um lead, abra o rascunho do lead, selecione Gemini real e confirme a configuração de uso.</p>
      {notice && <p className="prospect-intro" role="status">{notice}{blocked.map((b,i)=><span key={i} className="settings-help"> · {b}</span>)}</p>}
      <div className="prospect-list">
        {visible.map(item=>{
          const key=item.lead.lead_key!
          return <article className="prospect-card" key={key}>
            <div className="prospect-card-head">
              <label className="prospect-check"><input type="checkbox" aria-label={`Selecionar ${item.lead.name}`} checked={selection.has(key)&&selectable(item)} disabled={!selectable(item)||busy||(!selection.has(key)&&selection.size>=20)} onChange={e=>setSelection(old=>{const next=new Set(old); e.target.checked?next.add(key):next.delete(key);return next})}/></label>
              <div className="prospect-name"><strong>{item.lead.name}</strong><span>{[item.lead.segment,item.lead.location.city,item.lead.location.state].filter(Boolean).join(' · ')}</span></div>
              <div className="prospect-score"><strong>{item.assessment.score}<small>/100</small></strong><span>{bandLabels[item.assessment.band]}</span></div>
            </div>
            <div className="prospect-meta"><span>Evidência: {item.assessment.coverage}% do peso</span><span>{item.assessment_state==='saved'?'Avaliação salva':item.assessment_state==='stale'?'Reavaliar alterações':'Prévia não salva'}</span></div>
            <div className="prospect-bar"><div style={{width:`${item.assessment.score}%`}}/></div>
            {item.blocker && <p className="settings-help">{item.blocker}</p>}
            {!item.blocker && <p className="settings-help">Elegível para rascunho · não implica autorização de envio.</p>}
            {item.latest_task && <p className="settings-help">Última tarefa: {taskLabels[item.latest_task.state]} · {item.latest_task.mode==='gemini'?'Gemini':'Simulação'}</p>}
            <div className="composer-actions">
              <button className="button button--quiet" onClick={()=>onSelect(item.lead,item.draft_eligible?'autopilot':'review')}>{item.draft_eligible?'Abrir rascunhos':'Revisar lead'}</button>
              <button className="button button--quiet" aria-expanded={expanded===key} onClick={()=>setExpanded(expanded===key?null:key)}>{expanded===key?'Ocultar critérios':'Ver critérios e fontes'}</button>
            </div>
            {expanded===key && <EvidencePanel item={item} onRefresh={refresh}/>}
          </article>
        })}
        {!visible.length && <p className="worklist-empty">Nenhum lead neste filtro.</p>}
      </div>
    </>}
    {!runs.isPending && !runs.data?.items.length && !runs.isError && <p className="worklist-empty">Faça uma pesquisa em Descobrir para iniciar. Nenhum lead fictício será criado.</p>}
    {[runs.error,query.error,policy.error,changePolicy.error,evaluate.error,batch.error,diagnostic.error].filter(Boolean).map((e,i)=><p className="prospect-intro settings-help" role="alert" key={i}>{e?.message}</p>)}
  </section>
}
