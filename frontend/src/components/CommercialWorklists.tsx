import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { ArrowRightRegular } from '@fluentui/react-icons'
import { reviewChecks, stageLabel } from '../lib/commercial'
import type { LeadCard } from '../lib/types'
import { productionStates } from './ProductionPanel'
import { operationStates } from './OperationsPanel'
import { LeadContactChannels } from './LeadContactChannels'

export type InspectorSection = 'review' | 'follow-up' | 'brief' | 'proposal' | 'autopilot' | 'production' | 'production-real' | 'operations'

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

type ContactFilter = 'all' | 'with' | 'without'

function matchesContact(filter: ContactFilter, contact: string | null | undefined) {
  return filter === 'all' || Boolean(contact) === (filter === 'with')
}

export function ReviewWorklist({ leads, loading, error, onSelect, onRetry }: Props) {
  const [showReviewed, setShowReviewed] = useState(false)
  const [search, setSearch] = useState('')
  const [instagram, setInstagram] = useState<ContactFilter>('all')
  const [whatsapp, setWhatsApp] = useState<ContactFilter>('all')
  const candidates = leads.filter(lead => {
    const state = lead.lifecycle?.status ?? 'new'
    return lead.lead_key && !closingStages.has(state) && (lead.review || reviewStages.has(state))
  })
  const reviewedCount = candidates.filter(lead => lead.review?.status === 'reviewed').length
  const searchText = search.trim().toLocaleLowerCase('pt-BR')
  const visible = candidates
    .filter(lead => (lead.review?.status === 'reviewed') === showReviewed)
    .filter(lead => `${lead.name} ${commercialLocation(lead)}`.toLocaleLowerCase('pt-BR').includes(searchText))
    .filter(lead => matchesContact(instagram, lead.contact_channels?.instagram_url) &&
      matchesContact(whatsapp, lead.contact_channels?.whatsapp_number))
    .map(lead => ({ lead, checks: reviewChecks(lead) }))
    .sort((a, b) => Number(b.lead.review?.status === 'needs_more') - Number(a.lead.review?.status === 'needs_more') ||
      b.checks.length - a.checks.length)

  return <section className="results-surface commercial-worklist">
    <header className="results-toolbar review-header"><div><p className="eyebrow">Qualificação comercial</p><h2>Evidências dos leads</h2></div><span className="review-count">{visible.length} de {candidates.length} leads</span></header>
    <p className="worklist-guide">Confirme a empresa, os canais de contato e a situação do site antes de preparar a abordagem.</p>
    <div className="worklist-toolbar">
      <div aria-label="Filtrar evidências" role="group" className="worklist-filters review-tabs">
        <button type="button" className="button button--quiet" aria-pressed={!showReviewed} onClick={() => setShowReviewed(false)}>Pendentes ({candidates.length - reviewedCount})</button>
        <button type="button" className="button button--quiet" aria-pressed={showReviewed} onClick={() => setShowReviewed(true)}>Revisados ({reviewedCount})</button>
      </div>
      <label className="field"><span>Buscar na revisão</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label className="field"><span>Instagram</span>
        <select aria-label="Filtrar por Instagram" value={instagram} onChange={event => setInstagram(event.target.value as ContactFilter)}>
          <option value="all">Todos</option><option value="with">Com Instagram</option><option value="without">Sem Instagram</option>
        </select>
      </label>
      <label className="field"><span>WhatsApp</span>
        <select aria-label="Filtrar por número para WhatsApp" value={whatsapp} onChange={event => setWhatsApp(event.target.value as ContactFilter)}>
          <option value="all">Todos</option><option value="with">Com número para WhatsApp</option><option value="without">Sem número para WhatsApp</option>
        </select>
      </label>
    </div>
    {loading || error ? <WorklistState loading={loading} error={error} onRetry={onRetry} />
      : visible.length ? <ul className="worklist-rows review-rows">
        {visible.map(({ lead, checks }) => <li key={lead.lead_key} className="worklist-row review-row">
          <button type="button" className="sales-pipeline__name" onClick={() => onSelect(lead, 'review')}>
            <strong>{lead.name}</strong><span>{commercialLocation(lead)}</span>
          </button>
          <div className="worklist-detail review-detail">
            <LeadContactChannels lead={lead} />
            <small className="review-stage">{stageLabel(lead.lifecycle?.status)}</small>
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

export function DailyWorklist({ leads, loading, error, onSelect, onRetry, onReview, onDiscover }: Props & {
  onReview: () => void; onDiscover: () => void
}) {
  const automation = useQuery({ queryKey: ['autopilot-tasks'], queryFn: () => api.automationTasks(),
    refetchInterval: query => query.state.data?.items.some(t => ['queued', 'running', 'retry_scheduled'].includes(t.state)) ? 1000 : 5000 })
  const production = useQuery({ queryKey: ['production-pending'], queryFn: api.pendingProduction })
  const operations = useQuery({ queryKey: ['operations-pending'], queryFn: api.pendingOperations, refetchInterval: 5000 })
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
  const hasReviewableLeads = leads.some(lead => lead.lead_key && !closingStages.has(lead.lifecycle?.status ?? 'new') && (lead.review || reviewStages.has(lead.lifecycle?.status ?? 'new')))
  return <section className="results-surface commercial-worklist">
    <header className="results-toolbar"><h2>Hoje</h2></header>
    <div className="worklist-start">
      <p><strong>Comece pelo próximo passo desta tela.</strong> Revise empresas antes do contato. A primeira mensagem sai por você; conversas, pagamentos e entregas ficam organizados nas pendências abaixo.</p>
      <div className="operation-actions">
        <button type="button" className="button button--primary" onClick={onReview}>Revisar leads</button>
        <button type="button" className="button button--quiet" onClick={onDiscover}>Buscar novos leads</button>
      </div>
    </div>
    <section className="worklist-group">
      <h3>Conversas com clientes</h3>
      {operations.isPending ? <p className="worklist-empty" role="status">Carregando acompanhamentos…</p>
        : operations.isError ? <p role="alert" className="worklist-empty">Não foi possível carregar a operação real.</p>
        : operations.data?.items.length ? <ul className="worklist-rows">{operations.data.items.map(item => {
          const lead = leads.find(candidate => candidate.lead_key === item.lead_key)
          const next = item.payment_state === 'paid' ? 'Preparar entrega'
            : item.payment_state === 'awaiting_payment' ? 'Acompanhar Pix'
              : item.contact_state === 'approved' ? 'Enviar primeira mensagem e confirmar no LeadFlow'
                : item.whatsapp_notice || (item.contact_state === 'contacted' ? 'Acompanhar resposta'
                : item.contact_state === 'interested' ? 'Interesse · preparar conceito ou protótipo' : operationStates[item.contact_state])
          return <li key={item.lead_key} className="worklist-row">
            <div className="worklist-detail"><strong>{lead?.name ?? 'Lead'}</strong><span className="operation-notice"
              data-kind={item.payment_state === 'awaiting_payment' || item.whatsapp_notice?.startsWith('Pagamento') ? 'payment' : item.contact_state === 'interested' && item.payment_state === 'none' ? 'creative' : 'other'}>{next}</span></div>
            {lead && <button className="button button--quiet" type="button" onClick={() => onSelect(lead, 'operations')}>Abrir conversa</button>}
          </li>
        })}</ul> : !loading && !error && <div className="worklist-start">
          <p>{hasReviewableLeads
            ? 'Comece revisando uma empresa. Os contatos em andamento aparecem aqui.'
            : 'Comece buscando empresas em Descobrir. Depois, revise um lead para preparar o primeiro contato.'}</p>
          {hasReviewableLeads
            ? <button type="button" className="button button--primary" onClick={onReview}>Revisar leads</button>
            : <button type="button" className="button button--primary" onClick={onDiscover}>Buscar leads</button>}
        </div>}
    </section>
    {production.data?.items.length ? <section className="worklist-group">
      <h3>Produção assistida · Pendências</h3>
      <ul className="worklist-rows">{production.data.items.slice(0, 10).map(item => {
        const lead = leads.find(l => l.lead_key === item.lead_key)
        return <li key={item.id} className="worklist-row">
          <div className="worklist-detail"><strong>{lead?.name ?? 'Lead'}</strong>
            <span>{item.kind === 'concept' ? 'Conceito visual' : 'Site estático'} · {productionStates[item.state]} · {item.mode === 'real' ? 'Operação real' : 'Simulação'}</span>
          </div>
          {lead && <button className="button button--quiet" type="button" onClick={() => onSelect(lead, item.mode === 'real' ? 'production-real' : 'production')}>Abrir produção</button>}
        </li>
      })}</ul>
    </section> : null}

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
