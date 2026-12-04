import { ErrorCircleRegular } from '@fluentui/react-icons'
import { opportunityLabel } from '../lib/ptBR'
import type { ResearchContract, RunSnapshot } from '../lib/types'

const stageLabels: Record<string, string> = {
  planning: 'Planejando a pesquisa',
  discovery: 'Buscando empresas nas fontes',
  extraction: 'Extraindo empresas dos resultados',
  memory: 'Conferindo registros já conhecidos',
  enrichment: 'Complementando os dados dos candidatos',
  investigation: 'Verificando identidade e presença digital',
  website_audit: 'Auditando os sites encontrados',
  browser_audit: 'Testando os sites no navegador',
  visual_audit: 'Analisando a aparência dos sites',
  ranking: 'Aplicando critérios e ordenando oportunidades',
  saving: 'Salvando o resultado',
}

const budgetLabels: Record<string, string> = {
  search: 'Buscas externas',
  llm: 'Chamadas de IA',
  website_audit: 'Auditorias web',
  browser_audit: 'Testes no navegador',
  visual_audit: 'Análises visuais',
}

export function RunProgressPanel({ run, pollingError }: { run: RunSnapshot; pollingError: boolean }) {
  const step = run.progress
  const budget = Object.entries(step?.budget ?? {}).filter(([kind, count]) =>
    kind === 'search' || kind === 'llm' || count.used > 0)
  const stage = run.status === 'cancelling' ? 'Aguardando a operação em curso para cancelar…'
    : pollingError ? 'Tentando reconectar para atualizar o progresso…'
    : (step && stageLabels[step.stage]) || 'Preparando a pesquisa'
  return (
    <div className="run-banner run-progress">
      <div className="run-banner__signal" aria-hidden="true"><span /><span /><span /></div>
      <div className="run-progress__content">
        <div role="status"><strong>Pesquisa em andamento</strong><span>{stage}</span></div>
        {step && <div className="run-progress__stats">
          {step.stage !== 'planning' && <span>{step.queries} consultas concluídas</span>}
          <span>{step.candidates} candidatos únicos</span>
          {step.eligible != null && <span>{step.eligible} passaram pelos critérios</span>}
          {step.total != null && step.total > 0 && !['discovery', 'ranking'].includes(step.stage) &&
            <span>{step.completed} de {step.total} revisados nesta etapa</span>}
        </div>}
        {budget.length > 0 && <div className="run-progress__stats" aria-label="Uso dos limites">
          {budget.map(([kind, count]) => <span key={kind}>{budgetLabels[kind] || kind} {count.used}/{count.limit}</span>)}
        </div>}
      </div>
    </div>
  )
}

const filterLabels: Record<string, string> = {
  instagram: 'Instagram fora do critério', phone: 'Telefone fora do critério', email: 'E-mail fora do critério',
  not_ready: 'Identidade ainda precisa de revisão', already_ready: 'Empresa já pronta para contato',
  opportunity_score: 'Pontuação abaixo do mínimo', technical_audit_missing: 'Sem auditoria técnica',
  technical_score: 'Pontuação técnica fora do intervalo', browser_audit_missing: 'Sem teste no navegador',
  browser_score: 'Pontuação de experiência fora do intervalo', visual_audit_missing: 'Sem análise visual',
  visual_confidence: 'Confiança da análise visual insuficiente', visual_score: 'Pontuação visual fora do intervalo',
  no_contact_channel: 'Sem um canal de contato aproveitável',
  'website=unknown': 'Site ainda não confirmado', 'website=present': 'Site já identificado',
  'website=not_found': 'Site não localizado', 'website=unreachable': 'Checagem do site inconclusiva',
}

function filterLabel(reason: string) {
  if (reason.startsWith('opportunity=')) return `Tipo de oportunidade — ${opportunityLabel(reason.slice('opportunity='.length))}`
  return filterLabels[reason] || 'Outros critérios'
}

export function PartialRunSummary({ summary }: { summary: ResearchContract['run'] }) {
  const discovery = summary.discovery
  const quality = summary.quality
  const budgetKind = summary.stop_reason?.match(/orçamento de (\w+) atingido/)?.[1]
  const issues = new Map<string, number>()
  for (const [reason, count] of Object.entries(quality?.filter_rejection_reasons ?? {})) {
    const label = filterLabel(reason)
    issues.set(label, (issues.get(label) ?? 0) + count)
  }
  const reasons = [...issues].sort((a, b) => b[1] - a[1])
  const explanation = summary.status === 'partial_budget'
    ? budgetKind ? `A pesquisa atingiu o limite de ${(budgetLabels[budgetKind] || 'operações').toLowerCase()}.` : 'A pesquisa atingiu um limite de operações.'
    : 'Os candidatos encontrados renderam menos oportunidades do que a quantidade pedida.'
  return (
    <div className="message-bar message-bar--warning run-summary">
      <ErrorCircleRegular aria-hidden="true" />
      <div className="run-summary__body">
        <div role="status">
          <strong>Quantidade parcial de oportunidades.</strong>
          <span>{summary.returned_results ?? 0} de {summary.requested_results ?? '—'} solicitadas. {explanation}</span>
        </div>
        <dl>
          {([
            ['Consultas', discovery?.queries_executed],
            ['Candidatos únicos', discovery?.unique_candidates],
            ['Já na base (ocorrências)', discovery?.existing_leads_skipped],
            ['Rejeitados pelos filtros', quality?.filter_rejected],
          ] as const).filter(([, value]) => value != null).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          )}
        </dl>
        {reasons.length > 0 && <details>
          <summary>Ver motivos dos filtros</summary>
          <p>Um candidato pode aparecer em mais de um motivo.</p>
          <ul>{reasons.map(([reason, count]) => <li key={reason}>{reason} · {count}</li>)}</ul>
        </details>}
      </div>
    </div>
  )
}
