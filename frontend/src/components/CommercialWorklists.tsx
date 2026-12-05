import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { ArrowRightRegular } from '@fluentui/react-icons'
import { reviewChecks, stageLabel } from '../lib/commercial'
import type { LeadCard } from '../lib/types'

export type InspectorSection = 'review' | 'follow-up' | 'brief' | 'proposal' | 'autopilot'

type Props = {
  leads: LeadCard[]
  loading: boolean
  error: boolean
  onSelect: (lead: LeadCard, section?: InspectorSection) => void
  onRetry: () => void
}

const closingStages = new Set(['hidden', 'ignored', 'won', 'lost'])
const reviewStages = new Set(['new', 'accepted', 'queued'])

function commercialLocation(lead: LeadCard) {
  return [lead.segment, lead.location.city, lead.location.state].filter(Boolean).join(' · ')
}

function WorklistState({ loading, error, onRetry }: Pick<Props, 'loading' | 'error' | 'onRetry'>) {
  if (error) return <p className="worklist-empty" role="alert">Não foi possível carregar os leads. <button type="button" className="button button--quiet" onClick={onRetry}>Tentar novamente</button></p>
  if (loading) return <p className="worklist-empty" role="status">Carregando leads…</p>
  return null
}

export function ReviewWorklist({ leads, loading, error, onSelect, onRetry }: Props) {
  const [showReviewed, setShowReviewed] = useState(false)
  const [search, setSearch] = useState('')
  const candidates = leads.filter(lead => {
    const state = lead.lifecycle?.status ?? 'new'
    return lead.lead_key && !closingStages.has(state) && (lead.review || reviewStages.has(state))
  })
  const reviewedCount = candidates.filter(lead => lead.review?.status === 'reviewed').length
  const searchText = search.trim().toLocaleLowerCase('pt-BR')
  const visible = candidates
    .filter(lead => (lead.review?.status === 'reviewed') === showReviewed)
    .filter(lead => `${lead.name} ${commercialLocation(lead)}`.toLocaleLowerCase('pt-BR').includes(searchText))
    .map(lead => ({ lead, checks: reviewChecks(lead) }))
    .sort((a, b) => Number(b.lead.review?.status === 'needs_more') - Number(a.lead.review?.status === 'needs_more') ||
      b.checks.length - a.checks.length)

  return <section className="results-surface commercial-worklist">
    <header className="results-toolbar"><h2>Revisão de leads</h2></header>
    <div className="worklist-toolbar">
      <div aria-label="Filtrar revisão" role="group" className="worklist-filters">
        <button type="button" className="button button--quiet" aria-pressed={!showReviewed} onClick={() => setShowReviewed(false)}>Pendentes ({candidates.length - reviewedCount})</button>
        <button type="button" className="button button--quiet" aria-pressed={showReviewed} onClick={() => setShowReviewed(true)}>Revisados ({reviewedCount})</button>
      </div>
      <label className="field"><span>Buscar na revisão</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
    </div>
    {loading || error ? <WorklistState loading={loading} error={error} onRetry={onRetry} />
      : visible.length ? <ul className="worklist-rows">
        {visible.map(({ lead, checks }) => <li key={lead.lead_key} className="worklist-row">
          <button type="button" className="sales-pipeline__name" onClick={() => onSelect(lead, 'review')}>
            <strong>{lead.name}</strong><span>{commercialLocation(lead)}</span>
          </button>
          <div className="worklist-detail">
            <small>{stageLabel(lead.lifecycle?.status)}</small>
            {lead.review?.note && <span>{lead.review.note}</span>}
            {!showReviewed && <span>{checks.length ? checks.join(' · ') : 'Conferir fontes antes de aceitar'}</span>}
          </div>
          <button className="button button--quiet" type="button" onClick={() => onSelect(lead, 'review')}>{showReviewed ? 'Ver revisão' : 'Revisar'} <ArrowRightRegular aria-hidden="true" /></button>
        </li>)}
      </ul> : <p className="worklist-empty" role="status">Nenhum lead com esse filtro.</p>}
  </section>
}

const groupLabels = {
  overdue: 'Retornos atrasados',
  today: 'Retornos de hoje',
  proposal: 'Propostas aguardando resposta',
  next: 'Sem próximo passo',
} as const
type Group = keyof typeof groupLabels

export function DailyWorklist({ leads, loading, error, onSelect, onRetry }: Props) {
  const automation = useQuery({ queryKey: ['autopilot-tasks'], queryFn: () => api.automationTasks(),
    refetchInterval: query => query.state.data?.items.some(t => ['queued', 'running', 'retry_scheduled'].includes(t.state)) ? 1000 : 5000 })
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const tomorrow = new Date(now)
  tomorrow.setHours(24, 0, 0, 0)
  const groups: Record<Group, Array<{ lead: LeadCard; when: number }>> = { overdue: [], today: [], proposal: [], next: [] }
  for (const lead of leads) {
    const state = lead.lifecycle?.status ?? 'new'
    if (!lead.lead_key || state === 'new' || closingStages.has(state)) continue
    const when = Date.parse(lead.lifecycle?.follow_up_at ?? '')
    let group: Group | undefined
    if (when < now) group = 'overdue'
    else if (when < tomorrow.getTime()) group = 'today'
    else if (state === 'proposal_sent') group = 'proposal'
    else if (!Number.isFinite(when) && state !== 'queued') group = 'next'
    if (group) groups[group].push({ lead, when })
  }
  const entries = Object.entries(groups) as [Group, (typeof groups)[Group]][]
  return <section className="results-surface commercial-worklist">
    <header className="results-toolbar"><h2>Hoje</h2></header>
    <section className="worklist-group">
      <h3>Autopilot · Tarefas recentes</h3>
      {automation.isError ? <p className="worklist-empty" role="alert">Não foi possível carregar as tarefas.</p>
        : automation.data?.items.length ? <ul className="worklist-rows">{automation.data.items.slice(0, 10).map(task => {
          const lead = leads.find(l => l.lead_key === task.lead_key)
          const labels: Record<string, string> = { queued: 'Na fila', running: 'Executando', retry_scheduled: 'Aguardando tentativa', blocked: 'Bloqueada', succeeded: 'Rascunho pronto', failed: 'Falhou', cancelled: 'Cancelada' }
          return <li key={task.id} className="worklist-row">
            <div className="worklist-detail"><strong>{lead?.name ?? 'Lead'}</strong><span>{labels[task.state]} · {task.mode === 'simulation' ? 'Simulação' : 'Gemini'}</span></div>
            {lead && <button className="button button--quiet" onClick={() => onSelect(lead, 'autopilot')}>Ver tarefa <ArrowRightRegular aria-hidden="true" /></button>}
          </li>
        })}</ul> : <p className="worklist-empty">Nenhuma tarefa recente.</p>}
    </section>
    {loading || error ? <WorklistState loading={loading} error={error} onRetry={onRetry} /> : (
      <div className="worklist-groups">
        {entries.map(([group, items]) => <section className="worklist-group" key={group}>
          <h3>{groupLabels[group]} <span>{items.length}</span></h3>
          {items.length ? <ul className="worklist-rows">
            {items.sort((a, b) => (a.when || 0) - (b.when || 0)).map(({ lead, when }) => <li className="worklist-row" key={lead.lead_key}>
              <button type="button" className="sales-pipeline__name" onClick={() => onSelect(lead)}>
                <strong>{lead.name}</strong><span>{commercialLocation(lead)}</span>
              </button>
              <div className="worklist-detail"><small>{stageLabel(lead.lifecycle?.status)}</small>
                {Number.isFinite(when) && <time dateTime={new Date(when).toISOString()}>{new Date(when).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</time>}
                {lead.lifecycle?.follow_up_note && <span>{lead.lifecycle.follow_up_note}</span>}
              </div>
              <button type="button" className="button button--quiet" onClick={() => onSelect(lead, group === 'proposal' ? 'proposal' : 'follow-up')}>
                {group === 'proposal' ? 'Ver proposta' : Number.isFinite(when) ? 'Ver retorno' : 'Agendar retorno'} <ArrowRightRegular aria-hidden="true" />
              </button>
            </li>)}
          </ul> : null}
        </section>)}
        {entries.every(([, items]) => !items.length) && <p className="worklist-empty" role="status">Nenhuma pendência comercial nesta visão.</p>}
      </div>
    )}
  </section>
}
