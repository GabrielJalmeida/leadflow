import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { SimulatedConversationAction, SimulatedConversationState } from '../lib/types'

const states: Record<SimulatedConversationState, string> = {
  open: 'Em conversa', interested: 'Interesse registrado', review: 'Revisão necessária',
  deferred: 'Adiada', declined: 'Recusada', opted_out: 'Não contatar',
}
const intents: Record<string, string> = {
  opt_out: 'Pedido de não contato', decline: 'Recusa', review: 'Revisão necessária',
  later: 'Adiar conversa', objection: 'Objeção de preço', price: 'Pergunta sobre preço', interest: 'Interesse',
}

export function ConversationPanel({ leadKey }: { leadKey: string }) {
  const queryClient = useQueryClient()
  const queryKey = ['autopilot-conversation', leadKey]
  const request = useRef<{ signature: string; id: string } | null>(null)
  const [text, setText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const history = useQuery({
    queryKey, queryFn: () => api.simulatedConversation(leadKey), enabled: expanded,
  })
  const record = useMutation({
    mutationFn: (action: SimulatedConversationAction & { revision: number; request_id: string }) =>
      api.recordSimulatedConversation(leadKey, action),
    onSuccess: (data, action) => {
      queryClient.setQueryData(queryKey, data)
      void queryClient.invalidateQueries({ queryKey: ['lead-production', leadKey] })
      request.current = null
      if (action.action === 'reply') setText('')
    },
  })

  function submit(action: SimulatedConversationAction) {
    if (!history.data || record.isPending) return
    const payload = { ...action, revision: history.data.revision }
    const signature = JSON.stringify(payload)
    if (request.current?.signature !== signature) {
      request.current = { signature, id: crypto.randomUUID() }
    }
    record.mutate({ ...payload, request_id: request.current.id })
  }

  const data = history.data
  const closed = data?.state === 'declined' || data?.state === 'opted_out'
  return <section id="lead-simulated-conversation" className="inspector-section" aria-label="Conversa simulada">
    <div className="section-title"><span>Autopilot · Conversa simulada</span></div>
    <button className="button button--quiet" type="button" aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Recolher conversa' : 'Abrir conversa simulada'}
    </button>
    {expanded && <>
      <p className="settings-help">Use uma resposta fictícia. O histórico é separado dos contatos reais do lead.</p>
      {history.isPending && <p role="status">Carregando conversa…</p>}
      {data && <>
        <p role="status">{states[data.state]}</p>
        {data.has_older_entries && <p className="settings-help">Exibindo as 60 entradas mais recentes.</p>}
        {data.entries.map(entry => <div className="contact-composer" key={entry.id}>
          <div className="contact-route">
            <strong>{entry.action === 'reply' ? intents[entry.intent ?? 'review'] :
              entry.action === 'proposal' ? 'Rascunho de proposta' : 'Rascunho de follow-up'}</strong>
            <span>{new Date(entry.created_at).toLocaleString('pt-BR')}</span>
          </div>
          {entry.incoming && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{entry.incoming}</p>}
          {entry.draft && <textarea aria-label="Rascunho da conversa" readOnly value={entry.draft} rows={3} />}
        </div>)}
        {closed ? <p className="settings-help">Conversa encerrada. Propostas e retornos estão bloqueados nesta simulação.</p> :
          <form className="contact-composer" onSubmit={event => {
            event.preventDefault()
            if (text.trim()) submit({ action: 'reply', text: text.trim() })
          }}>
            <label>Resposta simulada
              <textarea value={text} onChange={event => setText(event.target.value)} rows={3}
                disabled={record.isPending} maxLength={1000} required />
            </label>
            <div className="composer-actions">
              <button className="button button--primary" disabled={record.isPending || !text.trim()}>Registrar resposta</button>
              <button className="button button--quiet" type="button" disabled={record.isPending || data.state !== 'interested'}
                onClick={() => submit({ action: 'follow_up' })}>Preparar follow-up</button>
              <button className="button button--quiet" type="button" disabled={record.isPending || data.state !== 'interested'}
                onClick={() => submit({ action: 'proposal' })}>Preparar proposta</button>
            </div>
          </form>}
      </>}
      {(history.error || record.error) && <div>
        <p role="alert">{(record.error || history.error)?.message}</p>
        <button type="button" className="button button--quiet" onClick={() => {
          record.reset()
          void history.refetch()
        }}>Atualizar conversa</button>
      </div>}
    </>}
  </section>
}
