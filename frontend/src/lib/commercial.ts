import type { LeadCard, LifecycleStatus } from './types'

const stageLabels: Record<LifecycleStatus, string> = {
  new: 'Novo', queued: 'Na fila', contacted: 'Contatado', accepted: 'Aceito',
  ignored: 'Ignorado', hidden: 'Escondido', awaiting_response: 'Aguardando resposta',
  responded: 'Respondeu', proposal_sent: 'Proposta enviada', negotiating: 'Negociação',
  won: 'Ganho', lost: 'Perdido',
}

export function stageLabel(stage?: LifecycleStatus) {
  return stageLabels[stage ?? 'new']
}

export function reviewChecks(lead: LeadCard): string[] {
  const checks = []
  if (!['matched', 'probable_match'].includes(lead.identity?.status ?? '')) checks.push('Confirmar empresa e unidade')
  if (!lead.website?.status || ['unknown', 'unreachable'].includes(lead.website.status)) checks.push('Verificar presença digital e site')
  if (!lead.contact?.phone && !lead.contact?.email && !lead.contact?.socials?.length) checks.push('Encontrar um canal de contato')
  return checks
}
