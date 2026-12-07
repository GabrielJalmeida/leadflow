import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { SiteWorkbench } from './SiteWorkbench'
import type { ProductionJob, ProductionKind, ProductionMode, ProductionSource, ProductionState } from '../lib/types'

export const productionStates: Record<ProductionState, string> = {
  waiting_human: 'Aguardando material', in_review: 'Em revisão',
  revision_requested: 'Ajustes solicitados', approved: 'Material aprovado',
}

const productionKinds: Record<ProductionKind, string> = { concept: 'Conceito visual', site: 'Site estático' }

export function ProductionPanel({ leadKey, initialMode, autoOpen, realRequest }: {
  leadKey: string; initialMode: ProductionMode; autoOpen: boolean; realRequest?: number
}) {
  const queryClient = useQueryClient()
  const [expanded, setExpanded] = useState(autoOpen)
  const [mode, setMode] = useState<ProductionMode>(initialMode)
  const queryKey = ['lead-production', leadKey, mode]
  const real = mode === 'real'
  const [confirmSale, setConfirmSale] = useState(false)
  useEffect(() => { if (autoOpen) { setExpanded(true); setMode(initialMode) } }, [autoOpen, initialMode])
  useEffect(() => { if (realRequest) { setExpanded(true); setMode('real') } }, [realRequest])
  const list = useQuery({ queryKey, queryFn: () => api.productionForLead(leadKey, mode), enabled: expanded })
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ['production-pending'] }),
      queryClient.invalidateQueries({ queryKey: ['operation', leadKey] }),
    ])
  }
  const create = useMutation({
    mutationFn: (kind: ProductionKind) => api.createProduction(leadKey, kind, kind === 'site' && !real && confirmSale, mode, real),
    onSuccess: async () => { setConfirmSale(false); await refresh() },
  })
  const data = list.data
  const concept = data?.items.find(item => item.kind === 'concept')
  const site = data?.items.find(item => item.kind === 'site')
  const eligible = data?.conversation_state === 'interested' || (real && data?.site_authorized)
  const blocked = !eligible && (data?.conversation_state === 'declined' || data?.conversation_state === 'opted_out')
  const canCreate = eligible && (real || data?.has_brief)

  return <section id="lead-production" className="inspector-section" tabIndex={-1} aria-label="Produção assistida">
    <div className="section-title"><span>Autopilot · Produção assistida</span></div>
    <button className="button button--quiet" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Recolher produção' : 'Abrir produção assistida'}
    </button>
    {expanded && <>
      <label className="settings-field">Modo da produção
        <select value={mode} disabled={create.isPending} onChange={event => {
          setMode(event.target.value as ProductionMode); setConfirmSale(false); create.reset()
        }}><option value="simulation">Simulação</option><option value="real">Operação real</option></select>
      </label>
      <p className="settings-help">Você leva o pacote à ferramenta de produção e traz o material para revisão local.</p>
      {list.isPending && <p role="status">Carregando produção…</p>}
      {data && <>
        {blocked && <p className="settings-help">A conversa foi encerrada. A produção fica bloqueada.</p>}
        {!blocked && !eligible && !concept &&
          <p className="settings-help">Registre interesse em {real ? <a href="#lead-operations">Operação real</a> : <a href="#lead-simulated-conversation">Conversa</a>}.</p>}
        {!real && !blocked && !data.has_brief && !site &&
          <p className="settings-help">Salve o objetivo e o escopo em <a href="#lead-brief">Briefing e prévia</a>.</p>}
        {!concept && <button className="button button--primary" type="button" disabled={!canCreate || create.isPending}
          onClick={() => create.mutate('concept')}>Preparar pacote de conceito</button>}
        {real && !site && canCreate && <button type="button" className="button button--primary" disabled={create.isPending}
          onClick={() => create.mutate('site')}>Preparar protótipo do site</button>}
        {data.items.map(job => <ProductionJobCard key={job.id} job={job} blocked={blocked} refresh={refresh} />)}
        {!real && !site && concept?.state === 'approved' && !blocked && <div className="contact-composer">
          <label><input type="checkbox" checked={confirmSale} disabled={!canCreate || create.isPending}
            onChange={event => setConfirmSale(event.target.checked)} /> Confirmo a contratação fictícia para esta simulação</label>
          <button type="button" className="button button--primary" disabled={!canCreate || !confirmSale || create.isPending}
            onClick={() => create.mutate('site')}>Preparar pacote do site</button>
        </div>}
      </>}
      {(list.isError || create.isError) && <div>
        <p role="alert">{(create.error || list.error)?.message}</p>
        <button className="button button--quiet" type="button" onClick={() => { create.reset(); void list.refetch() }}>Atualizar produção</button>
      </div>}
    </>}
  </section>
}

function ProductionJobCard({ job, blocked, refresh }: { job: ProductionJob; blocked: boolean; refresh: () => Promise<void> }) {
  const [file, setFile] = useState<File>()
  const [source, setSource] = useState<ProductionSource>('local')
  const [note, setNote] = useState('')
  const [localError, setLocalError] = useState('')
  const upload = useMutation({
    mutationFn: (selected: File) => api.importProduction(job, source, selected),
    onSuccess: async () => { setFile(undefined); await refresh() },
  })
  const review = useMutation({
    mutationFn: (decision: 'approve' | 'changes') => api.reviewProduction(job, decision, note.trim()),
    onSuccess: async () => { setNote(''); await refresh() },
  })
  const sizeLimit = job.kind === 'concept' ? 4 : 8
  const waiting = job.state === 'waiting_human' || job.state === 'revision_requested'

  return <article className="contact-composer">
    <div className="contact-route"><strong>{productionKinds[job.kind]}</strong><span>{productionStates[job.state]}</span></div>
    <p className="settings-help">Briefing v{job.context.brief_revision} · {job.context.objective}</p>
    {job.kind === 'site' && <SiteWorkbench job={job} blocked={blocked} />}
    {!blocked && waiting && <>
      <div className="composer-actions">
        <a className="button button--quiet" href={api.productionPackageUrl(job.id)}>Baixar pacote</a>
        <a className="button button--quiet" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Abrir ChatGPT</a>
      </div>
      <form className="contact-composer" onSubmit={event => {
        event.preventDefault()
        if (file) upload.mutate(file)
      }}>
        <label className="field"><span>{job.kind === 'concept' ? 'PNG' : 'ZIP do site'} (até {sizeLimit} MiB)</span>
          <input type="file" accept={job.kind === 'concept' ? '.png' : '.zip'} disabled={upload.isPending} onChange={event => {
            const selected = event.target.files?.[0]
            const exceedsLimit = !!selected && selected.size > sizeLimit * 1024 * 1024
            setLocalError(exceedsLimit ? `Arquivo acima de ${sizeLimit} MiB.` : '')
            setFile(exceedsLimit ? undefined : selected)
          }} />
        </label>
        <label className="field"><span>Origem do material</span>
          <select value={source} disabled={upload.isPending} onChange={event => setSource(event.target.value as ProductionSource)}>
            <option value="chatgpt">ChatGPT</option><option value="local">Produção manual ou outra ferramenta</option>
          </select>
        </label>
        <button className="button button--primary" disabled={!file || upload.isPending}>{upload.isPending ? 'Importando…' : 'Importar para revisão'}</button>
      </form>
    </>}
    {job.artifacts.length > 0 && <ul className="reason-list">
      {job.artifacts.map(item => <li key={item.version}>
        <div><a href={api.productionArtifactUrl(job.id, item.version)}>Baixar material v{item.version}</a>
          <p className="settings-help">{item.source === 'chatgpt' ? 'ChatGPT' : 'Produção manual'} · {Math.ceil(item.size / 1024)} KiB
            {item.decision === 'approve' ? ' · aprovado' : item.decision === 'changes' ? ' · ajustes pedidos' : ' · aguardando revisão'}</p>
          {item.review_note && <p>{item.review_note}</p>}
        </div>
      </li>)}
    </ul>}
    {job.state === 'in_review' && !blocked && <>
      <label className="field"><span>Observações da revisão</span>
        <textarea value={note} maxLength={2000} rows={3} disabled={review.isPending} onChange={event => setNote(event.target.value)} />
      </label>
      <div className="composer-actions">
        <button className="button button--primary" type="button" disabled={review.isPending} onClick={() => review.mutate('approve')}>Aprovar material</button>
        <button className="button button--quiet" type="button" disabled={review.isPending || !note.trim()} onClick={() => review.mutate('changes')}>Solicitar ajustes</button>
      </div>
    </>}
    {(localError || upload.error || review.error) && <p role="alert">{localError || (upload.error || review.error)?.message}</p>}
    {(upload.isError || review.isError) && <button className="button button--quiet" type="button" onClick={() => {
      upload.reset()
      review.reset()
      void refresh()
    }}>Atualizar solicitação</button>}
  </article>
}
