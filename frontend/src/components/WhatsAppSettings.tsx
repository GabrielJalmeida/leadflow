import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { WhatsAppPreferences } from '../lib/types'

export function WhatsAppSettings() {
  const settings = useQuery({ queryKey: ['whatsapp-settings'], queryFn: api.whatsAppSettings })
  if (settings.isError) return <p role="alert">{settings.error.message}</p>
  if (!settings.data) return <p role="status">Carregando configurações do WhatsApp…</p>
  return <WhatsAppEditor settings={settings.data} />
}

function WhatsAppEditor({ settings }: { settings: WhatsAppPreferences }) {
  const cache = useQueryClient()
  const [enabled, setEnabled] = useState(settings.enabled)
  useEffect(() => setEnabled(settings.enabled), [settings.enabled, settings.configured])
  const [offer, setOffer] = useState(settings.offer)
  const [template, setTemplate] = useState(settings.template_name)
  const [language, setLanguage] = useState(settings.template_language)
  const [imageVersion, setImageVersion] = useState(0)
  const save = useMutation({
    mutationFn: () => api.saveWhatsAppSettings({ enabled, offer, template_name: template, template_language: language }),
    onSuccess: next => cache.setQueryData(['whatsapp-settings'], next),
  })
  const image = useMutation({
    mutationFn: (file: File | null) => file ? api.saveWhatsAppFlyer(file) : api.deleteWhatsAppFlyer(),
    onSuccess: async () => {
      setImageVersion(version => version + 1)
      await cache.invalidateQueries({ queryKey: ['whatsapp-settings'] })
    },
  })

  return <section className="whatsapp-settings" aria-label="Panfleto e atendimento no WhatsApp">
    <h3>Oferta e respostas automáticas</h3>
    <p className="settings-help">{settings.configured ? 'Credenciais configuradas neste LeadFlow' : 'WhatsApp Business ainda sem credenciais'}</p>
    <label className="field"><span>Panfleto da saudação (PNG ou JPEG, até 5 MB)</span>
      <input type="file" accept="image/png,image/jpeg" disabled={image.isPending} onChange={event => {
        const file = event.currentTarget.files?.[0]
        if (file) image.mutate(file)
        event.currentTarget.value = ''
      }} />
    </label>
    {settings.has_flyer && <div className="whatsapp-flyer-preview">
      <img src={`${api.whatsAppFlyerUrl()}?v=${imageVersion}`} alt="Panfleto cadastrado" />
      <button className="button button--quiet" type="button" disabled={image.isPending} onClick={() => image.mutate(null)}>Remover panfleto</button>
    </div>}
    <fieldset className="operation-form" disabled={save.isPending}>
      <label className="operation-check"><input type="checkbox" checked={enabled} disabled={!settings.configured}
        onChange={event => setEnabled(event.target.checked)} /> Responder automaticamente às respostas dos leads vinculados</label>
      <div className="whatsapp-policy" role="note">
        <strong>Limites do atendimento automático</strong>
        <p>O agente usa a oferta cadastrada. Ative o Gemini em WhatsApp → Agente e oferta para interpretar o histórico e escolher a próxima pergunta.</p>
        <ul>
          <li>Pode informar a oferta cadastrada, reconhecer interesse e encaminhar uma objeção para análise.</li>
          <li>Preço diferente, escopo, prazo, hospedagem, pagamento, contrato e dúvidas fora das regras ficam para você responder.</li>
          <li>Quando o cliente pede uma pessoa ou demonstra recusa, o atendimento automático para. A mensagem “ATENDENTE” também aciona o handoff.</li>
        </ul>
      </div>
      <label className="field"><span>Oferta que o agente pode informar</span>
        <textarea rows={3} maxLength={1500} value={offer} onChange={event => setOffer(event.target.value)}
          placeholder="Informe o preço, o que está incluído e as condições que você confirmou." />
      </label>
      <label className="field"><span>Nome do modelo aprovado pela Meta para enviar texto e panfleto</span>
        <input maxLength={128} value={template} onChange={event => setTemplate(event.target.value)} placeholder="oferta_sites" />
      </label>
      <label className="field"><span>Idioma do modelo</span><input maxLength={8} value={language} onChange={event => setLanguage(event.target.value)} /></label>
      <p className="settings-help">Para o primeiro envio com imagem, a Meta usa o texto do modelo aprovado. A saudação de Configurações → Mensagem padrão abre no WhatsApp Web.</p>
      <button className="button button--quiet" type="button" onClick={() => save.mutate()}>Salvar atendimento do WhatsApp</button>
    </fieldset>
    {save.isSuccess && <p role="status">Configurações do WhatsApp salvas.</p>}
    {(save.isError || image.isError) && <p role="alert">{(save.error ?? image.error)?.message}</p>}
  </section>
}
