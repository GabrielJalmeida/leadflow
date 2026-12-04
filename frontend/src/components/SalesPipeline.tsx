import { useState } from 'react'
import { CalendarClockRegular, SearchRegular } from '@fluentui/react-icons'
import type { LeadCard, LifecycleStatus } from '../lib/types'

const stages = [
  ['accepted', 'Aceitos'],
  ['contacted', 'Contatados'],
  ['awaiting_response', 'Aguardando resposta'],
  ['responded', 'Responderam'],
  ['proposal_sent', 'Proposta enviada'],
  ['negotiating', 'Negociação'],
  ['won', 'Ganhos'],
  ['lost', 'Perdidos'],
] as const
type Stage = typeof stages[number][0]
type StageFilter = Stage | 'open' | 'all'
const stageLabels = new Map<LifecycleStatus, string>(stages)
const isClosed = (stage?: LifecycleStatus) => stage === 'won' || stage === 'lost'
const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const dateLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function activity(lead: LeadCard, now: number, tomorrow: number) {
  if (isClosed(lead.lifecycle?.status)) return { priority: 4, label: 'Encerrada', when: 0 }
  const when = Date.parse(lead.lifecycle?.follow_up_at ?? '')
  if (!Number.isFinite(when)) return { priority: 2, label: 'Sem retorno agendado', when: 0 }
  if (when < now) return { priority: 0, label: 'Retorno atrasado', when }
  if (when < tomorrow) return { priority: 1, label: 'Retorno hoje', when }
  return { priority: 3, label: 'Retorno agendado', when }
}

export function SalesPipeline({ leads, loading, failed, onRetry, onSelect, onMove, moving }: {
  leads: LeadCard[]
  loading: boolean
  failed: boolean
  onRetry: () => void
  onSelect: (lead: LeadCard) => void
  onMove: (lead: LeadCard, stage: LifecycleStatus) => void
  moving: boolean
}) {
  const [stage, setStage] = useState<StageFilter>('open')
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('any')
  const now = Date.now()
  const tomorrow = new Date(now)
  tomorrow.setHours(24, 0, 0, 0)
  const deals = leads.filter(lead => lead.lifecycle && stageLabels.has(lead.lifecycle.status))
    .map(lead => ({ lead, state: lead.lifecycle!.status, ...activity(lead, now, tomorrow.getTime()) }))
  const term = fold(query.trim())
  const matching = deals.filter(({ lead, state, priority }) =>
    (stage === 'all' || (stage === 'open' ? !isClosed(state) : stage === state)) &&
    (action === 'any' || (action === 'due' ? priority <= 1 : priority === 2)) &&
    fold([lead.name, lead.location?.city, lead.location?.state].filter(Boolean).join(' ')).includes(term)
  ).sort((a, b) => a.priority - b.priority || a.when - b.when || a.lead.name.localeCompare(b.lead.name, 'pt-BR'))

  return (
    <section className="results-surface sales-pipeline">
      <div className="results-toolbar">
        <h2>Pipeline de vendas</h2>
        <div className="results-summary"><span>{deals.filter(deal => !isClosed(deal.state)).length} em andamento</span><span>{deals.filter(deal => deal.priority <= 1).length} retornos para hoje ou atrasados</span></div>
      </div>
      <div className="sales-pipeline__stages" aria-label="Filtrar por etapa">
        {stages.map(([value, label]) => (
          <button type="button" key={value} className="button button--quiet" aria-pressed={stage === value}
            onClick={() => { setStage(stage === value ? 'open' : value); setAction('any') }}>
            <span>{label}</span><strong>{deals.filter(deal => deal.state === value).length}</strong>
          </button>
        ))}
      </div>
      <div className="sales-pipeline__filters">
        <label className="field"><span><SearchRegular aria-hidden="true" /> Buscar por empresa ou cidade</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="field"><span>Etapa</span><select value={stage} onChange={event => setStage(event.target.value as StageFilter)}>
          <option value="open">Em andamento</option><option value="all">Todas as etapas</option>
          {stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="field"><span>Próxima ação</span><select value={action} onChange={event => setAction(event.target.value)}>
          <option value="any">Qualquer</option><option value="due">Retorno hoje ou atrasado</option><option value="unscheduled">Sem retorno agendado</option>
        </select></label>
      </div>
      {loading ? <p className="pipeline-empty" role="status">Carregando oportunidades…</p>
        : failed ? <div className="pipeline-empty" role="alert">Não foi possível carregar o Pipeline. <button type="button" className="button button--quiet" onClick={onRetry}>Tentar novamente</button></div>
        : matching.length ? (
          <ul className="sales-pipeline__list" aria-label="Oportunidades">
            {matching.map(({ lead, state, priority, label, when }) => (
              <li className="sales-pipeline__row" key={lead.lead_key}>
                <button type="button" className="sales-pipeline__name" onClick={() => onSelect(lead)}>
                  <strong>{lead.name}</strong><span>{[lead.location?.city, lead.location?.state].filter(Boolean).join(' · ')}</span>
                </button>
                <div className="sales-pipeline__action" data-priority={priority}>
                  <span><CalendarClockRegular aria-hidden="true" /> {label}</span>
                  {when > 0 && <small>{dateLabel.format(when)}</small>}
                </div>
                <select className="lifecycle-select" value={state} aria-label={`Etapa de ${lead.name}`}
                  disabled={moving || !lead.lead_key}
                  onChange={event => onMove(lead, event.target.value as Stage)}>
                  {stages.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
                </select>
              </li>
            ))}
          </ul>
        ) : <p className="pipeline-empty" role="status">Nenhuma oportunidade para estes filtros.</p>}
    </section>
  )
}
