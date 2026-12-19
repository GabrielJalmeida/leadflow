import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CommercialOperation, LeadCard, OperationAction, OperationChannel, OperationState, WebsiteReview } from '../lib/types'

import { WhatsAppThreadControls } from './WhatsAppThreadControls'

export const operationStates: Record<OperationState, string> = {
  approved: 'Primeiro contato preparado', contacted: 'Contato registrado', interested: 'Interesse registrado',
  declined: 'Sem interesse', opted_out: 'Contato encerrado',
}
const channelLabels: Record<OperationChannel, string> = {
  email: 'E-mail', instagram: 'Instagram', whatsapp: 'WhatsApp', other: 'Outro canal',
}
const eventLabels: Record<OperationAction['action'], string> = {
  approve: 'Abordagem liberada', sent: 'Primeiro envio confirmado', reply: 'Resposta do cliente',
  interest: 'Interesse confirmado', outgoing: 'Resposta enviada', stop: 'Contato encerrado',
  accept: 'Aceite registrado', payment: 'Recebimento confirmado', publish: 'Publicação registrada',
  rollback: 'Versão anterior restaurada', maintenance: 'Manutenção registrada',
}
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function OperationForm({ busy, label, onSubmit, children }: {
  busy: boolean; label: string; onSubmit: (data: FormData) => void; children: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    onSubmit(new FormData(form))
  }
  return <form onSubmit={submit}>
    <fieldset className="operation-form" disabled={busy}>
      {children}
      <button type="submit" className="button button--quiet">{label}</button>
    </fieldset>
  </form>
}

const value = (data: FormData, field: string) => String(data.get(field) ?? '').trim()

export function OperationsPanel({ leadKey, reviewed, autoOpen, openRequest, onOpenProduction, onLeadChanged, onStartWhatsApp }: {
  leadKey: string; reviewed: boolean; autoOpen: boolean; openRequest?: number; onOpenProduction: () => void; onLeadChanged: (lead: LeadCard) => void; onStartWhatsApp: () => void
}) {
  const client = useQueryClient()
  const [expanded, setExpanded] = useState(autoOpen)
  const [siteReview, setSiteReview] = useState<WebsiteReview>('unknown')
  const [channel, setChannel] = useState<OperationChannel>('email')
  const [conversationAction, setConversationAction] = useState<'reply' | 'outgoing' | 'interest' | 'stop'>('reply')
  const [conversationText, setConversationText] = useState('')
  const [pendingCopy, setPendingCopy] = useState('')
  useEffect(() => { if (autoOpen || openRequest) setExpanded(true) }, [autoOpen, openRequest])
  const queryKey = ['operation', leadKey]
  const query = useQuery({ queryKey, queryFn: () => api.operationForLead(leadKey), enabled: expanded,
    refetchInterval: query => query.state.data?.order?.channel === 'whatsapp' ? 3000 : false })
  useEffect(() => {
    void client.invalidateQueries({ queryKey: ['operation', leadKey] })
  }, [reviewed, leadKey, client])
  const approach = useMutation({ mutationFn: () => api.prepareApproach(leadKey) })
  const change = useMutation({
    mutationFn: (action: OperationAction) => api.recordOperation(leadKey, query.data?.order?.revision ?? 0, action),
    onSuccess: ({ operation: updated, lead }, action) => {
      client.setQueryData(queryKey, updated)
      onLeadChanged(lead)
      if (action.action === 'approve') approach.mutate()
      if (action.action === 'sent') approach.reset()
      if (['reply', 'outgoing', 'interest', 'stop'].includes(action.action)) {
        setConversationText(''); setConversationAction('reply'); setPendingCopy('')
      }
      for (const key of [
        ['portfolio'], ['project',leadKey], ['lead-production', leadKey], ['production-pending'], ['operations-pending'], ['site-spec'],
      ]) void client.invalidateQueries({ queryKey: key })
    },
  })
  const operate = (action: OperationAction) => change.mutate(action)
  const operation = query.data
  const order = operation?.order
  const active = order && order.contact_state !== 'declined' && order.contact_state !== 'opted_out'
  const latestReply = operation?.events.find(event => ['reply', 'outgoing', 'stop'].includes(event.kind))
  const suggestion = active && latestReply?.data.draft
  const busy = change.isPending

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setPendingCopy('Texto copiado.')
    } catch {
      setPendingCopy('Selecione o texto e copie pelo teclado.')
    }
  }

  return <section id="lead-operations" tabIndex={-1} className="inspector-section" aria-label="Conversa com cliente">
    <div className="section-title"><span>Conversa com cliente</span></div>
    <button type="button" className="button button--quiet" aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
      {expanded ? 'Recolher conversa' : 'Abrir conversa com cliente'}
    </button>
    {expanded && <>
      {query.isPending && <p role="status">Carregando operação…</p>}
      {(query.isError || change.isError || approach.isError) && <div>
        <p role="alert">{(change.error ?? approach.error ?? query.error)?.message}</p>
        <button className="button button--quiet" type="button" onClick={() => {
          change.reset(); approach.reset(); void query.refetch()
        }}>Atualizar operação</button>
      </div>}
      {operation && !order && <>
        {operation.can_approve && <button type="button" className="button button--primary" onClick={onStartWhatsApp}>Iniciar no WhatsApp</button>}
        {operation.can_approve ? <OperationForm busy={busy} label="Salvar canal e preparar mensagem" onSubmit={data => operate({
          action: 'approve', channel, website_review: siteReview, website_reference: value(data, 'evidence'),
          whatsapp_authorized: false,
        })}>
          <label>Canal do primeiro contato<select value={channel} onChange={event => setChannel(event.target.value as OperationChannel)}>
            {Object.entries(channelLabels).filter(([key]) => key !== "whatsapp").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <details className="operation-site-review">
            <summary>Situação do site (opcional)</summary>
            <label>Situação do site
              <select value={siteReview} onChange={event => setSiteReview(event.target.value as WebsiteReview)}>
                <option value="unknown">Ainda não sei</option><option value="exists">Encontrei um site</option>
                <option value="none_verified">Não encontrei um site</option>
              </select>
            </label>
            <label>Observação (opcional)
              <input name="evidence" maxLength={1000} placeholder="Ex.: procurei no perfil oficial da empresa" />
            </label>
          </details>
        </OperationForm> : <p>{reviewed ? 'A primeira abordagem exige um lead sem contato anterior registrado.'
          : <>Use <a href="#lead-review">Revisão</a> para marcar o lead como revisado.</>}</p>}
      </>}
      {operation && order && <>
        <p>{operationStates[order.contact_state]} · {channelLabels[order.channel]}</p>
        {order.channel === 'whatsapp' && active && <WhatsAppThreadControls leadKey={leadKey} />}
        {order.contact_state === 'approved' && order.channel === 'whatsapp' && <div className="operation-step">
          <h3>Envie a primeira mensagem</h3>
          <p>O WhatsApp abriu com o texto preparado. Envie a mensagem na conversa e confirme abaixo para registrar o início do contato.</p>
          <OperationForm busy={busy} label="Confirmar que enviei" onSubmit={() => operate({ action: 'sent', sent_verified: true })}>
            <label className="operation-check"><input type="checkbox" required /> Eu enviei a mensagem manualmente no WhatsApp</label>
          </OperationForm>
        </div>}
        {order.contact_state === 'approved' && order.channel !== 'whatsapp' && <>
          {!approach.data && <button className="button button--primary" type="button" disabled={approach.isPending}
            onClick={() => { setPendingCopy(''); approach.mutate() }}>
            {approach.isPending ? 'Preparando mensagem…' : 'Preparar primeira mensagem'}
          </button>}
          {approach.data && <>
            <label>Mensagem inicial<textarea readOnly rows={3} value={approach.data.message} /></label>
            <div className="operation-actions">
              <button className="button button--quiet" type="button" onClick={() => void copy(approach.data.message)}>Copiar mensagem</button>
              {approach.data.url && <a className="button button--quiet" href={approach.data.url} target="_blank" rel="noreferrer">Abrir {channelLabels[order.channel]}</a>}
            </div>
            <p className="settings-help">{approach.data.url ? 'Envie a mensagem no aplicativo do canal e confirme abaixo.' : 'Abra o canal escolhido manualmente, envie a mensagem e confirme abaixo.'}</p>
            <OperationForm busy={busy} label="Confirmar envio manual" onSubmit={() => operate({ action: 'sent', sent_verified: true })}>
              <label className="operation-check"><input type="checkbox" required /> Eu enviei a mensagem pelo canal escolhido</label>
            </OperationForm>
          </>}
        </>}
        {active && (order.contact_state !== 'approved' || order.channel === 'whatsapp') && <>
          {suggestion && <div className="operation-suggestion">
            <label>Sugestão de resposta<textarea readOnly rows={3} value={suggestion} /></label>
            <button type="button" className="button button--quiet" onClick={() => void copy(suggestion)}>Copiar resposta</button>
          </div>}
          {(latestReply?.data.intent === 'review' || (latestReply?.data.intent === 'price' && !suggestion)) &&
            <p className="settings-help">A última resposta precisa da sua revisão. Confira escopo e preço antes de responder.</p>}
          {latestReply?.data.intent === 'later' && <p className="settings-help">Se o cliente combinou um retorno, registre-o em <a href="#lead-follow-up">Follow-up</a>.</p>}
          <OperationForm busy={busy} label="Registrar na conversa" onSubmit={() => operate(conversationAction === 'reply'
            ? { action: 'reply', text: conversationText.trim() } : { action: conversationAction, note: conversationText.trim() })}>
            <label>Tipo de registro<select value={conversationAction} onChange={event => {
              setConversationAction(event.target.value as typeof conversationAction); setConversationText('')
            }}>
              <option value="reply">Resposta recebida</option>
              <option value="outgoing">Mensagem que eu enviei</option>
              {order.contact_state === 'contacted' && operation.events.some(event => event.kind === 'reply') &&
                <option value="interest">Eu confirmei o interesse</option>}
              <option value="stop">Encerrar contato</option>
            </select></label>
            <label>{conversationAction === 'reply' ? 'Texto recebido' : 'Texto enviado ou motivo'}
              <textarea rows={3} required maxLength={2000} value={conversationText} onChange={event => setConversationText(event.target.value)} />
            </label>
          </OperationForm>
        </>}
        {(order.contact_state === 'interested' || order.accepted_proposal) && <div className="operation-actions">
          <button type="button" className="button button--primary" onClick={onOpenProduction}>Escolher conceito ou protótipo</button>
        </div>}
        <OrderDetails operation={operation} busy={busy} operate={operate} />
        {operation.events.length > 0 && <details className="operation-history">
          <summary>Histórico da operação</summary>
          <ul>{operation.events.map(event => <li key={event.id}>
            <strong>{eventLabels[event.kind]}</strong>
            <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString('pt-BR')}</time>
            {(event.data.text || event.data.note || event.data.reference) && <p>{event.data.text || event.data.note || event.data.reference}</p>}
          </li>)}</ul>
        </details>}
      </>}
      {pendingCopy && <p role="status">{pendingCopy}</p>}
    </>}
  </section>
}

function OrderDetails({ operation, busy, operate }: {
  operation: CommercialOperation; busy: boolean; operate: (action: OperationAction) => void
}) {
  const { order, proposal, site, deployments } = operation
  if (!order) return null
  const accepted = order.accepted_proposal
  const current = deployments[0]
  const previous = deployments.filter(item => item.url !== current?.url || item.artifact_version !== current?.artifact_version)
  return <>
    {order.contact_state === 'interested' && !accepted && <div id="lead-accept" tabIndex={-1} className="operation-step">
      <h3>Contratação</h3>
      <p className="settings-help">Prepare a oferta em <a href="#lead-proposal">Proposta</a> e registre o aceite quando o cliente confirmar.</p>
      {proposal && <>
        <p>{proposal.offer_title} · Revisão {proposal.revision}</p>
        {proposal.price && <p className="settings-help">{proposal.price}</p>}
        <OperationForm busy={busy} label="Registrar aceite recebido" onSubmit={data => operate({
          action: 'accept', proposal_revision: proposal.revision, amount_minor: Math.round(Number(value(data, 'amount')) * 100),
          reference: value(data, 'reference'),
        })}>
          <label>Valor combinado a receber agora (R$)<input type="number" name="amount" required min="0.01" step="0.01" max="1000000" /></label>
          <label>Referência do aceite<input name="reference" required maxLength={500} /></label>
        </OperationForm>
      </>}
    </div>}
    {accepted && <div id="lead-payment" tabIndex={-1} className="operation-step">
      <h3>Pedido</h3>
      <p>{accepted.offer_title} · {money.format(accepted.amount_minor / 100)}</p>
      {order.payment_state === 'awaiting_payment' && <>
        <p className="settings-help">Envie o Pix pelo canal do cliente e confira o crédito no banco. Use uma referência curta para identificar o recebimento.</p>
        <OperationForm busy={busy} label="Confirmar recebimento do Pix" onSubmit={data => operate({
          action: 'payment', amount_minor: Math.round(Number(value(data, 'amount')) * 100), reference: value(data, 'reference'), bank_verified: true,
        })}>
          <label>Valor recebido (R$)<input type="number" name="amount" required min="0.01" step="0.01" max="1000000" /></label>
          <label>Referência do recebimento<input name="reference" required maxLength={500} /></label>
          <label className="operation-check"><input type="checkbox" required /> Conferi o crédito no extrato</label>
        </OperationForm>
      </>}
      {order.payment_state === 'paid' && <p>Pagamento confirmado</p>}
    </div>}
    {order.payment_state === 'paid' && <div id="lead-delivery" tabIndex={-1} className="operation-step">
      <h3>Entrega</h3>
      {current && <p>Versão publicada registrada v{current.artifact_version}. <a href={current.url} target="_blank" rel="noreferrer">Abrir site</a></p>}
      {site?.state === 'approved' && site.version !== null && site.version !== current?.artifact_version && <OperationForm
        busy={busy} label="Registrar publicação" onSubmit={data => {
          if (site.version !== null) operate({ action: 'publish', artifact_version: site.version, url: value(data, 'url'), hosting_reference: value(data, 'hosting'), published_verified: true })
        }}>
        <p className="settings-help">Publique a versão v{site.version} na hospedagem e confira a página no navegador.</p>
        <label>Endereço HTTPS do site<input type="url" name="url" required defaultValue={current?.url} /></label>
        <label>Provedor e projeto de hospedagem<input name="hosting" required maxLength={500} defaultValue={current?.hosting_reference} /></label>
        <label className="operation-check"><input type="checkbox" required /> Abri o endereço e conferi a versão</label>
      </OperationForm>}
      {!current && site?.state !== 'approved' && <p>Aprove o material na produção real para liberar o registro de entrega.</p>}
      {current && <details className="operation-history">
        <summary>Publicações e manutenção</summary>
        <ul>{deployments.map(item => <li key={item.id}>
          <a href={item.url} target="_blank" rel="noreferrer">v{item.artifact_version} · {item.kind === 'publish' ? 'Publicação' : 'Reversão'}</a>
          <span>{item.hosting_reference}</span>
          <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('pt-BR')}</time>
        </li>)}</ul>
        {previous.length > 0 && <OperationForm busy={busy} label="Registrar reversão" onSubmit={data => operate({
          action: 'rollback', deployment_id: Number(value(data, 'version')), rollback_verified: true,
        })}>
          <label>Versão anterior<select name="version" required>{previous.map(item =>
            <option key={item.id} value={item.id}>v{item.artifact_version} · {item.url}</option>)}</select></label>
          <label className="operation-check"><input type="checkbox" required /> Restaurei e conferi a versão na hospedagem</label>
        </OperationForm>}
        {site?.state === 'approved' && <OperationForm busy={busy} label="Abrir manutenção" onSubmit={data => operate({ action: 'maintenance', note: value(data, 'note') })}>
          <label>Ajuste solicitado<textarea name="note" rows={3} required maxLength={2000} /></label>
        </OperationForm>}
      </details>}
    </div>}
  </>
}
