import { useQuery } from '@tanstack/react-query'
import { DataTrendingRegular, ErrorCircleRegular, ArrowSyncRegular } from '@fluentui/react-icons'
import { useState } from 'react'
import { api } from '../lib/api'

const windows = [7, 30, 90, 365]

export function ConversionMetricsPanel() {
  const [days, setDays] = useState(30)
  const metrics = useQuery({ queryKey: ['conversion-metrics', days], queryFn: () => api.conversionMetrics(days) })
  const stages = metrics.data?.stages ?? []
  const max = Math.max(1, ...stages.map(stage => stage.count))
  const get = (key: string) => stages.find(stage => stage.key === key)
  const contacted = get('contacted')?.count ?? 0
  const replied = get('replied')?.count ?? 0
  const replyRate = contacted ? `${Math.round((replied / contacted) * 100)}%` : '—'
  const interested = get('interested')?.count ?? 0
  const interestRate = replied ? `${Math.round((interested / replied) * 100)}%` : '—'

  return <section className="results-surface conversion-metrics" aria-label="Métricas de conversão">
    <header className="results-toolbar conversion-metrics__header">
      <div><p className="eyebrow">Fase F.08 · Operação comercial</p><h2>Resultados e conversão</h2><p>Acompanhe o que foi registrado no LeadFlow para entender onde as oportunidades avançam ou param.</p></div>
      <label className="field"><span>Período</span><select value={days} onChange={event => setDays(Number(event.target.value))}>{windows.map(value => <option key={value} value={value}>{value === 365 ? 'Últimos 12 meses' : `Últimos ${value} dias`}</option>)}</select></label>
    </header>
    {metrics.isPending && <p className="conversion-metrics__message" role="status">Carregando resultados…</p>}
    {metrics.isError && <div className="conversion-metrics__message" role="alert"><ErrorCircleRegular /> Não foi possível carregar as métricas. <button className="button button--quiet" onClick={() => void metrics.refetch()}><ArrowSyncRegular /> Tentar novamente</button></div>}
    {metrics.data && <>
      <div className="conversion-summary">
        <article><span>Contatos enviados</span><strong>{contacted}</strong><small>confirmados no LeadFlow</small></article>
        <article><span>Taxa de resposta</span><strong>{replyRate}</strong><small>{replied} respostas registradas</small></article>
        <article><span>Interesses</span><strong>{interested}</strong><small>{interestRate} das respostas</small></article>
        <article><span>Vendas registradas</span><strong>{get('paid')?.count ?? 0}</strong><small>{get('published')?.count ?? 0} sites publicados</small></article>
      </div>
      <div className="conversion-metrics__body">
        <section className="conversion-funnel" aria-label="Etapas da conversão">
          <div className="section-title"><span>Etapas registradas</span><span className="section-index">{days}D</span></div>
          {stages.map(stage => <div className="conversion-stage" key={stage.key}>
            <span>{stage.label}</span><div className="conversion-stage__track"><i style={{ width: `${Math.max(stage.count ? 3 : 0, (stage.count / max) * 100)}%` }} /></div>
            <strong>{stage.count}</strong><small>{stage.volume_vs_previous_stage == null ? 'base' : `${stage.volume_vs_previous_stage}% do volume anterior`}</small>
          </div>)}
        </section>
        <section className="conversion-replies" aria-label="Tipos de resposta recebida">
          <div className="section-title"><span>O que os clientes responderam</span><DataTrendingRegular /></div>
          {metrics.data.reply_intents.length ? <ul>{metrics.data.reply_intents.map(item => <li key={item.intent}><span>{item.label}</span><strong>{item.count}</strong></li>)}</ul> : <p className="muted">Ainda não há respostas registradas neste período.</p>}
          {metrics.data.closing_notes.length > 0 && <div className="conversion-closing-notes"><strong>Notas de encerramento</strong>{metrics.data.closing_notes.slice(0, 5).map((note, index) => <p key={`${index}-${note}`}>{note}</p>)}</div>}
        </section>
      </div>
      <p className="conversion-metrics__note">{metrics.data.recording_note} Os percentuais comparam volumes registrados entre etapas; não representam a conversão de uma mesma coorte de leads. Confirme o envio inicial e registre respostas, pagamentos e publicações para manter os números completos.</p>
    </>}
  </section>
}
