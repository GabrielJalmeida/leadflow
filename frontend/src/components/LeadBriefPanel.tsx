import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRightRegular, ClipboardRegular, SaveRegular, SparkleRegular } from '@fluentui/react-icons'
import { api } from '../lib/api'
import { renderLeadPrompt } from '../lib/promptTemplate'
import type { LeadBrief, LeadCard, LeadFlowSettings, SavedBrief } from '../lib/types'
import { sourceUrl } from './LeadSources'
import { PromptFeedback, usePromptLauncher } from './PromptLauncher'

const emptyBrief: LeadBrief = { objective: '', scope: '', preview_url: '' }

function briefText(lead: LeadCard, draft: LeadBrief) {
  const place = [lead.location.city, lead.location.state].filter(Boolean).join('/')
  const url = sourceUrl(lead.website?.url)
  return [
    `BRIEFING DE WEBSITE — ${lead.name}`,
    [lead.segment, place].filter(Boolean).join(' · '),
    url ? `Site registrado no LeadFlow: ${url}` : 'Site atual: verificar nas fontes.',
    draft.objective.trim() && `Objetivo: ${draft.objective.trim()}`,
    draft.scope.trim() && `Escopo proposto:\n${draft.scope.trim()}`,
    'Use apenas informações confirmadas. Identifique como hipótese o que ainda precisa de confirmação.',
  ].filter(Boolean).join('\n\n')
}

export function LeadBriefPanel({ lead, settings }: { lead: LeadCard; settings?: LeadFlowSettings }) {
  const key = lead.lead_key ?? ''
  const query = useQuery({ queryKey: ['brief', key], queryFn: () => api.getBrief(key), enabled: Boolean(key) })

  return <section id="lead-brief" className="inspector-section lead-brief" tabIndex={-1} aria-label="Briefing e prévia">
    <div className="section-title"><span>Briefing e prévia</span></div>
    {!key ? <p className="settings-help">O briefing fica disponível para leads salvos na base.</p>
      : query.isError && !query.data ? <p role="alert">Não foi possível carregar o briefing. <button type="button" className="button button--quiet" onClick={() => void query.refetch()}>Tentar novamente</button></p>
      : query.isPending ? <p role="status">Carregando briefing…</p>
      : <BriefEditor lead={lead} settings={settings} saved={query.data?.brief ?? null} />}
  </section>
}

function BriefEditor({ lead, settings, saved }: { lead: LeadCard; settings?: LeadFlowSettings; saved: SavedBrief | null }) {
  const [draft, setDraft] = useState<LeadBrief>(() => saved
    ? { objective: saved.objective, scope: saved.scope, preview_url: saved.preview_url }
    : emptyBrief)
  const [revision, setRevision] = useState(saved?.revision ?? 0)
  const [feedback, setFeedback] = useState('')
  const [copyFallback, setCopyFallback] = useState(false)
  const [savedUrl, setSavedUrl] = useState(saved?.preview_url ?? '')
  const queryClient = useQueryClient()
  const launcher = usePromptLauncher()
  const save = useMutation({
    mutationFn: () => api.saveBrief(lead.lead_key!, draft, revision),
    onSuccess: response => {
      queryClient.setQueryData(['brief', lead.lead_key], response)
      void queryClient.invalidateQueries({ queryKey: ['lead-production', lead.lead_key] })
      setRevision(response.brief.revision)
      setSavedUrl(response.brief.preview_url)
      setDraft({ objective: response.brief.objective, scope: response.brief.scope, preview_url: response.brief.preview_url })
      setFeedback('Briefing salvo.')
    },
  })
  const shareText = briefText(lead, draft)
  const preview = sourceUrl(savedUrl)
  const badLink = Boolean(draft.preview_url.trim() && !sourceUrl(draft.preview_url.trim()))

  function edit(field: keyof LeadBrief, value: string) {
    setDraft(current => ({ ...current, [field]: value }))
    setFeedback('')
    save.reset()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareText)
      setCopyFallback(false)
      setFeedback('Briefing copiado.')
    } catch {
      setCopyFallback(true)
      setFeedback('Selecione e copie o briefing abaixo.')
    }
  }

  function openPrototype() {
    if (!settings) return
    const fromTemplate = renderLeadPrompt(settings.prototype_prompt_template, lead, shareText)
    const hasContext = /\{\{\s*lead_context\s*\}\}/.test(settings.prototype_prompt_template)
    launcher.launch(hasContext ? fromTemplate : `${fromTemplate}\n\n${shareText}`, settings.prototype_ai)
  }

  return <>
    <fieldset className="proposal-fields" disabled={save.isPending}>
      <label className="field"><span>Objetivo do site</span>
        <textarea value={draft.objective} rows={3} maxLength={3000} onChange={event => edit('objective', event.target.value)} />
      </label>
      <label className="field"><span>Escopo e direcionamento</span>
        <textarea value={draft.scope} rows={4} maxLength={8000} onChange={event => edit('scope', event.target.value)} />
      </label>
      <label className="field"><span>Link da prévia</span>
        <input type="url" maxLength={2083} placeholder="https://..." value={draft.preview_url}
          aria-invalid={badLink} onChange={event => edit('preview_url', event.target.value)} />
      </label>
    </fieldset>
    {badLink && <p className="settings-help" role="alert">Informe um link HTTP ou HTTPS sem credenciais.</p>}
    <div className="composer-actions">
      <button type="button" className="button button--primary" disabled={save.isPending || badLink} onClick={() => save.mutate()}><SaveRegular /> {save.isPending ? 'Salvando…' : 'Salvar briefing'}</button>
      <button type="button" className="button button--quiet" onClick={() => void copy()}><ClipboardRegular /> Copiar briefing</button>
      {preview && <a className="button button--quiet" href={preview} target="_blank" rel="noopener noreferrer"><ArrowUpRightRegular /> Abrir prévia salva</a>}
    </div>
    <button type="button" className="button button--quiet" disabled={!settings || launcher.state?.busy} onClick={openPrototype}><SparkleRegular /> Preparar protótipo com briefing</button>
    {feedback && <p role="status" className="settings-help">{feedback}</p>}
    {save.isError && <p role="alert" className="settings-help">{save.error.message}</p>}
    {copyFallback && <textarea value={shareText} readOnly rows={6} aria-label="Briefing preparado" onFocus={event => event.target.select()} />}
    <PromptFeedback state={launcher.state} />
  </>
}
