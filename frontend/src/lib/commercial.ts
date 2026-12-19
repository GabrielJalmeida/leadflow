import type { LeadCard, LifecycleStatus } from './types'

import {stageOf} from './stages'

export function stageLabel(stage?: LifecycleStatus) {
  return stageOf(stage??'new')
}

export function reviewChecks(lead: LeadCard): string[] {
  const checks = []
  if (!['matched', 'probable_match'].includes(lead.identity?.status ?? '')) checks.push('Confirmar empresa e unidade')
  if (!lead.website?.status || ['unknown', 'unreachable'].includes(lead.website.status)) checks.push('Verificar presença digital e site')
  if (!lead.contact?.phone && !lead.contact?.email && !lead.contact?.socials?.length) checks.push('Encontrar um canal de contato')
  return checks
}
