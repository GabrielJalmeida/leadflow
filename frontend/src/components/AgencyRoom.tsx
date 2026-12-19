import { useEffect, useLayoutEffect, useState } from 'react'
import OfficeCanvas from '../agent-office/src/office/OfficeCanvas'
import { useOfficeStore as office, type CameraCommandType, type Quality } from '../agent-office/src/state/store'
import { detectWebGL } from '../agent-office/src/office/webgl'
import type { AgentSnapshot } from '../agent-office/shared/protocol'
import { roles, type Role, type AgentState } from './OfficeScene'

type Props = {
  agents: Record<Role, AgentState> | null
  motion: boolean
  selected?: Role
  pick: (key: Role) => void
  fallback: () => void
}
const controls: [CameraCommandType,string,string][] = [
  ['rotateLeft','Girar à esquerda','↶'],['zoomOut','Afastar','−'],
  ['reset','Centralizar câmera','⌂'],['zoomIn','Aproximar','+'],['rotateRight','Girar à direita','↷']
]

export default function AgencyRoom({agents,motion,selected,pick,fallback}:Props) {
  const [enabled] = useState(detectWebGL)
  const quality=office(s=>s.settings.quality)
  const labels=office(s=>s.settings.showLabels)
  useLayoutEffect(()=>{
    if(!enabled) {fallback();return}
    const store=office.getState()
    store.setConnection({mode:'live',status:'open',providers:['leadflow']})
    store.updateSettings({locale:'pt-BR',autoRotate:false})
    return ()=>store.clearAll()
  },[enabled,fallback])
  useEffect(()=>office.getState().updateSettings({animations:motion}),[motion])
  useLayoutEffect(()=>{
    const store=office.getState()
    const now=Date.now()
    const people=roles.map<AgentSnapshot>((r,i)=>{
      const value=agents?.[r.id]
      const previous=store.agents[r.id]
      const state=!value?'unknown':value.busy?'working':value.attention?'waiting':'available'
      return {key:r.id,sessionId:r.id,shortId:r.id,provider:'leadflow',kind:'main',name:r.name,
        projectName:'LeadFlow',color:r.color,deskIndex:i,state,simulated:false,
        stateReason:value?.label??'Consultando',currentTask:value?.detail,
        stateSince:previous?.state===state?previous.stateSince:now,
        createdAt:previous?.createdAt??now,lastEventAt:now,toolCount:0,errorCount:0,recent:[]}
    })
    store.applySnapshot({agents:people,activity:[],serverTime:now})
  },[agents])
  useLayoutEffect(()=>{office.getState().select(selected??null)},[selected])
  useEffect(()=>office.subscribe((next,prev)=>{
    const role=roles.find(r=>r.id===next.selectedKey)
    if(role && prev.selectedKey!==next.selectedKey && role.id!==selected) pick(role.id)
  }),[pick,selected])
  if(!enabled) return null
  return <div className="lf3-frame">
    <OfficeCanvas className="lf3-canvas" variant="app"/>
    <div className="lf3-controls" role="group" aria-label="Câmera do escritório">
      {controls.map(([command,label,icon])=><button key={command} title={label} aria-label={label}
        onClick={()=>office.getState().camera(command)}>{icon}</button>)}
      <button aria-label="Nomes dos agentes" title="Nomes dos agentes" aria-pressed={labels}
        onClick={()=>office.getState().updateSettings({showLabels:!labels})}>Aa</button>
      <select aria-label="Qualidade 3D" value={quality} onChange={e=>office.getState().updateSettings({quality:e.target.value as Quality})}>
        <option value="low">Leve</option><option value="medium">Equilibrada</option><option value="high">Alta</option>
      </select>
    </div>
  </div>
}
