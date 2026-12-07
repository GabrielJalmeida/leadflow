import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRightRegular,
  CheckmarkCircleRegular,
  ClipboardRegular,
  DismissRegular,
  GlobeRegular,
  MailRegular,
  PhoneRegular,
  SendRegular,
  SparkleRegular,
  ColorRegular,
  ShieldCheckmarkRegular,
} from '@fluentui/react-icons'
import { api } from '../lib/api'
import { renderLeadPrompt } from '../lib/promptTemplate'
import { ProposalPanel } from './ProposalPanel'
import { AutomationPanel } from './AutomationPanel'
import { ConversationPanel } from './ConversationPanel'
import { ProductionPanel } from './ProductionPanel'
import { OperationsPanel } from './OperationsPanel'
import { LeadNextAction } from './LeadNextAction'
import type { GuidedTarget } from './LeadNextAction'
import { LeadReviewPanel } from './LeadReviewPanel'
import { LeadBriefPanel } from './LeadBriefPanel'
import { stageLabel } from '../lib/commercial'
import type { InspectorSection } from './CommercialWorklists'
import { PromptFeedback, usePromptLauncher } from './PromptLauncher'
import { LeadSources, sourceUrl } from './LeadSources'
import type { ContactPreparation, LeadCard, LeadFlowSettings, LifecycleStatus, LeadInteraction } from '../lib/types'
import {
  identityLabel,
  opportunityLabel,
  readinessLabel,
  serviceFitLabel,
} from '../lib/ptBR'

const websiteState: Record<string, string> = {
  unknown: 'Site ainda não confirmado',
  not_found: 'Site não localizado após investigação',
  present: 'Site identificado',
  unreachable: 'Site identificado · Checagem inconclusiva',
}

function percent(value?: number) {
  if (value == null) return '—'
  return `${Math.round(value <= 1 ? value * 100 : value)}%`
}

function score(value?: number | null) {
  return value == null ? '—' : `${Math.round(value)}`
}

function leadContext(lead: LeadCard) {
  const socials = (lead.contact?.socials ?? []).map((url) => `- ${url}`).join('\n') || '- Nenhuma rede social identificada'
  return `EMPRESA\nNome: ${lead.name}\nSegmento: ${lead.segment ?? 'não identificado'}\nCidade: ${lead.location?.city ?? 'não identificada'}\nEstado: ${lead.location?.state ?? 'não identificado'}\nWebsite: ${lead.website?.url ?? 'não identificado'}\nInstagram/redes sociais:\n${socials}\nTelefone: ${lead.contact?.phone ?? 'não identificado'}\nE-mail: ${lead.contact?.email ?? 'não identificado'}\nTipo de oportunidade: ${lead.opportunity?.type ?? 'não classificado'}\nScore: ${lead.opportunity?.score ?? '—'}\nSinais:\n${(lead.opportunity?.reasons ?? []).map((x) => `- ${x}`).join('\n') || '- Nenhum'}\nCuidados:\n${(lead.opportunity?.cautions ?? []).map((x) => `- ${x}`).join('\n') || '- Nenhum'}`
}

function interpolate(template: string, lead: LeadCard) {
  return renderLeadPrompt(template, lead, leadContext(lead))
}
type Props = {
  lead: LeadCard | null
  onClose: () => void
  onLeadUpdated: (lead: LeadCard) => void
  onStartWhatsApp: (lead: LeadCard) => void
  section?: InspectorSection
  moving?: boolean
  onRestore?: (lead: LeadCard) => void
  onLifecycle?: (lead: LeadCard, status: LifecycleStatus) => void
  onEnqueue?: (lead: LeadCard, message?: string) => void
  settings?: LeadFlowSettings
}

export function LeadInspector({ lead, onClose, onLeadUpdated, onStartWhatsApp, onLifecycle, onEnqueue, onRestore, moving, section, settings }: Props) {
  const { launch, state: promptState } = usePromptLauncher()
  const [contact, setContact] = useState<ContactPreparation | null>(null)
  const [message, setMessage] = useState('')
  const [loadingContact, setLoadingContact] = useState(false)
  const [contactError, setContactError] = useState('')
  const [editingFollowUp, setEditingFollowUp] = useState(false)
  const [interactionError, setInteractionError] = useState('')
  const [copied, setCopied] = useState(false)
  const [followUpNote, setFollowUpNote] = useState('')
  const [followUpAt, setFollowUpAt] = useState('')
  const [savingFollowUp, setSavingFollowUp] = useState(false)
  const [followUpError, setFollowUpError] = useState('')
  const [interactions, setInteractions] = useState<LeadInteraction[]>([])
  const [visit, setVisit] = useState<{ target: GuidedTarget; number: number }>()
  const [historyVersion, setHistoryVersion] = useState(0)
  const [interactionNote, setInteractionNote] = useState('')
  const [savingInteraction, setSavingInteraction] = useState(false)
  const lifecycle = lead?.lifecycle?.status ?? 'new'
  const archived = lifecycle === 'ignored' || lifecycle === 'hidden'
  const canQueue = lifecycle !== 'contacted' && !archived
  useEffect(() => {
    if (!section) return
    const target = document.getElementById(section === 'production-real' ? 'lead-production' : `lead-${section}`)
    target?.scrollIntoView({ block: 'start' })
    target?.focus({ preventScroll: true })
  }, [section, lead?.lead_key])

  useEffect(() => {
    if (!visit) return
    const frame = requestAnimationFrame(() => {
      const id = visit.target === 'production-real' ? 'production' : visit.target
      const target = document.getElementById(`lead-${id}`) ?? document.getElementById('lead-operations')
      target?.scrollIntoView({ block: 'start' })
      target?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [visit])

  function navigate(target: GuidedTarget) {
    setVisit(previous => ({ target, number: (previous?.number ?? 0) + 1 }))
  }

  const leadKey = lead?.lead_key
  useEffect(() => {
    if (!leadKey) return
    let stale = false
    void api.interactions(leadKey).then(({ items }) => {
      if (!stale) setInteractions(current => [...current, ...items.filter(item => !current.some(saved => saved.id === item.id))])
    }).catch(() => { if (!stale) setInteractionError('Não foi possível carregar o histórico comercial.') })
    return () => { stale = true }
  }, [leadKey, historyVersion])

  const socials = useMemo(() => lead?.contact?.socials ?? [], [lead])
  if (!lead) return null
  const activeLead = lead
  const websiteUrl = sourceUrl(lead.website?.url)
  const websiteLabel = websiteState[lead.website?.status ?? 'unknown'] || websiteState.unknown

  async function prepare() {
    setLoadingContact(true)
    setContactError('')
    try {
      const prepared = await api.prepareContact(activeLead)
      setContact(prepared)
      setMessage(prepared.message)
    } catch (error) {
      setContactError(error instanceof Error ? error.message : 'Não foi possível preparar o contato.')
    } finally {
      setLoadingContact(false)
    }
  }

  async function updateFollowUp(clear: boolean) {
    const key = activeLead.lead_key
    if (!key || savingFollowUp || (!clear && !followUpAt)) return
    setSavingFollowUp(true)
    setFollowUpError('')
    try {
      const { lead } = clear
        ? await api.clearFollowUp(key)
        : await api.scheduleFollowUp(key, new Date(followUpAt).toISOString(), followUpNote)
      setFollowUpAt('')
      setFollowUpNote('')
      setEditingFollowUp(false)
      onLeadUpdated(lead)
    } catch (error) {
      setFollowUpError(error instanceof Error ? error.message : 'Não foi possível atualizar o follow-up.')
    } finally {
      setSavingFollowUp(false)
    }
  }

  async function addInteraction(outcome: string, status?: LifecycleStatus) {
    if (!activeLead.lead_key || savingInteraction) return
    setSavingInteraction(true)
    setInteractionError('')
    try {
      const response = await api.addInteraction(activeLead.lead_key, { kind: 'sales_activity', channel: 'manual', outcome, note: interactionNote, status }) as { id: number; lead_key: string; occurred_at: string; kind: string; channel: string; outcome: string; note: string; lead: LeadCard | null }
      setInteractions((current) => [{ id: response.id, lead_key: response.lead_key, occurred_at: response.occurred_at, kind: response.kind, channel: response.channel, outcome: response.outcome, note: response.note }, ...current])
      setInteractionNote('')
      if (response.lead) onLeadUpdated(response.lead)
    } catch (error) {
      setInteractionError(error instanceof Error ? error.message : 'Não foi possível registrar a interação.')
    } finally { setSavingInteraction(false) }
  }

  async function copyMessage() {
    await navigator.clipboard.writeText(message)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  async function openPrimary() {
    if (!contact || contact.channel === 'none') return
    if (contact.channel === 'instagram' && contact.instagram_url) {
      void navigator.clipboard.writeText(message)
      window.open(contact.instagram_url, '_blank', 'noopener,noreferrer')
      return
    }
    if (contact.whatsapp_number) {
      const url = `https://wa.me/${contact.whatsapp_number}?text=${encodeURIComponent(message)}`
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <aside className="inspector" aria-label={`Detalhes de ${lead.name}`}>
      <div className="inspector__top">
        <div>
          <p className="eyebrow">Oportunidade selecionada</p>
          <h2>{lead.name}</h2>
          <div className="lead-meta-line">
            <span>{opportunityLabel(lead.opportunity?.type)}</span>
            <span>·</span>
            <span>{readinessLabel(lead.opportunity?.actionable)}</span>
          </div>
        </div>
        <button className="icon-button" type="button" aria-label="Fechar detalhes" onClick={onClose}>
          <DismissRegular />
        </button>
      </div>

      {lead.lead_key && <LeadNextAction lead={lead} onNavigate={navigate} />}
      <details className="inspector-tools">
        <summary>Ferramentas do lead</summary>
        <nav className="inspector-jumps" aria-label="Seções do lead">
        <a href="#lead-review">Revisão</a><a href="#lead-autopilot">Autopilot</a>{lead.lead_key && <><a href="#lead-operations" onClick={event => { event.preventDefault(); navigate('operations') }}>Conversa com cliente</a><a href="#lead-simulated-conversation">Simulação</a><a href="#lead-production">Produção</a></>}<a href="#lead-follow-up">Follow-up</a>
        <a href="#lead-brief">Briefing e prévia</a><a href="#lead-proposal">Proposta</a>
        </nav>
      </details>
      <div className="fit-hero">
        <div className="fit-orb" style={{ '--fit': `${Math.min(100, Math.max(0, lead.opportunity?.score ?? 0)) * 3.6}deg` } as React.CSSProperties}>
          <div><strong>{lead.opportunity?.score ?? 0}</strong><span>pot.</span></div>
        </div>
        <div>
          <span className="section-kicker">Potencial da oportunidade</span>
          <strong className="fit-summary">{serviceFitLabel(lead.opportunity?.service_fit)}</strong>
          <p>{lead.opportunity?.reasons?.[0] || 'Revise os sinais antes de abordar.'}</p>
          {!lead.opportunity?.actionable && <a className="lead-sources-jump" href="#lead-sources">Conferir fontes</a>}
        </div>
      </div>

      <section className="inspector-section">
        <div className="section-title"><span>Contato</span><span className="section-index">01</span></div>
        <div className="lead-actions">
          <span className="lifecycle-badge">{stageLabel(lifecycle)}</span>
          {archived && lead.archive && onRestore && <button className="button button--quiet" type="button" disabled={moving} title={`Etapa anterior: ${stageLabel(lead.archive.previous_status)}`} onClick={() => onRestore(lead)}>Restaurar etapa anterior</button>}
          {lead.lifecycle?.last_contacted_at && <small>Último contato registrado em {new Date(lead.lifecycle.last_contacted_at).toLocaleDateString('pt-BR')}</small>}
          {onLifecycle && lead.lead_key && lifecycle !== 'contacted' && !archived && <button className="button button--quiet" type="button" disabled={moving} onClick={() => onLifecycle(lead, 'contacted')}>Marcar contactado</button>}
          {onLifecycle && lead.lead_key && lifecycle !== 'accepted' && <button className="button button--quiet" type="button" disabled={moving} onClick={() => onLifecycle(lead, 'accepted')}>Aceitar</button>}
          {onLifecycle && lead.lead_key && lifecycle !== 'ignored' && <button className="button button--quiet" type="button" disabled={moving} onClick={() => onLifecycle(lead, 'ignored')}>Ignorar</button>}
          {onLifecycle && lead.lead_key && lifecycle !== 'hidden' && <button className="button button--quiet" type="button" disabled={moving} onClick={() => onLifecycle(lead, 'hidden')}>Esconder</button>}
          {onLifecycle && lead.lead_key && !lead.archive && lifecycle !== 'new' && lifecycle !== 'queued' && <button className="button button--quiet button--restore" type="button" disabled={moving} onClick={() => onLifecycle(lead, 'new')}>Restaurar para novos</button>}
          {onLifecycle && lead.lead_key && <select disabled={moving} className="lifecycle-select" value={lifecycle} onChange={(event) => onLifecycle(lead, event.target.value as LifecycleStatus)} aria-label="Etapa comercial"><option value="new">Novo</option><option value="queued">Na fila</option><option value="accepted">Aceito</option><option value="contacted">Contactado</option><option value="awaiting_response">Aguardando resposta</option><option value="responded">Respondeu</option><option value="proposal_sent">Proposta enviada</option><option value="negotiating">Negociando</option><option value="won">Ganho</option><option value="lost">Perdido</option><option value="ignored">Ignorado</option><option value="hidden">Escondido</option></select>}
        </div>
        <div className="contact-lines">
          <div><PhoneRegular /><span>{lead.contact?.phone || 'Sem celular'}</span></div>
          <div><MailRegular /><span>{lead.contact?.email || 'Sem e-mail'}</span></div>
          <div><GlobeRegular /><span>{websiteLabel}{websiteUrl && <> · <a href={websiteUrl} target="_blank" rel="noopener noreferrer">Abrir site <ArrowUpRightRegular aria-hidden="true" /></a></>}</span></div>
        </div>
        <div className="ai-tools">
          <button className="button button--quiet" type="button" disabled={promptState?.busy || !settings} onClick={() => launch(interpolate(settings?.site_text_prompt_template || 'Crie um conceito de site para {{name}}.\n\n{{lead_context}}', activeLead), settings?.text_ai || 'chatgpt')}><SparkleRegular /> Conceito / copy</button>
          <button className="button button--quiet" type="button" disabled={promptState?.busy || !settings} onClick={() => launch(interpolate(settings?.visual_prompt_template || 'GERE IMAGENS CONCEPT PARA {{name}}.\n\n{{lead_context}}', activeLead), settings?.image_ai || 'chatgpt')}><ColorRegular /> Gerar imagens</button>
          <button className="button button--quiet" type="button" disabled={promptState?.busy || !settings} onClick={() => launch(interpolate(settings?.prototype_prompt_template || 'CONSTRUA UM PROTÓTIPO FUNCIONAL DE WEBSITE PARA {{name}}.\n\n{{lead_context}}', activeLead), settings?.prototype_ai || 'v0')}>Protótipo de site</button>
        </div>
        {!settings && <p className="settings-help">Os prompts ficam disponíveis após carregar as configurações.</p>}
        <PromptFeedback state={promptState} />
        {contactError && <p className="settings-help" role="alert">{contactError}</p>}
        {!archived && (!contact ? (
          <button className="button button--primary button--full" type="button" onClick={prepare} disabled={loadingContact}>
            <SendRegular /> {loadingContact ? 'Preparando…' : 'Preparar contato'}
          </button>
        ) : (
          <div className="contact-composer">
            <div className="contact-route">
              <span>Canal recomendado</span>
              <strong>{contact.label}</strong>
            </div>
            <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={7} aria-label="Mensagem de contato" />
            <div className="composer-actions">
              <button className="button button--primary" type="button" disabled={contact.channel === 'none'} onClick={openPrimary}>
                <ArrowUpRightRegular /> {contact.channel === 'instagram' ? 'Abrir Instagram' : 'Abrir WhatsApp'}
              </button>
              <button className="button button--quiet" type="button" onClick={copyMessage}>
                {copied ? <CheckmarkCircleRegular /> : <ClipboardRegular />}{copied ? 'Copiado' : 'Copiar'}
              </button>
              {onEnqueue && canQueue && lead.lead_key && (
                <button className="button button--quiet" type="button" onClick={() => onEnqueue(lead, message)}>Adicionar à fila</button>
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="inspector-section">
        <div className="section-title"><span>Sinais</span><span className="section-index">02</span></div>
        <div className="signal-grid">
          <div className="signal"><span>Identidade</span><strong>{percent(lead.identity?.confidence)}</strong><small>{identityLabel(lead.identity?.status)}</small></div>
          <div className="signal"><span>Técnico</span><strong>{score(lead.website?.technical_score)}</strong><small>Saúde do site</small></div>
          <div className="signal"><span>UX no navegador</span><strong>{score(lead.website?.browser_ux_score)}</strong><small>Experiência objetiva</small></div>
          <div className="signal"><span>Visual</span><strong>{score(lead.website?.visual_score)}</strong><small>Qualidade visual</small></div>
        </div>
      </section>

      <section className="inspector-section">
        <div className="section-title"><span>Evidências e cuidados</span><span className="section-index">03</span></div>
        <ul className="reason-list">
          {(lead.opportunity?.reasons ?? []).slice(0, 5).map((reason) => <li key={reason}><CheckmarkCircleRegular />{reason}</li>)}
          {(lead.opportunity?.cautions ?? []).slice(0, 4).map((reason) => <li className="caution" key={reason}><ShieldCheckmarkRegular />{reason}</li>)}
          {!lead.opportunity?.reasons?.length && !lead.opportunity?.cautions?.length ? <li className="muted">Sem sinais adicionais no contrato atual.</li> : null}
        </ul>
      </section>


      <LeadReviewPanel lead={lead} onSave={onLeadUpdated} onContinue={() => navigate('operations')} />
      {lead.lead_key && <>
        <AutomationPanel key={lead.lead_key} lead={lead} />
        <ConversationPanel key={`conversation-${lead.lead_key}`} leadKey={lead.lead_key} />
        <OperationsPanel key={`operations-${lead.lead_key}`} leadKey={lead.lead_key}
          onStartWhatsApp={() => onStartWhatsApp(lead)}
          reviewed={lead.review?.status === 'reviewed'} autoOpen={section === 'operations'}
          openRequest={visit && ['operations', 'accept', 'payment', 'delivery'].includes(visit.target) ? visit.number : undefined}
          onLeadChanged={next => { onLeadUpdated(next); setHistoryVersion(version => version + 1) }}
          onOpenProduction={() => navigate('production-real')} />
        <ProductionPanel leadKey={lead.lead_key} initialMode={section === 'production-real' ? 'real' : 'simulation'}
          autoOpen={section === 'production' || section === 'production-real'}
          realRequest={visit?.target === 'production-real' ? visit.number : undefined} />
      </>}
      <LeadSources sources={lead.evidence ?? []} />

      <section className="inspector-section">
        <div className="section-title"><span>Histórico comercial</span><span className="section-index">05</span></div>
        <div className="interaction-form">
          <textarea value={interactionNote} onChange={(e) => setInteractionNote(e.target.value)} rows={3} placeholder="Ex.: pediu exemplos de sites e quer receber uma proposta." maxLength={4000} />
          <div className="interaction-actions">
            <button className="button button--quiet" type="button" disabled={savingInteraction || !interactionNote.trim() || !lead.lead_key}
              onClick={() => void addInteraction('Nota comercial')}>Salvar nota</button>
            <button className="button button--quiet" type="button" disabled={savingInteraction} onClick={() => void addInteraction('Contato enviado', 'contacted')}>Contato enviado</button>
            <button className="button button--quiet" type="button" disabled={savingInteraction} onClick={() => void addInteraction('Respondeu', 'responded')}>Respondeu</button>
            <button className="button button--quiet" type="button" disabled={savingInteraction} onClick={() => void addInteraction('Proposta enviada', 'proposal_sent')}>Proposta enviada</button>
            <button className="button button--quiet" type="button" disabled={savingInteraction} onClick={() => void addInteraction('Sem interesse', 'lost')}>Sem interesse</button>
          </div>
        </div>
        {interactionError && <p className="settings-help" role="alert">{interactionError}</p>}
        <div className="interaction-timeline">
          {interactions.length ? interactions.slice(0, 10).map((item) => (
            <div className="interaction-item" key={item.id}>
              <span className="interaction-item__dot" />
              <div><strong>{item.outcome || item.kind}</strong><small>{new Date(item.occurred_at).toLocaleString('pt-BR')}</small>{item.note && <p>{item.note}</p>}</div>
            </div>
          )) : <div className="interaction-empty">Nenhuma interação registrada ainda.</div>}
        </div>
      </section>

      <section id="lead-follow-up" className="inspector-section" tabIndex={-1} aria-label="Follow-up">
        <div className="section-title"><span>Follow-up</span><span className="section-index">05</span></div>
        {lead.lifecycle?.follow_up_at && !editingFollowUp ? (
          <div className="followup-box">
            <strong>{new Date(lead.lifecycle.follow_up_at).toLocaleString('pt-BR')}</strong>
            <span>{lead.lifecycle.follow_up_note || 'Sem observação'}</span>
            <div className="composer-actions">
              <button className="button button--quiet" type="button" disabled={savingFollowUp} onClick={() => {
                const date = new Date(lead.lifecycle!.follow_up_at!)
                setFollowUpAt(Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
                setFollowUpNote(lead.lifecycle?.follow_up_note ?? '')
                setFollowUpError('')
                setEditingFollowUp(true)
              }}>Reagendar retorno</button>
              <button className="button button--quiet" type="button" disabled={savingFollowUp} onClick={() => void updateFollowUp(true)}>Limpar follow-up</button>
            </div>
          </div>
        ) : (
          <div className="followup-form"><input type="datetime-local" aria-label="Data e hora do retorno" value={followUpAt} onChange={(e) => setFollowUpAt(e.target.value)} /><input value={followUpNote} onChange={(e) => setFollowUpNote(e.target.value)} placeholder="Ex.: cobrar retorno da proposta" maxLength={2000} /><button className="button button--quiet" type="button" disabled={!followUpAt || savingFollowUp} onClick={() => void updateFollowUp(false)}>{savingFollowUp ? 'Salvando…' : editingFollowUp ? 'Salvar nova data' : 'Agendar follow-up'}</button>
            {editingFollowUp && <button className="button button--quiet" type="button" disabled={savingFollowUp} onClick={() => { setEditingFollowUp(false); setFollowUpError('') }}>Cancelar edição</button>}
          </div>
        )}
        {followUpError && <p className="settings-help" role="alert">{followUpError}</p>}
      </section>

      <LeadBriefPanel lead={lead} settings={settings} />
      <div id="lead-proposal" tabIndex={-1}><ProposalPanel lead={lead} settings={settings} /></div>

      {socials.length > 0 && (
        <section className="inspector-section inspector-section--last">
          <div className="section-title"><span>Perfis vinculados</span><span className="section-index">04</span></div>
          <div className="source-stack">
            {socials.map(sourceUrl).filter((url): url is string => Boolean(url)).slice(0, 5).map((url) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">{new URL(url).hostname}{new URL(url).pathname}<ArrowUpRightRegular aria-hidden="true" /></a>
            ))}
          </div>
        </section>
      )}
    </aside>
  )
}
