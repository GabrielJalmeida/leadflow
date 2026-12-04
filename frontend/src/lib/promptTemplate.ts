import type { LeadCard } from './types'

const tokenPattern = /\{\{\s*([\w-]+)\s*\}\}/g
export const exampleFields = {
  name: 'Marcenaria Exemplo',
  segment: 'marcenaria',
  city: 'Praia Grande',
  state: 'SP',
  opportunity_type: 'new_site',
  lead_context: 'Marcenaria Exemplo · Praia Grande/SP · Site ainda em verificação',
}

export function renderTemplate(template: string, fields: typeof exampleFields) {
  return template.replace(tokenPattern, (token, key: string) =>
    Object.hasOwn(fields, key) ? fields[key as keyof typeof fields] : token,
  )
}

export function unknownTemplateTokens(template: string) {
  return [...new Set([...template.matchAll(tokenPattern)]
    .filter(match => !Object.hasOwn(exampleFields, match[1])).map(match => match[0]))]
}

export function renderLeadPrompt(template: string, lead: LeadCard, context: string) {
  return renderTemplate(template, {
    name: lead.name || 'empresa',
    segment: lead.segment || 'negócio local',
    city: lead.location?.city || '',
    state: lead.location?.state || '',
    opportunity_type: lead.opportunity?.type || '',
    lead_context: context,
  })
}
