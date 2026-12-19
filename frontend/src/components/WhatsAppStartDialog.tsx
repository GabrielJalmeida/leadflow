import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { LeadCard } from '../lib/types'
import { LeadContactChannels } from './LeadContactChannels'

export function WhatsAppStartDialog({ lead, onClose, onUpdate, onQueue, onStarted }: {
  lead: LeadCard; onClose: () => void; onUpdate: (lead: LeadCard) => void; onQueue: () => void; onStarted: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(lead.review?.status==='reviewed'&&lead.contact_channels?.whatsapp_number?2:1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const [authorized, setAuthorized] = useState(false)
  const [copiedFlyer, setCopiedFlyer] = useState(false)
  const whatsapp = useQuery({ queryKey: ['whatsapp-settings'], queryFn: api.whatsAppSettings, enabled: step === 2 })
  const hasWhatsApp = Boolean(lead.contact_channels?.whatsapp_number)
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
      <p>{lead.website?.url||'Sem site identificado'} · {lead.opportunity?.reasons?.[0]||'Sem evidência adicional'}</p>
      <div className="operation-actions">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void review(true)}>{hasWhatsApp ? 'Não encontrei site · Avançar' : 'Não encontrei site · Salvar revisão'}</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => void review(false)}>Tem site · Ignorar</button>
      </div>
    </> : <>
      <p>Na fila você pode editar a saudação e abrir a conversa.</p>
      <div className="operation-actions">
        <button type="button" className="button button--primary" disabled={busy} onClick={onQueue}>Continuar na fila</button>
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
