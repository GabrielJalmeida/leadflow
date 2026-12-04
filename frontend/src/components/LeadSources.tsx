import { ArrowUpRightRegular } from '@fluentui/react-icons'
import type { LeadEvidence } from '../lib/types'

const fields = [
  ['website', 'Site'],
  ['phone', 'Telefone'],
  ['socials', 'Redes sociais'],
  ['email', 'E-mail'],
  ['identity', 'Identidade'],
  ['address', 'Endereço'],
  ['discovery', 'Descoberta'],
] as const

const labels: Record<string, string> = {
  verified_field: 'Verificado na investigação',
  website_not_found: 'Site não localizado na investigação',
  official_site: 'Site indicado na listagem',
  website_audit: 'Checagem HTTP',
  browser_audit: 'Teste no navegador',
  visual_audit: 'Análise visual',
  local_search: 'Listagem encontrada',
  web_search: 'Resultado da busca web',
}

export function sourceUrl(value?: string | null): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return undefined
  }
}

function dateLabel(value: string) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('pt-BR')
}

export function LeadSources({ sources }: { sources: LeadEvidence[] }) {
  return (
    <section id="lead-sources" className="inspector-section lead-sources" aria-label="Fontes e verificações">
      <div className="section-title"><span>Fontes e verificações</span></div>
      {sources.length ? fields.map(([field, label]) => {
        const matches = sources.filter((entry) => entry.field === field)
        if (!matches.length) return null
        return (
          <div className="lead-source-group" key={field}>
            <h3>{label}</h3>
            <ul>
              {matches.map((entry, index) => {
                const url = sourceUrl(entry.url)
                const title = labels[entry.kind] || entry.kind
                return (
                  <li key={index}>
                    {url ? <a href={url} target="_blank" rel="noopener noreferrer">{title} <ArrowUpRightRegular aria-hidden="true" /></a> : <strong>{title}</strong>}
                    <small>{[entry.source, url && new URL(url).hostname, dateLabel(entry.observed_at)].filter(Boolean).join(' · ')}</small>
                    {entry.detail && entry.kind !== 'website_not_found' && <span>{entry.detail}</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      }) : <p className="muted">Nenhuma fonte de verificação registrada para este lead.</p>}
    </section>
  )
}
