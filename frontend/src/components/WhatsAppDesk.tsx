import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type Assistant } from '../lib/api'
import type { LeadCard } from '../lib/types'


export function TunnelOptions({configured}: {configured: boolean}) {
  const cache = useQueryClient()
  const [note, setNote] = useState('')
  const tunnel = useQuery({queryKey: ['wa-tunnel'], queryFn: api.tunnel,
    refetchInterval: q => q.state.data?.running && !q.state.data.url ? 1200 : 7000})
  const change = useMutation({mutationFn: api.toggleTunnel, onSuccess: result => {
    setNote('')
    cache.setQueryData(['wa-tunnel'], result)
    void cache.invalidateQueries({queryKey: ['whatsapp-connection']})
  }})
  const state = tunnel.data
  const command = 'winget install --id Cloudflare.cloudflared --exact'
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNote('Copiado.') }
    catch { setNote('Selecione e copie manualmente.') }
  }
  return <>
    <p>Para experimentar, crie um endereço temporário da Cloudflare. Ele muda a cada abertura do túnel. Atualize o callback na Meta sempre que mudar.</p>
    {state && !state.installed && <div className="wa-actions">
      <span>Instale uma vez pelo terminal do Windows e reabra o LeadFlow.</span>
      <code>{command}</code><button className="button" onClick={() => void copy(command)}>Copiar comando</button>
    </div>}
    {state && (state.installed || state.running) && <div className="wa-actions">
      <button className="button button--primary" disabled={change.isPending || (!configured && !state.running)}
        onClick={() => change.mutate(!state.running)}>{state.running ? 'Encerrar túnel' : 'Criar endereço temporário'}</button>
      {state.running && !state.url && <span role="status">Obtendo endereço…</span>}
      {state.url && <><code>{state.url}</code><button className="button" onClick={() => void copy(state.url)}>Copiar URL de callback</button></>}
    </div>}
    {note && <p role="status">{note}</p>}
    {(tunnel.error || change.error || state?.error) && <p role="alert">{tunnel.error?.message || change.error?.message || state?.error}</p>}
  </>
}

export function AgentOptions({onSetup}: {onSetup: () => void}) {
  const query = useQuery({queryKey: ['wa-agent'], queryFn: api.assistant, refetchInterval: 10000})
  if (query.error) return <p role="alert">{query.error.message}</p>
  return query.data ? <AgentForm settings={query.data} onSetup={onSetup} /> : <p>Carregando agente…</p>
}

function AgentForm({settings, onSetup}: {settings: Assistant; onSetup: () => void}) {
  const [ai, setAi] = useState(settings.ai)
  const [instructions, setInstructions] = useState(settings.instructions)
  const [limit, setLimit] = useState(settings.limit)
  const cache = useQueryClient()
  const save = useMutation({mutationFn: api.saveAssistant, onSuccess: data => cache.setQueryData(['wa-agent'],data)})
  return <form className="wa-box" onChange={() => save.reset()} onSubmit={e => {
    e.preventDefault()
    save.mutate({ai, instructions, limit})
  }}>
    <h3>Como responder aos clientes</h3>
    <label><input type="checkbox" checked={ai} disabled={save.isPending || (!ai && !settings.available)} onChange={e => setAi(e.target.checked)} /> Usar Gemini para interpretar a conversa</label>
    {!settings.available && <button type="button" className="button" onClick={onSetup}>Cadastrar chave Gemini</button>}
    {ai ? <>
      <p>O Gemini recebe a oferta, o segmento, suas orientações e até 10 mensagens recentes. Ele escolhe entre respostas aprovadas, perguntas de qualificação e transferência para você. Cada análise pode consumir sua cota.</p>
      <label className="field"><span>Prioridades do agente</span>
        <textarea rows={3} maxLength={1200} value={instructions} disabled={save.isPending} onChange={e => setInstructions(e.target.value)} placeholder="Ex. Descubra o objetivo do site antes de perguntar quais serviços destacar." />
      </label>
      <label className="field"><span>Limite diário do atendimento · {settings.calls} chamadas reservadas hoje (UTC)</span>
        <input type="number" required min={1} max={100} value={limit || ''} disabled={save.isPending} onChange={e => setLimit(Number(e.target.value))} />
      </label>
    </> : <p>Modo local. O agente reconhece frases em português sobre preço, interesse e objeções. Dúvidas vão para a fila de atendimento humano.</p>}
    <button className="button" disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Salvar modo do agente'}</button>
    {save.isSuccess && <p role="status">Modo salvo. Confira a oferta e ative as respostas abaixo.</p>}
    {save.error && <p role="alert">{save.error.message}</p>}
  </form>
}

export function Inbox({onOpen, onConnect,pendingFirst}: {pendingFirst?:boolean;onOpen: (lead: LeadCard) => void; onConnect: () => void}) {
  const cache = useQueryClient()
  const handoff = useMutation({
    mutationFn: ({key, paused}: {key: string; paused: boolean}) => api.pauseWhatsApp(key, paused),
    onSuccess: (thread, args) => {
      cache.setQueryData(['whatsapp-thread', args.key], thread)
      void cache.invalidateQueries({queryKey: ['wa-inbox']})
      void cache.invalidateQueries({queryKey: ['operations-pending']})
    }
  })
  const [pending, setPending] = useState(!!pendingFirst)
  const [filter, setFilter] = useState('')
  const inbox = useQuery({queryKey: ['wa-inbox'], queryFn: api.inbox, refetchInterval: 4000})
  const settings = useQuery({queryKey: ['whatsapp-settings'], queryFn: api.whatsAppSettings})
  const open = useMutation({mutationFn: api.inboxLead, onSuccess: onOpen})
  const rows = inbox.data?.items ?? []
  const needsHuman = (row: typeof rows[number]) => row.paused || row.payment_state !== 'none' || (row.notice && row.notice !== 'Analisando mensagem')
  const visible = rows.filter(row => (!pending || needsHuman(row)) && row.name.toLowerCase().includes(filter.toLowerCase()))
  return <>
    <div className="wa-actions">
      <strong>{settings.data?.configured ? settings.data.enabled ? 'Respostas habilitadas' : 'Respostas desativadas' : 'Conexão pendente'}</strong>
      <button className="button" onClick={onConnect}>Ver conexão</button>
    </div>
    <div className="wa-actions worklist-filters">
      <button className="button" aria-pressed={!pending} onClick={() => setPending(false)}>Todas ({rows.length})</button>
      <button className="button" aria-pressed={pending} onClick={() => setPending(true)}>Sua atenção ({rows.filter(needsHuman).length})</button>
      <input type="search" aria-label="Buscar empresa" placeholder="Buscar empresa" value={filter} onChange={e => setFilter(e.target.value)} />
    </div>
    {(inbox.error || open.error || settings.error) && <p role="alert">{(inbox.error ?? open.error ?? settings.error)?.message}</p>}
    {handoff.error && <p role="alert">{handoff.error.message}</p>}
    {inbox.isPending && <p>Carregando conversas…</p>}
    {inbox.data && !visible.length && <p>{rows.length ? 'Nenhuma conversa neste filtro.' : 'Inicie um contato pela Revisão de leads ou abra uma conversa existente e escolha Vincular conversa ao agente.'}</p>}
    {visible.map(row => <article className="wa-box" key={row.lead_key}>
      <div className="wa-actions"><strong>{row.name}</strong><small>{new Date(row.updated_at).toLocaleString('pt-BR')}</small>
        <button className="button button--primary" disabled={open.isPending} onClick={() => open.mutate(row.lead_key)}>Abrir conversa</button>
      </div>
      {row.preview && <p>{row.preview}</p>}
      <p>{row.payment_state === 'paid' ? 'Preparar entrega' : row.payment_state === 'awaiting_payment' ? 'Conferir pagamento' : row.notice || (row.paused ? 'Atendimento humano' : row.contact_state === 'approved' ? 'Confirmar primeiro envio' : 'Acompanhar conversa')}</p>
      {row.payment_state === 'none' && <div className="wa-actions">
        <button className="button" disabled={handoff.isPending || (!!row.paused && !settings.data?.enabled)}
          onClick={() => handoff.mutate({key: row.lead_key, paused: !row.paused})}>
          {row.paused ? 'Retomar agente' : 'Assumir conversa'}
        </button>
        <span>{row.paused ? 'Atendimento humano' : settings.data?.enabled ? 'Agente habilitado' : 'Agente desativado'}</span>
      </div>}
    </article>)}
  </>
}
