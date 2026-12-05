import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { AutomationMode, AutomationPolicy, AutomationTask, LeadCard } from '../lib/types'

const stateLabels: Record<string, string> = {
  queued: 'Na fila', running: 'Executando', retry_scheduled: 'Nova tentativa agendada',
  blocked: 'Bloqueada', succeeded: 'Rascunho pronto', failed: 'Falhou', cancelled: 'Cancelada',
}
const errors: Record<string, string> = {
  stale_context: 'Os dados ou a revisão do lead mudaram. Cancele e gere um novo rascunho.',
  missing_key: 'Chave Gemini não configurada.', real_disabled: 'Modo real desabilitado.',
  model_changed: 'O modelo configurado mudou.', budget_exhausted: 'Limite diário de chamadas atingido.',
  invalid_output: 'Resposta da IA inválida.', provider_auth: 'Credencial rejeitada.',
  provider_rate_limit: 'Cota temporária do provedor.', provider_unavailable: 'Provedor indisponível.',
  invalid_model_or_request: 'Modelo ou requisição inválidos.', lease_expired: 'Execução interrompida.',
  network: 'Falha de rede.', internal: 'Falha interna.', invalid_model: 'Modelo inválido.',
}
const active = (t: AutomationTask) => ['queued', 'running', 'retry_scheduled'].includes(t.state)
const terminal = (t: AutomationTask) => ['succeeded', 'failed', 'cancelled'].includes(t.state)

export function AutomationPanel({ lead }: { lead: LeadCard }) {
  const key = lead.lead_key!
  const qc = useQueryClient()
  const [mode, setMode] = useState<AutomationMode>('simulation')
  const [copied, setCopied] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [error, setError] = useState('')
  const request = useRef<{ mode: AutomationMode; generation: number; id: string } | null>(null)
  const policy = useQuery({ queryKey: ['autopilot-policy'], queryFn: api.automationPolicy })
  const tasks = useQuery({ queryKey: ['autopilot-tasks', key], queryFn: () => api.automationTasks(key),
    refetchInterval: query => query.state.data?.items.some(active) ? 1000 : 5000 })
  const detail = useQuery({ queryKey: ['autopilot-task', expanded], queryFn: () => api.automationTask(expanded!),
    enabled: !!expanded, refetchInterval: query => query.state.data && active(query.state.data) ? 1000 : false })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['autopilot-tasks'] })
    void qc.invalidateQueries({ queryKey: ['autopilot-task'] })
    void qc.invalidateQueries({ queryKey: ['autopilot-policy'] })
  }
  const save = useMutation({ mutationFn: api.saveAutomationPolicy, onSuccess: refresh })
  const create = useMutation({ mutationFn: ({ id, generation }: { id: string; generation: number }) => api.createAutomationTask(key, id, mode, generation),
    onSuccess: () => { request.current = null; refresh() } })
  const action = useMutation({ mutationFn: ({ task, op }: { task: AutomationTask; op: 'cancel' | 'release' }) => api.automationAction(task, op), onSuccess: refresh })
  const eligible = lead.review?.status === 'reviewed' && ['matched', 'probable_match'].includes(lead.identity?.status || '') &&
    ['new', 'accepted', 'queued'].includes(lead.lifecycle?.status || 'new') && !lead.lifecycle?.last_contacted_at
  const items = tasks.data?.items || []
  const sameMode = items.filter(t => t.mode === mode)
  const hasPending = sameMode.some(t => !terminal(t))
  const nextGeneration = sameMode.length ? Math.max(...sameMode.map(t => t.generation)) + 1 : 0
  function generate(generation: number) {
    if (!request.current || request.current.mode !== mode || request.current.generation !== generation) {
      request.current = { mode, generation, id: crypto.randomUUID() }
    }
    create.mutate({ id: request.current.id, generation })
  }
  function updatePolicy(patch: Partial<AutomationPolicy>) {
    if (policy.data) save.mutate({ ...policy.data, ...patch })
  }
  async function copy(task: AutomationTask) {
    try {
      await navigator.clipboard.writeText(task.result!.message)
      setCopied(task.id); setError('')
    } catch { setError('Não foi possível copiar. Selecione o texto manualmente.') }
  }
  return <section id="lead-autopilot" className="inspector-section" aria-label="Autopilot de rascunhos">
    <div className="section-title"><span>Autopilot · Rascunho IA</span><span className="section-index">BETA</span></div>
    <p className="settings-help">Gera apenas rascunhos. Não envia mensagens nem altera a etapa comercial.</p>
    {policy.data && <>
      <div className="composer-actions">
        <button className="button button--quiet" disabled={save.isPending} onClick={() => updatePolicy({ paused: !policy.data.paused })}>
          {policy.data.paused ? 'Retomar Autopilot' : 'Pausar Autopilot'}
        </button>
        <span className="settings-help">{policy.data.paused ? 'Pausado (global)' : 'Ativo (global)'}</span>
      </div>
      <label className="settings-help"><input type="checkbox" checked={policy.data.real_enabled} disabled={save.isPending}
        onChange={e => {
          if (e.target.checked && !window.confirm('Habilitar chamadas reais ao Gemini com sua chave? A cota e eventuais custos dependem do plano da chave. Somente dados comerciais categóricos serão enviados.')) return
          updatePolicy({ real_enabled: e.target.checked })
        }} /> Habilitar Gemini real</label>
      <label className="settings-help">Limite diário de chamadas reais: <select value={policy.data.daily_limit} disabled={save.isPending}
        onChange={e => updatePolicy({ daily_limit: Number(e.target.value) })}>
        {[...new Set([1, 5, 10, 20, 50, 100, policy.data.daily_limit])].sort((a,b)=>a-b).map(n => <option key={n} value={n}>{n}</option>)}
      </select></label>
    </>}
    {!eligible && <p className="settings-help">Disponível para leads revisados, de identidade confirmada/provável e sem contato anterior.</p>}
    <div className="composer-actions">
      <select aria-label="Modo de geração" value={mode} onChange={e => setMode(e.target.value as AutomationMode)}>
        <option value="simulation">Simulação local</option>
        <option value="gemini" disabled={!policy.data?.real_enabled}>Gemini real</option>
      </select>
      <button className="button button--primary" disabled={!eligible || !policy.data || !tasks.data || create.isPending || hasPending || (mode === 'gemini' && !policy.data.real_enabled)}
        onClick={() => generate(nextGeneration)}>{create.isPending ? 'Criando…' : sameMode.length ? 'Gerar nova revisão' : 'Gerar rascunho'}</button>
    </div>
    {items.length === 0 && !tasks.isPending && <p className="settings-help">Nenhuma tarefa para este lead.</p>}
    {items.map(t => <div className="contact-composer" key={t.id}>
      <div className="contact-route"><strong>{stateLabels[t.state]}</strong><span>{t.mode === 'simulation' ? 'Simulação' : t.model} · tentativa {t.attempts}/2</span></div>
      {t.error_code && <p className="settings-help" role="status">{errors[t.error_code] || t.error_code}</p>}
      {t.result && <textarea aria-label="Rascunho salvo" readOnly rows={5} value={t.result.message} />}
      <div className="composer-actions">
        {t.result && <button className="button button--quiet" onClick={() => void copy(t)}>{copied === t.id ? 'Copiado' : 'Copiar rascunho'}</button>}
        {!terminal(t) && <button className="button button--quiet" disabled={action.isPending || !!t.cancel_requested}
          onClick={() => action.mutate({ task: t, op: 'cancel' })}>{t.cancel_requested ? 'Cancelando…' : 'Cancelar'}</button>}
        {t.state === 'blocked' && t.error_code !== 'stale_context' && <button className="button button--quiet" disabled={action.isPending}
          onClick={() => action.mutate({ task: t, op: 'release' })}>Liberar tarefa</button>}
        <button className="button button--quiet" onClick={() => setExpanded(expanded === t.id ? null : t.id)}>{expanded === t.id ? 'Ocultar histórico' : 'Ver histórico'}</button>
      </div>
      {expanded === t.id && detail.data && <div className="settings-help">
        {detail.data.events?.map((e,i) => <p key={i}>{new Date(e.occurred_at).toLocaleString('pt-BR')} · {e.kind}</p>)}
        {detail.data.invocations?.map(i => <p key={i.attempt}>Tentativa {i.attempt}: {i.status} · tokens {i.total_tokens ?? 'desconhecidos'} · custo {i.cost_minor == null ? 'desconhecido' : i.cost_minor}</p>)}
      </div>}
    </div>)}
    {[policy.error, tasks.error, save.error, create.error, action.error, detail.error].filter(Boolean).map((e,i) => <p className="settings-help" role="alert" key={i}>{e?.message}</p>)}
    {error && <p className="settings-help" role="alert">{error}</p>}
  </section>
}
