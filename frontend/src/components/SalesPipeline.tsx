import { useState } from 'react'
import { CalendarClockRegular, SearchRegular } from '@fluentui/react-icons'
import type { LeadCard, LifecycleStatus } from '../lib/types'

import {stages,stageOf} from '../lib/stages'
const isClosed = (stage?: LifecycleStatus) => stage === 'won' || stage === 'lost'
const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const dateLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function activity(lead: LeadCard, now: number, tomorrow: number) {
  if (isClosed(lead.lifecycle?.status)) return { priority: 4, label: 'Encerrada', when: 0 }
  const when = Date.parse(lead.lifecycle?.follow_up_at ?? '')
  if (!Number.isFinite(when)) return { priority: 2, label: 'Sem retorno agendado', when: 0 }
  if (when < now) return { priority: 0, label: 'Retorno atrasado', when }
  if (when < tomorrow) return { priority: 1, label: 'Retorno hoje', when }
  return { priority: 3, label: 'Retorno agendado', when }
}

export function SalesPipeline({ leads, loading, failed, onRetry, onSelect, onMove, moving }: {
  leads: LeadCard[]
  loading: boolean
  failed: boolean
  onRetry: () => void
  onSelect: (lead: LeadCard) => void
  onMove: (lead: LeadCard, stage: LifecycleStatus) => void
  moving: boolean
}) {
  const [query,search]=useState('')
  const [due,filter]=useState(false)
  const now=Date.now(), tomorrow=new Date(now)
  tomorrow.setHours(24,0,0,0)
  const rows=leads.map(lead=>({lead,...activity(lead,now,tomorrow.getTime())}))
    .filter(r=>(!due||r.priority<=1)&&fold(r.lead.name+' '+(r.lead.location?.city||'')).includes(fold(query)))
    .sort((a,b)=>a.priority-b.priority||a.when-b.when)
  if(failed)return <button className="button" onClick={onRetry}>Recarregar oportunidades</button>
  if(loading)return <p>Carregando oportunidades…</p>
  return <section>
    <div className="board-tools"><SearchRegular/><input type="search" aria-label="Pesquisar no pipeline" placeholder="Empresa ou cidade" value={query} onChange={e=>search(e.target.value)}/>
      <label><input type="checkbox" checked={due} onChange={e=>filter(e.target.checked)}/> Retornos até hoje</label></div>
    <div className="kanban">{stages.map(([id,label],index)=>{
      const cards=rows.filter(r=>stageOf(r.lead.lifecycle?.status||'new')===label)
      return <section key={id}><h3>{label} · {cards.length}</h3>
        {!cards.length&&<small>Sem oportunidades</small>}
        {cards.map(({lead,label:action,when})=>{
          const date=Date.parse(lead.lifecycle?.updated_at||'')
          return <article key={lead.lead_key}>
            <button onClick={()=>onSelect(lead)}><b>{lead.name}</b><span>{lead.location?.city} {Number.isFinite(date)&&' · '+Math.max(0,Math.floor((now-date)/86400000))+' d sem mudança'}</span>
            <small><CalendarClockRegular/> {action} {when>0&&dateLabel.format(when)}</small></button>
            {index<3&&<button disabled={moving} onClick={()=>{
              const next=stages[index+1]
              if(window.confirm('Mover '+lead.name+' para '+next[1]+'? Isso altera o registro comercial.'))onMove(lead,next[0])
            }}>Avançar →</button>}
          </article>
        })}</section>
    })}</div></section>
}
