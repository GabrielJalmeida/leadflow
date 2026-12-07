import { useId, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardRegular, SaveRegular, SparkleRegular } from '@fluentui/react-icons'
import type { LeadCard, LeadFlowSettings, ProposalDraft, SavedProposal } from '../lib/types'
import { api } from '../lib/api'
import { renderLeadPrompt } from '../lib/promptTemplate'
import { PromptFeedback, usePromptLauncher } from './PromptLauncher'

const storagePrefix = 'leadflow:proposal:v1:'
const draftFields = ['offer_title', 'proposal_text', 'price', 'delivery_time', 'notes'] as const

function emptyDraft(): ProposalDraft {
  return { offer_title: '', proposal_text: '', price: '', delivery_time: '', notes: '' }
}

function loadDraft(leadKey: string): { draft: ProposalDraft; error: string; legacy: boolean } {
  const draft = emptyDraft()
  if (!leadKey) return { draft, error: '', legacy: false }
  try {
    const raw = window.localStorage.getItem(storagePrefix + leadKey)
    if (raw === null) return { draft, error: '', legacy: false }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid draft')
    const record = parsed as Record<string, unknown>
    for (const field of draftFields) {
      if (typeof record[field] !== 'string') throw new Error('invalid field')
      draft[field] = record[field] as string
    }
    return { draft, error: '', legacy: true }
  } catch {
    return { draft: emptyDraft(), legacy: false, error: 'Não foi possível carregar o rascunho local. Verifique o armazenamento do navegador antes de salvar.' }
  }
}

function context(lead: LeadCard) {
  const socials = (lead.contact?.socials ?? []).join('\n') || 'Nenhuma'
  return `EMPRESA\nNome: ${lead.name}\nCidade: ${lead.location?.city || ''}/${lead.location?.state || ''}\nWebsite: ${lead.website?.url || 'não identificado'}\nRedes sociais:\n${socials}\nOportunidade: ${lead.opportunity?.type || 'não classificada'}\nScore: ${lead.opportunity?.score ?? '—'}\nMotivos:\n${(lead.opportunity?.reasons || []).map(x => `- ${x}`).join('\n') || '- Nenhum'}`
}

function interpolate(template: string, lead: LeadCard) {
  return renderLeadPrompt(template, lead, context(lead))
}
export function ProposalPanel({ lead, settings }: { lead: LeadCard; settings?: LeadFlowSettings }) {
  const key = lead.lead_key || ''
  const proposal = useQuery({
    queryKey: ['proposal', key], queryFn: () => api.getProposal(key),
    enabled: Boolean(key), staleTime: 0,
  })
  if (key && (proposal.isPending || proposal.isError)) {
    return (
      <section className="inspector-section proposal-panel" aria-label="Proposta">
        {proposal.isError
          ? <div role="alert">Não foi possível carregar a proposta. <button type="button" className="button button--quiet" onClick={() => void proposal.refetch()}>Tentar novamente</button></div>
          : <p role="status">Carregando proposta…</p>}
      </section>
    )
  }
  return <ProposalEditor key={key || lead.name} lead={lead} settings={settings} persisted={proposal.data?.proposal ?? null} />
}

function ProposalEditor({ lead, settings, persisted }: { lead: LeadCard; settings?: LeadFlowSettings; persisted: SavedProposal | null }) {
  const aiHintId = useId()
  const queryClient = useQueryClient()
  const { launch, state: promptState } = usePromptLauncher()
  const [initial] = useState(() => loadDraft(lead.lead_key || ''))
  const [draft, setDraft] = useState<ProposalDraft>(() => persisted
    ? Object.fromEntries(draftFields.map(field => [field, persisted[field]])) as ProposalDraft
    : initial.draft)
  const [revision, setRevision] = useState(persisted?.revision ?? 0)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(persisted ? '' : initial.error)
  const [error, setError] = useState(!persisted && Boolean(initial.error))
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(false)

  const proposalForCopy = useMemo(() => [
    draft.offer_title,
    draft.proposal_text,
    draft.price && `Investimento: ${draft.price}`,
    draft.delivery_time && `Prazo: ${draft.delivery_time}`,
  ].filter(Boolean).join('\n\n'), [draft])

  function edit(field: typeof draftFields[number], value: string) {
    setDraft(current => ({ ...current, [field]: value }))
    setSaved(false)
    setCopied(false)
  }

  async function save() {
    const key = lead.lead_key
    if (!key || saving) return
    setSaving(true)
    try {
      const response = await api.saveProposal(key, draft, revision)
      queryClient.setQueryData(['proposal', key], response)
      void queryClient.invalidateQueries({ queryKey: ['operation', key] })
      setRevision(response.proposal.revision)
      setSaved(true)
      setError(false)
      setNotice('Rascunho salvo no LeadFlow.')
    } catch (error) {
      setSaved(false)
      setError(true)
      setNotice(error instanceof Error ? error.message : 'Não foi possível salvar a proposta.')
    } finally {
      setSaving(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(proposalForCopy)
      setCopied(true)
      setError(false)
      setNotice('Proposta copiada.')
    } catch {
      setError(true)
      setNotice('Não foi possível copiar automaticamente. Selecione e copie o texto manualmente.')
    }
  }

  function openAi() {
    if (!settings) return
    const prompt = `${interpolate(settings.site_text_prompt_template, lead)}

DIRETRIZES PARA A PROPOSTA
${draft.proposal_text || 'Crie uma proposta comercial objetiva e use apenas fatos verificáveis.'}`
    launch(prompt, settings.text_ai)
  }

  return (
    <section className="inspector-section proposal-panel">
      <div className="section-title"><span>Proposta</span></div>
      {initial.legacy && revision === 0 && <p className="settings-help">Rascunho deste navegador recuperado. Clique em Salvar para guardá-lo no banco.</p>}
      <fieldset className="proposal-fields" disabled={saving}>
      <input className="proposal-field" value={draft.offer_title} onChange={e => edit('offer_title', e.target.value)} placeholder="Título da oferta" aria-label="Título da oferta" />
      <textarea value={draft.proposal_text} onChange={e => edit('proposal_text', e.target.value)} rows={8} placeholder="Texto da proposta / escopo..." aria-label="Texto da proposta" />
      <div className="proposal-grid">
        <input value={draft.price} onChange={e => edit('price', e.target.value)} placeholder="Investimento" aria-label="Investimento" />
        <input value={draft.delivery_time} onChange={e => edit('delivery_time', e.target.value)} placeholder="Prazo de entrega" aria-label="Prazo de entrega" />
      </div>
      <textarea value={draft.notes} onChange={e => edit('notes', e.target.value)} rows={4} placeholder="Observações internas" aria-label="Observações internas" />
      </fieldset>
      <div className="composer-actions">
        <button className="button button--quiet" type="button" onClick={() => void save()} disabled={!lead.lead_key || saving}><SaveRegular /> {saving ? 'Salvando…' : saved ? 'Salvo' : 'Salvar'}</button>
        <button className="button button--quiet" type="button" onClick={() => void copy()} disabled={!proposalForCopy}><ClipboardRegular /> {copied ? 'Copiado' : 'Copiar'}</button>
      </div>
      {!lead.lead_key && <p className="settings-help">Este lead ainda não possui uma chave persistente. Você pode copiar a proposta, mas não salvá-la.</p>}
      {notice && <p className="settings-help" role={error ? 'alert' : 'status'}>{notice}</p>}
      <p className="settings-help" id={aiHintId}>Revise os dados da empresa e o conteúdo do prompt antes de colá-lo na ferramenta externa.</p>
      <button className="button button--primary button--full" type="button" aria-describedby={aiHintId} disabled={!settings || promptState?.busy} onClick={openAi}><SparkleRegular /> Preparar com IA</button>
      <PromptFeedback state={promptState} />
    </section>
  )
}
