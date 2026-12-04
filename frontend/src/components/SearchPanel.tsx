import { useEffect, useId, useState } from 'react'
import { SegmentPicker } from './SegmentPicker'
import type { FormEvent } from 'react'
import { ChevronDownRegular, SearchRegular, StopRegular } from '@fluentui/react-icons'
import type { Health, ProfileCatalog, ProviderCatalog, SearchPayload, SegmentCatalog } from '../lib/types'
import { profileLabel, providerLabel } from '../lib/ptBR'

export type SearchFormValue = SearchPayload
const defaultValue: SearchFormValue = {
  segment: 'marcenaria', city: 'Praia Grande', state: 'SP', country: 'Brazil', limit: 10,
  max_queries: 20, profile: 'website-sales', provider: 'auto', no_ai: false, require_phone: false,
  filter_pool_multiplier: 5, contact_strategy: 'digital-first', fulfill_quota: true, raw_discovery: false,
  use_cache: true, refresh_cache: false, cache_ttl_days: 14, use_memory: true,
  filters: { website: 'any', instagram: 'any', phone: 'any', email: 'any', readiness: 'any', require_any_contact: false },
  features: { investigate: true, investigation_limit: 3, investigation_budget: 2, audit_websites: true, audit_limit: 3, audit_timeout: 8, browser_audit: false, browser_audit_limit: 3, browser_timeout: 12, visual_audit: false, visual_audit_limit: 3 },
  budgets: { max_search_calls: 30, max_llm_calls: 30, max_website_audits: 25, max_browser_audits: 10, max_visual_audits: 10 },
}
type Props = { segments?: SegmentCatalog; profiles?: ProfileCatalog; providers?: ProviderCatalog; health?: Health; preferredProvider?: SearchPayload['provider']; browserAuditAvailable?: boolean; running: boolean; onSearch: (payload: SearchPayload) => void; onCancel: () => void }
type FeatureKey = 'investigate' | 'audit_websites' | 'browser_audit' | 'visual_audit'
const features: { key: FeatureKey; label: string; hint: string }[] = [
  { key: 'investigate', label: 'Investigar', hint: 'Completar dados e verificar identidade' },
  { key: 'audit_websites', label: 'Auditar sites', hint: 'Análise técnica do website' },
  { key: 'browser_audit', label: 'Experiência UX', hint: 'Análise com navegador (Playwright)' },
  { key: 'visual_audit', label: 'Visual por IA', hint: 'Avaliação visual com Gemini' },
]
const providerMarks: Record<string, string> = { auto: '✦', tavily: 'T', brave: 'B', outscraper: 'O' }

export function SearchPanel({ segments, profiles, providers, health, preferredProvider, browserAuditAvailable, running, onSearch, onCancel }: Props) {
  const [value, setValue] = useState<SearchFormValue>(defaultValue)
  const [advanced, setAdvanced] = useState(false)
  const advancedId = useId()
  useEffect(() => {
    if (preferredProvider) setValue(current => ({ ...current, provider: preferredProvider }))
  }, [preferredProvider])
  function featureAvailable(feature: FeatureKey) {
    if ((feature === 'investigate' || feature === 'visual_audit') && !health?.configured.gemini) return false
    return (feature !== 'browser_audit' && feature !== 'visual_audit') || browserAuditAvailable !== false
  }
  const raw = Boolean(value.raw_discovery)
  const filterCount = [value.filters.website, value.filters.instagram, value.filters.phone, value.filters.readiness].filter(item => item && item !== 'any').length + Number(value.filters.min_opportunity_score != null) + Number(value.filter_pool_multiplier !== defaultValue.filter_pool_multiplier)
  function update<K extends keyof SearchFormValue>(key: K, next: SearchFormValue[K]) { setValue(current => ({ ...current, [key]: next })) }
  function filter<K extends keyof SearchPayload['filters']>(key: K, next: SearchPayload['filters'][K]) { setValue(current => ({ ...current, filters: { ...current.filters, [key]: next } })) }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!value.segment.trim() || !value.city.trim() || running || !health || !Number.isInteger(value.limit) || value.limit < 1 || value.limit > 100) return
    const provider = providerOptions.find(option => option.slug === value.provider && option.configured)
    onSearch({
      ...value, segment: value.segment.trim(), city: value.city.trim(), state: value.state.trim(),
      provider: provider ? value.provider : 'auto',
      features: { ...value.features, investigate: value.features.investigate && featureAvailable('investigate'), browser_audit: value.features.browser_audit && featureAvailable('browser_audit'), visual_audit: value.features.visual_audit && featureAvailable('visual_audit') },
    })
  }
  const providerOptions = [{ slug: 'auto', configured: true }, ...(providers?.items ?? []).filter(item => item.slug !== 'gemini' && item.slug !== 'auto')]
  return <form className="search-panel" onSubmit={submit} aria-busy={running}>
    <div className="search-panel__heading"><div><p className="eyebrow">Inteligência comercial / descoberta</p><h1>Encontre a próxima oportunidade.</h1><p className="lf-search-subtitle">Escolha um mercado e descubra empresas para sua próxima venda.</p></div><div className="research-mode" aria-label="Núcleo de inteligência"><span>Núcleo de inteligência</span><strong>{!health ? 'API indisponível' : health.configured.gemini ? 'Gemini ativo' : 'Modo básico'}</strong></div></div>
    <fieldset className="lf-fieldset" disabled={running}>
      <div className="search-grid">
        <SegmentPicker value={value.segment} catalog={segments} onChange={segment => update('segment', segment)} />
        <label className="field field--wide"><span>Cidade</span><input required maxLength={120} value={value.city} onChange={e => update('city', e.target.value)}/></label>
        <label className="field field--state"><span>UF</span><input value={value.state} maxLength={3} onChange={e => update('state', e.target.value.toUpperCase())}/></label>
        <label className="field field--count"><span>Quantidade</span><input type="number" required min={1} max={100} step={1} value={value.limit} onChange={e => update('limit', Number(e.target.value) || 1)}/></label>
        <label className="field"><span>Perfil</span><select value={value.profile} onChange={e => update('profile', e.target.value)}>{!(profiles?.items ?? []).some(item => item.slug === value.profile) && <option value={value.profile}>{profileLabel(value.profile, value.profile)}</option>}{(profiles?.items ?? []).map(item => <option key={item.slug} value={item.slug}>{profileLabel(item.slug,item.label)}</option>)}</select></label>
        <label className="field"><span>Provedor</span><span className="lf-provider-field"><span className="lf-provider-icon" aria-hidden="true">{providerMarks[value.provider] || 'P'}</span><select value={value.provider} onChange={e => update('provider', e.target.value as SearchPayload['provider'])}>{providerOptions.map(item => <option key={item.slug} value={item.slug} disabled={!item.configured}>{providerLabel(item.slug)}{item.configured ? '' : ' · não configurado'}</option>)}</select></span></label>
      </div>
      <div className="research-mode-switch"><div><span className="eyebrow">Modo de pesquisa</span><strong>{raw ? 'Leads brutos' : 'Leads qualificados'}</strong><p>{raw ? 'Sem filtros comerciais. Você avalia cada candidato.' : 'Aplica os critérios do perfil para priorizar oportunidades.'}</p></div><div className="lf-mode-options" role="group" aria-label="Modo de pesquisa"><button type="button" aria-pressed={!raw} onClick={() => update('raw_discovery', false)}>Qualificado</button><button type="button" aria-pressed={raw} onClick={() => update('raw_discovery', true)}>Livre</button></div></div>
      <p className="lf-feature-heading">Etapas de análise</p>
      <div className="quick-options">{features.map(feature => <label className="check-control" key={feature.key} title={browserAuditAvailable === false && (feature.key === 'visual_audit' || feature.key === 'browser_audit') ? 'Requer Playwright e Chromium. Consulte Instalação e backup.' : feature.hint}><input type="checkbox" checked={value.features[feature.key] && featureAvailable(feature.key)}
        disabled={!featureAvailable(feature.key)} onChange={e => setValue(current => ({ ...current, features: { ...current.features, [feature.key]: e.target.checked } }))}/><span>{feature.label}</span></label>)}</div>
      <div className={`advanced-panel ${advanced && !raw ? 'is-open' : ''} ${raw ? 'is-disabled' : ''}`}>
        <div className="lf-advanced-head"><button className="advanced-toggle" type="button" disabled={raw} aria-expanded={advanced && !raw} aria-controls={advancedId} onClick={() => setAdvanced(current => !current)}><ChevronDownRegular aria-hidden="true"/> Filtros avançados{raw ? ' · inativos no modo livre' : ''}{!raw && filterCount > 0 && <span className="lf-filter-count">{filterCount}</span>}</button>{!raw && advanced && filterCount > 0 && <button className="button button--quiet lf-reset-filters" type="button" onClick={() => setValue(current => ({...current, filters: {...defaultValue.filters}, filter_pool_multiplier: defaultValue.filter_pool_multiplier}))}>Limpar filtros</button>}</div>
        <div id={advancedId} hidden={!advanced || raw}>
          {!raw && advanced && <div className="advanced-grid">
            <label className="field"><span>Site</span><select value={value.filters.website} onChange={e => filter('website',e.target.value as SearchPayload['filters']['website'])}><option value="any">Qualquer</option><option value="not_found">Sem site verificado</option><option value="present">Com site</option><option value="unknown">Desconhecido</option><option value="unreachable">Inacessível</option></select></label>
            <label className="field"><span>Instagram</span><select value={value.filters.instagram} onChange={e => filter('instagram',e.target.value as SearchPayload['filters']['instagram'])}><option value="any">Qualquer</option><option value="present">Presente</option><option value="missing">Ausente</option></select></label>
            <label className="field"><span>Celular</span><select value={value.filters.phone} onChange={e => filter('phone',e.target.value as SearchPayload['filters']['phone'])}><option value="any">Qualquer</option><option value="present">Presente</option><option value="missing">Ausente</option></select></label>
            <label className="field"><span>Prontidão</span><select value={value.filters.readiness} onChange={e => filter('readiness',e.target.value as SearchPayload['filters']['readiness'])}><option value="any">Pronto + verificar</option><option value="ready">Pronto</option><option value="verify">Verificar</option></select></label>
            <label className="field"><span>Potencial mínimo</span><input type="number" min={0} max={100} step={1} value={value.filters.min_opportunity_score ?? ''} placeholder="0–100" onChange={e => filter('min_opportunity_score',e.target.value ? Number(e.target.value) : undefined)}/></label>
            <label className="field"><span>Amplitude da busca</span><select value={value.filter_pool_multiplier} onChange={e => update('filter_pool_multiplier',Number(e.target.value))}>{Array.from({length:8},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}×</option>)}</select></label>
          </div>}
        </div>
      </div>
    </fieldset>
    <div className="search-actions"><p className="search-hint">{!health ? 'Conecte a API local para iniciar.' : raw ? 'Modo livre: revise os resultados antes de abordar.' : 'Qualidade antes de quantidade. Resultados insuficientes são informados.'}</p>{running ? <button className="button button--quiet" type="button" onClick={onCancel}><StopRegular aria-hidden="true"/> Cancelar</button> : <button className="button button--primary" type="submit" disabled={!health || health.database_ready === false || !value.segment.trim() || !value.city.trim()}><SearchRegular aria-hidden="true"/> Buscar oportunidades</button>}</div>
  </form>
}
