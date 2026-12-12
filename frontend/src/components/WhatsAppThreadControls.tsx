import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'

const flyerStatus = {
  queued: 'Panfleto na fila',
  sending: 'Enviando panfleto',
  sent: 'Panfleto aceito pela Meta',
  failed: 'Envio do panfleto recusado',
  uncertain: 'Envio do panfleto inconclusivo. Confira no WhatsApp.',
  cancelled: 'Envio do panfleto cancelado',
}

export function WhatsAppThreadControls({ leadKey }: { leadKey: string }) {
  const cache = useQueryClient()
  const key = ['whatsapp-thread', leadKey]
  const thread = useQuery({ queryKey: key, queryFn: () => api.whatsAppThread(leadKey), refetchInterval: 3000 })
  const toggle = useMutation({
    mutationFn: (paused: boolean) => api.pauseWhatsApp(leadKey, paused),
    onSuccess: updated => {
      cache.setQueryData(key, updated)
      void cache.invalidateQueries({ queryKey: ['operations-pending'] })
    },
  })
  const state = thread.data
  if (thread.isError) return <p role="alert">{thread.error.message}</p>
  if (!state) return null
  return <div className="operation-step">
    <h3>Atendimento do WhatsApp</h3>
    {!state.configured ? <p className="settings-help">Conexão com a Meta pendente. Você pode registrar as respostas manualmente abaixo.</p>
      : <>
        <p className="settings-help">{!state.bound ? 'Aguardando vínculo deste lead'
          : state.paused ? 'Em atendimento humano'
            : state.enabled ? 'Agente habilitado para responder neste lead' : 'Respostas automáticas desativadas em Configurações'}</p>
        {state.notice && <p role="status">{state.notice}</p>}
        {state.flyer_status && <p role="status">{flyerStatus[state.flyer_status]}</p>}
        {state.enabled && state.bound && !state.paused && <p className="settings-help">Respostas automáticas ficam limitadas à oferta cadastrada e a mensagens reconhecidas. Pagamento, prazo, contrato, escopo e casos ambíguos aguardam você.</p>}
        <button className="button button--quiet" type="button" disabled={toggle.isPending}
          onClick={() => toggle.mutate(state.bound && !state.paused)}>
          {!state.bound ? 'Vincular conversa ao agente' : state.paused ? 'Retomar agente' : 'Assumir conversa'}
        </button>
        {toggle.isError && <p role="alert">{toggle.error.message}</p>}
      </>}
  </div>
}
