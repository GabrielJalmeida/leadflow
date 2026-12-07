import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { LeadCard } from '../lib/types'
import { LeadContactChannels } from './LeadContactChannels'

export function WhatsAppStartDialog({ lead, onClose, onUpdate, onStarted }: {
  lead: LeadCard; onClose: () => void; onUpdate: (lead: LeadCard) => void; onStarted: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const [authorized, setAuthorized] = useState(false)
  const [copiedFlyer, setCopiedFlyer] = useState(false)
  const whatsapp = useQuery({ queryKey: ['whatsapp-settings'], queryFn: api.whatsAppSettings, enabled: step === 2 })
  const hasWhatsApp = Boolean(lead.contact_channels?.whatsapp_number)
  const search = new URLSearchParams({
    q: [lead.name, lead.location.city, lead.location.state, 'site oficial'].filter(Boolean).join(' '),
  })
  useEffect(() => { dialog.current?.showModal() }, [])

  async function review(qualified: boolean) {
    if (!lead.lead_key || busy) return
    setBusy(true)
    setError('')
    try {
      if (qualified) {
        const { lead: updated } = await api.saveReview(lead.lead_key, 'reviewed', 'Site não localizado na revisão manual.')
        onUpdate(updated)
        if (updated.contact_channels?.whatsapp_number) setStep(2)
        else onClose()
      } else {
        const { lead: updated } = await api.updateLifecycle(lead.lead_key, 'ignored', 'Site existente, conferido na revisão manual.')
        onUpdate(updated)
        onClose()
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a revisão.')
    } finally { setBusy(false) }
  }

  async function start() {
    if (!lead.lead_key || busy || !hasWhatsApp) return
    const tab = window.open('about:blank', '_blank')
    if (!tab) {
      setError('O navegador bloqueou a nova aba. Permita pop-ups do LeadFlow para abrir o WhatsApp.')
      return
    }
    tab.opener = null
    setBusy(true)
    setError('')
    try {
      const { url } = await api.startWhatsApp(lead.lead_key)
      if (!url) throw new Error('Não foi possível abrir o WhatsApp para este lead.')
      tab.location.replace(url)
      void cache.invalidateQueries({ queryKey: ['operations-pending'] })
      void cache.invalidateQueries({ queryKey: ['operation', lead.lead_key] })
      onStarted()
    } catch (cause) {
      tab.close()
      setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o WhatsApp.')
    } finally { setBusy(false) }
  }

  async function queueFlyer() {
    if (!lead.lead_key || !authorized || busy) return
    setBusy(true)
    setError('')
    try {
      await api.sendWhatsAppFlyer(lead.lead_key)
      void cache.invalidateQueries({ queryKey: ['operations-pending'] })
      void cache.invalidateQueries({ queryKey: ['operation', lead.lead_key] })
      onStarted()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enfileirar o panfleto.')
    } finally { setBusy(false) }
  }

  async function copyFlyer() {
    setError('')
    setCopiedFlyer(false)
    try {
      const png = async () => {
        const response = await fetch(api.whatsAppFlyerUrl())
        if (!response.ok) throw new Error('Imagem indisponível.')
        const blob = await response.blob()
        if (blob.type === 'image/png') return blob
        const image = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        canvas.getContext('2d')!.drawImage(image, 0, 0)
        image.close()
        return new Promise<Blob>((resolve, reject) => canvas.toBlob(
          value => value ? resolve(value) : reject(new Error('Imagem indisponível.')), 'image/png',
        ))
      }
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Área de transferência indisponível.')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })])
      setCopiedFlyer(true)
    } catch {
      setError('Não foi possível copiar a imagem. Use Baixar panfleto para anexá-la.')
    }
  }

  return <dialog ref={dialog} className="whatsapp-start-dialog" aria-labelledby="whatsapp-start-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <header>
      <h2 id="whatsapp-start-title">{step === 1 ? 'Confira se a empresa tem site' : 'Iniciar no WhatsApp'}</h2>
      <button type="button" className="button button--quiet" disabled={busy} onClick={onClose}>Fechar</button>
    </header>
    <p>{lead.name}</p>
    <LeadContactChannels lead={lead} />
    {step === 1 ? <>
      {!hasWhatsApp && <p>Você pode concluir a revisão. O WhatsApp fica disponível quando houver um número para abrir o chat.</p>}
      <a className="button button--quiet" href={`https://www.google.com/search?${search}`} target="_blank" rel="noreferrer">Buscar a empresa no Google</a>
      <div className="operation-actions">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void review(true)}>{hasWhatsApp ? 'Não encontrei site · Avançar' : 'Não encontrei site · Salvar revisão'}</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => void review(false)}>Tem site · Ignorar</button>
      </div>
    </> : <>
      <p>O WhatsApp Web abre com a mensagem de Configurações preenchida. Pressione Enter no WhatsApp para enviar.</p>
      <div className="operation-actions">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void start()}>Iniciar no WhatsApp</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => setStep(1)}>Voltar</button>
      </div>
      {whatsapp.data?.has_flyer && <div className="whatsapp-flyer-actions">
        {whatsapp.data.configured && whatsapp.data.template_name && <>
          <p>Envie o panfleto com o texto do modelo aprovado pela Meta, direto pelo LeadFlow.</p>
          <label className="operation-check"><input type="checkbox" checked={authorized} disabled={busy}
            onChange={event => setAuthorized(event.target.checked)} /> A empresa autorizou mensagens promocionais</label>
          <button type="button" className="button button--primary" disabled={busy || !authorized} onClick={() => void queueFlyer()}>Enviar texto e panfleto</button>
        </>}
        <div className="operation-actions">
          <button type="button" className="button button--quiet" onClick={() => void copyFlyer()}>Copiar panfleto</button>
          <a href={api.whatsAppFlyerUrl()} download className="button button--quiet">Baixar panfleto</a>
        </div>
        {copiedFlyer && <p role="status">Imagem copiada. Abra o WhatsApp Web e cole no chat com Ctrl+V.</p>}
      </div>}
    </>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}
