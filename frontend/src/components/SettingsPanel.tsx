import { useEffect, useMemo, useRef, useState } from 'react'
import { exampleFields, renderTemplate, unknownTemplateTokens } from '../lib/promptTemplate'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { WhatsAppSettings } from './WhatsAppSettings'
import type { Health, LeadFlowSettings } from '../lib/types'

const AI_OPTIONS = {
  text: [['chatgpt', 'ChatGPT'], ['gemini', 'Gemini'], ['claude', 'Claude']] as const,
  image: [['chatgpt', 'ChatGPT'], ['gemini', 'Gemini'], ['midjourney', 'Midjourney']] as const,
  prototype: [['v0', 'v0'], ['lovable', 'Lovable'], ['chatgpt', 'ChatGPT'], ['gemini', 'Gemini'], ['claude', 'Claude']] as const,
}
const VARIABLES = [
  ['{{name}}', 'Nome público da empresa.', 'Use para personalizar saudações, títulos e prompts.'],
  ['{{segment}}', 'Segmento encontrado na busca.', 'Ajuda a adaptar a abordagem, copy e conceito ao nicho.'],
  ['{{city}}', 'Cidade do lead.', 'Use para localização, contexto comercial e personalização.'],
  ['{{state}}', 'Estado / UF do lead.', 'Complementa a localização quando o contexto regional importa.'],
  ['{{opportunity_type}}', 'Tipo de oportunidade detectado.', 'Ex.: novo site, rebuild, redesign ou otimização.'],
  ['{{lead_context}}', 'Resumo consolidado do lead.', 'Inclui evidências, contatos, presença digital e sinais disponíveis.'],
] as const
const DEFAULT_SETTINGS: LeadFlowSettings = {
  contact_message_template: 'Olá! Tudo bem? Vi o trabalho da {{name}} e achei muito interessante. Trabalho com desenvolvimento de sites e tive algumas ideias de como melhorar a presença digital de vocês. Posso te mostrar uma ideia sem compromisso?',
  site_text_prompt_template: 'Crie um conceito completo de website comercial para {{name}}, segmento {{segment}}, cidade {{city}}/{{state}}. Use apenas os fatos fornecidos. Defina posicionamento, sitemap, hero, proposta de valor, CTAs, seções, copy sugerida, direção visual e estratégia de conversão. Não invente fatos; marque hipóteses.\n\nDADOS DO LEAD:\n{{lead_context}}',
  visual_prompt_template: 'GERE IMAGENS CONCEPT PARA APRESENTAÇÃO COMERCIAL. Crie uma direção visual premium para {{name}}, segmento {{segment}}. Gere propostas de hero, mockup de homepage e cenas para apresentação. Use os dados abaixo apenas como contexto e não invente fatos da empresa.\n\nDADOS DO LEAD:\n{{lead_context}}',
  prototype_prompt_template: 'CONSTRUA UM PROTÓTIPO FUNCIONAL DE WEBSITE responsivo para {{name}}, segmento {{segment}}. Gere uma interface real e navegável, com homepage, hero, serviços, prova social, galeria e contato. Use placeholders quando faltar informação e não invente fatos. O resultado deve ser uma base de demonstração para proposta comercial.\n\nDADOS DO LEAD:\n{{lead_context}}',
  text_ai: 'chatgpt', image_ai: 'chatgpt', prototype_ai: 'v0',
}
type Props = { health?: Health; value?: LeadFlowSettings; saving?: boolean; onSave: (value: LeadFlowSettings) => void }
type SectionId = 'contact' | 'text' | 'image' | 'prototype' | 'reference' | 'versions' | 'integrations'
type TemplateKey = 'contact_message_template' | 'site_text_prompt_template' | 'visual_prompt_template' | 'prototype_prompt_template'
type ToolKey = 'text_ai' | 'image_ai' | 'prototype_ai'
const STORAGE_KEY = 'leadflow.settings.v1'
const SECTIONS: { id: SectionId; title: string; hint: string }[] = [
  { id: 'contact', title: 'Contato', hint: 'Mensagem padrão' },
  { id: 'text', title: 'Texto', hint: 'Conceito e copy' },
  { id: 'image', title: 'Imagens', hint: 'Prompts visuais' },
  { id: 'prototype', title: 'Protótipo', hint: 'Site demonstrável' },
  { id: 'reference', title: 'Variáveis', hint: 'Personalização' },
  { id: 'versions', title: 'Versões', hint: 'Modelos anteriores' },
  { id: 'integrations', title: 'Integrações', hint: 'Configuração local' },
]
const EDITORS: { id: Exclude<SectionId, 'reference' | 'versions' | 'integrations'>; key: TemplateKey; kicker: string; title: string; description: string; limit: number; tool?: ToolKey }[] = [
  { id: 'contact', key: 'contact_message_template', kicker: 'Contato', title: 'Mensagem padrão', description: 'Seu texto para iniciar uma conversa. Revise antes de enviar.', limit: 8000 },
  { id: 'text', key: 'site_text_prompt_template', kicker: 'IA para texto', title: 'Conceito & copy', description: 'Defina como a IA vai criar a estratégia, a estrutura e os argumentos comerciais do site.', limit: 16000, tool: 'text_ai' },
  { id: 'image', key: 'visual_prompt_template', kicker: 'IA para imagens', title: 'Direção visual', description: 'Prepare o briefing para conceitos visuais e apresentações comerciais.', limit: 16000, tool: 'image_ai' },
  { id: 'prototype', key: 'prototype_prompt_template', kicker: 'IA para protótipos', title: 'Website demonstrável', description: 'Defina as instruções usadas na criação de demonstrações para propostas.', limit: 16000, tool: 'prototype_ai' },
]
const TOOL_OPTIONS = { text_ai: AI_OPTIONS.text, image_ai: AI_OPTIONS.image, prototype_ai: AI_OPTIONS.prototype }
const MONOGRAM: Record<string, string> = { chatgpt: 'AI', gemini: '✦', claude: 'C', midjourney: 'MJ', v0: 'v0', lovable: 'L' }

function loadLocalSettings(): LeadFlowSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const cached = raw ? JSON.parse(raw) : null
    if (!cached || typeof cached !== 'object') return { ...DEFAULT_SETTINGS }
    return {
      contact_message_template: typeof cached.contact_message_template === 'string' ? cached.contact_message_template : DEFAULT_SETTINGS.contact_message_template,
      site_text_prompt_template: typeof cached.site_text_prompt_template === 'string' ? cached.site_text_prompt_template : DEFAULT_SETTINGS.site_text_prompt_template,
      visual_prompt_template: typeof cached.visual_prompt_template === 'string' ? cached.visual_prompt_template : DEFAULT_SETTINGS.visual_prompt_template,
      prototype_prompt_template: typeof cached.prototype_prompt_template === 'string' ? cached.prototype_prompt_template : DEFAULT_SETTINGS.prototype_prompt_template,
      text_ai: AI_OPTIONS.text.some(([key]) => key === cached.text_ai) ? cached.text_ai : DEFAULT_SETTINGS.text_ai,
      image_ai: AI_OPTIONS.image.some(([key]) => key === cached.image_ai) ? cached.image_ai : DEFAULT_SETTINGS.image_ai,
      prototype_ai: AI_OPTIONS.prototype.some(([key]) => key === cached.prototype_ai) ? cached.prototype_ai : DEFAULT_SETTINGS.prototype_ai,
    }
  } catch { return { ...DEFAULT_SETTINGS } }
}
function cacheConfirmed(value: LeadFlowSettings) {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value)) } catch { /* API is authoritative */ }
}
function SectionIcon({ id }: { id: SectionId }) {
  const paths = {
    contact: <><path d="M4 4h16v12H9l-5 4z"/><path d="M8 8h8m-8 4h6"/></>,
    text: <><path d="M5 5h14M12 5v14m-4 0h8"/></>,
    image: <><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 6"/></>,
    prototype: <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 8h18m-11 3-3 3 3 3m4-6 3 3-3 3"/></>,
    versions: <><path d="M3 12a9 9 0 1 0 2-5m-2-3v5h5m4-2v5l4 2"/></>,
    integrations: <><path d="m5 3 3 3m6-3-3 3M6 9l4-4 5 5-4 4m-7-3 6 6m2-2 7 7"/></>,
    reference: <><path d="M9 5H7a2 2 0 0 0-2 2v3l-2 2 2 2v3a2 2 0 0 0 2 2h2m6-14h2a2 2 0 0 1 2 2v3l2 2-2 2v3a2 2 0 0 1-2 2h-2"/></>,
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[id]}</svg>
}
function ToolPicker({ field, value, disabled, onChange }: { field: ToolKey; value: LeadFlowSettings[ToolKey]; disabled: boolean; onChange: (field: ToolKey, next: string) => void }) {
  return <label className="ai-picker lf-tool-picker"><span>Ferramenta</span><span className="lf-tool-control"><span className={`lf-tool-mark lf-tool-mark--${value}`} aria-hidden="true">{MONOGRAM[value] || 'AI'}</span><select value={value} disabled={disabled} onChange={event => onChange(field, event.target.value)}>{TOOL_OPTIONS[field].map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></span></label>
}

export function SettingsPanel({ health, value, saving, onSave }: Props) {
  const versions = useQuery({ queryKey: ['template-versions'], queryFn: api.templateVersions, enabled: Boolean(value) })
  const [versionId, setVersionId] = useState('')
  const selectedVersion = versions.data?.versions.find(item => String(item.id) === versionId)

  const [draft, setDraft] = useState<LeadFlowSettings>(() => value ?? loadLocalSettings())
  const [activeSection, setActiveSection] = useState<SectionId>('contact')
  const [copyStatus, setCopyStatus] = useState<{ token: string; ok: boolean } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => { if (value) { setDraft(value); cacheConfirmed(value) } }, [value])
  useEffect(() => () => { if (timer.current !== undefined) window.clearTimeout(timer.current) }, [])
  const dirty = useMemo(() => (Object.keys(DEFAULT_SETTINGS) as Array<keyof LeadFlowSettings>).some(key => draft[key] !== (value ?? DEFAULT_SETTINGS)[key]), [draft, value])
  const blocked = Boolean(saving || !value)
  const invalid = EDITORS.some(editor => !draft[editor.key].trim() || draft[editor.key].length > editor.limit)

  function update<K extends keyof LeadFlowSettings>(key: K, next: LeadFlowSettings[K]) { setDraft(current => ({ ...current, [key]: next })) }
  function updateTool(field: ToolKey, next: string) {
    if (field === 'text_ai' && AI_OPTIONS.text.some(([key]) => key === next)) update('text_ai', next as LeadFlowSettings['text_ai'])
    if (field === 'image_ai' && AI_OPTIONS.image.some(([key]) => key === next)) update('image_ai', next as LeadFlowSettings['image_ai'])
    if (field === 'prototype_ai' && AI_OPTIONS.prototype.some(([key]) => key === next)) update('prototype_ai', next as LeadFlowSettings['prototype_ai'])
  }
  async function copyToken(token: string) {
    if (timer.current !== undefined) window.clearTimeout(timer.current)
    try { await navigator.clipboard.writeText(token); setCopyStatus({ token, ok: true }) }
    catch { setCopyStatus({ token, ok: false }) }
    timer.current = window.setTimeout(() => setCopyStatus(null), 1800)
  }
  function navigate(id: SectionId) {
    setActiveSection(id)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }
  return <section className="settings-page">
    <header className="settings-hero"><div><span className="settings-hero__eyebrow">Preferências de trabalho</span><h1>Configure seu fluxo comercial.</h1><p>Personalize as mensagens, os prompts e as ferramentas usadas na preparação de cada oportunidade.</p></div><div className="settings-hero__status"><span className={`settings-status__dot ${value ? '' : 'lf-dot-pending'}`} /><div><strong>{value ? 'Configuração local' : 'Aguardando API'}</strong><span>{value ? 'Sincronizada com o LeadFlow' : 'Preferências ainda não confirmadas'}</span></div></div></header>
    <div className="settings-layout">
      <aside className="settings-nav-card" aria-label="Seções de configurações"><div className="settings-nav-card__title">Seções</div>{SECTIONS.map(section => <button key={section.id} type="button" className={`settings-nav-item ${activeSection === section.id ? 'is-active' : ''}`} aria-current={activeSection === section.id ? 'location' : undefined} onClick={() => navigate(section.id)}><span className="settings-nav-item__number"><SectionIcon id={section.id} /></span><span><strong>{section.title}</strong><small>{section.hint}</small></span></button>)}<div className="settings-nav-card__tip"><strong>Dica</strong><span>Use as variáveis para adaptar a mensagem aos dados reais do lead.</span></div></aside>
      <div className="settings-content">
        {EDITORS.map((editor, index) => {
          const unknown = unknownTemplateTokens(draft[editor.key])
          return <section className="settings-card" id={`settings-${editor.id}`} key={editor.id}>
          <div className="settings-card__head"><div><span className="settings-card__index" aria-hidden="true"><SectionIcon id={editor.id} /></span><div><p className="section-kicker">{editor.kicker}</p><h2>{editor.title}</h2><p>{editor.description}</p></div></div>{editor.tool ? <ToolPicker field={editor.tool} value={draft[editor.tool]} disabled={blocked} onChange={updateTool} /> : <span className="settings-chip">WhatsApp / Instagram</span>}</div>
          <label className="lf-editor-label" htmlFor={`lf-prompt-${index}`}>{editor.id === 'contact' ? 'Texto da mensagem' : 'Instruções para a IA'}</label>
          <textarea id={`lf-prompt-${index}`} className={`prompt-editor ${editor.id === 'contact' ? 'prompt-editor--compact' : ''}`} value={draft[editor.key]} onChange={event => update(editor.key, event.target.value)} rows={editor.id === 'contact' ? 6 : 10} maxLength={editor.limit} disabled={blocked} aria-invalid={!draft[editor.key].trim()} />
          {unknown.length > 0 && <p className="settings-help" role="status">Variáveis sem valor automático: {unknown.join(', ')}</p>}
          <details className="settings-prompt-preview"><summary>Prévia com exemplo</summary><pre>{renderTemplate(draft[editor.key], exampleFields)}</pre></details>
          <div className="settings-card__footer"><span>{draft[editor.key].length.toLocaleString('pt-BR')} / {editor.limit.toLocaleString('pt-BR')} caracteres</span><button className="button button--quiet" type="button" disabled={blocked} onClick={() => update(editor.key, DEFAULT_SETTINGS[editor.key])}>Restaurar padrão</button></div>
          {editor.id === 'contact' && <WhatsAppSettings />}
        </section>})}
        <section id="settings-reference" className="settings-card settings-card--reference"><div className="settings-card__head"><div><span className="settings-card__index"><SectionIcon id="reference" /></span><div><p className="section-kicker">Referência rápida</p><h2>Variáveis disponíveis</h2><p>O LeadFlow substitui os comandos pelos dados do lead. Clique para copiar.</p></div></div><span className="settings-chip settings-chip--soft">6 variáveis</span></div><div className="variable-grid">{VARIABLES.map(([token, label, description]) => <button type="button" key={token} className="variable-card" onClick={() => void copyToken(token)} aria-label={`Copiar ${token}`}><div className="variable-card__top"><code>{token}</code><span>{copyStatus?.token === token ? (copyStatus.ok ? 'Copiado' : 'Não copiado') : 'Copiar'}</span></div><strong>{label}</strong><small>{description}</small></button>)}</div><p className="lf-copy-status" role="status">{copyStatus ? (copyStatus.ok ? `${copyStatus.token} copiado.` : 'Não foi possível copiar. Selecione a variável manualmente.') : ''}</p></section>
        <section id="settings-versions" className="settings-card">
          <h2>Versões anteriores dos modelos</h2>
          {versions.isError ? <p role="alert">Não foi possível carregar as versões. <button className="button button--quiet" onClick={() => void versions.refetch()}>Tentar novamente</button></p>
            : versions.data?.versions.length ? <>
              <div className="composer-actions template-version-picker">
                <label className="field"><span>Versão substituída em</span><select value={versionId} onChange={event => setVersionId(event.target.value)}>
                  <option value="">Selecione uma versão</option>
                  {versions.data.versions.map(item => <option key={item.id} value={item.id}>{new Date(item.saved_at).toLocaleString('pt-BR')}</option>)}
                </select></label>
                <button type="button" disabled={blocked || !selectedVersion} className="button button--quiet"
                  onClick={() => { if (selectedVersion) setDraft(current => ({ ...current, ...selectedVersion.templates })) }}>Carregar no editor</button>
              </div>
              <p className="settings-help">Confira os textos carregados e salve as configurações para aplicá-los.</p>
            </> : <p className="settings-help">{versions.isPending && value ? 'Carregando versões…' : 'Uma versão anterior aparece aqui depois que você altera e salva um modelo.'}</p>}
        </section>
        <section id="settings-integrations" className="settings-card">
          <h2>Integrações da pesquisa</h2>
          {health ? <ul className="integration-list">
            {(['gemini', 'tavily', 'brave', 'outscraper'] as const).map(provider =>
              <li key={provider}><strong>{provider}</strong><span>{health.configured[provider] ? 'Chave detectada' : 'Chave ausente'}</span></li>
            )}
          </ul> : <p className="settings-help">Conecte a API local para consultar a configuração.</p>}
          <p className="settings-help">A conexão com cada provedor é verificada durante uma pesquisa que o utiliza.</p>
        </section>
      </div>
    </div>
    <div className="settings-savebar"><div><span className={`settings-savebar__dot ${dirty || !value ? 'is-dirty' : ''}`} /><div role="status"><strong>{saving ? 'Salvando…' : !value ? 'Aguardando configuração' : invalid ? 'Revise os campos' : dirty ? 'Alterações pendentes' : 'Tudo salvo'}</strong><span>{!value ? 'Conecte a API antes de editar.' : invalid ? 'Os prompts não podem ficar vazios.' : dirty ? 'Salve para aplicar as mudanças.' : 'Preferências confirmadas pelo LeadFlow.'}</span></div></div><div className="settings-savebar__actions"><button className="button button--quiet" type="button" disabled={blocked} onClick={() => setDraft({ ...DEFAULT_SETTINGS })}>Restaurar tudo</button><button className="button button--primary" type="button" disabled={blocked || !dirty || invalid} onClick={() => onSave(draft)}>{saving ? 'Salvando…' : 'Salvar configurações'}</button></div></div>
  </section>
}
