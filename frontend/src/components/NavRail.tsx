import {
  SearchRegular, CalendarClockRegular, ChatRegular, FolderRegular, DataTrendingRegular,
  PeopleTeamRegular, SettingsRegular, SparkleRegular,
} from '@fluentui/react-icons'
import { useState, useEffect, useRef, type ReactNode } from 'react'

import {sections,sectionOf,type View} from '../lib/navigation'
export type {View} from '../lib/navigation'
type Props = { view: View; onView: (view: View) => void }
type Item = { id: View; label: string; icon: ReactNode }

function LineIcon({ path }: { path: ReactNode }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
}
const icons=[CalendarClockRegular,SparkleRegular,PeopleTeamRegular,DataTrendingRegular,ChatRegular,FolderRegular,SettingsRegular]
const items:Item[]=sections.map(([id,label],i)=>{const Icon=icons[i];return {id,label,icon:<Icon/>}})
const groups=[{label:'Operação',items:items.slice(0,2)},{label:'LeadFlow Core',items:items.slice(2)}]

export function SectionTabs({view,onView}:Props){
  const tabs=Object.entries(sectionOf(view)[3])
  return tabs.length>1?<nav className="section-tabs" aria-label="Seções">{tabs.map(([key,label])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>onView(key as View)}>{label}</button>)}</nav>:null
}

export function NavRail({ view, onView }: Props) {
  const rail = useRef<HTMLElement>(null)
  useEffect(()=>{
    rail.current?.querySelector('[aria-current=page]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[view])
  function itemButton(item: Item) {
    return <button key={item.id} type="button" className={`nav-item ${sectionOf(view)[0] === item.id ? 'is-active' : ''}`} aria-current={sectionOf(view)[0] === item.id ? 'page' : undefined} aria-label={item.label} title={item.label} onClick={() => onView(item.id)}>{item.icon}<span>{item.label}</span></button>
  }
  return (
    <nav ref={rail} className="nav-rail" aria-label="Navegação principal">
      <div className="lf-brand">
        <div className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none"><path d="M6 8v16h9M13 19l6-11h7l-6 11h6" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </div>
        <div className="lf-brand-copy"><strong>LeadFlow<span>.</span></strong><small>Agência digital</small></div>
      </div>
      {groups.map(group => <div key={group.label} className="nav-rail__group"><div className="lf-nav-label">{group.label}</div>{group.items.map(itemButton)}</div>)}
      <div className="nav-rail__spacer" />
      <div className="lf-local-mark"><span className="lf-local-mark__icon" aria-hidden="true"><LineIcon path={<><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M8 20h8m-4-4v4"/></>} /></span><div><strong>Neste computador</strong><small>Dados locais</small></div></div>
    </nav>
  )
}

const destinations = groups.flatMap(section=>section.items.map(item=>({...item,group:section.label})))
const fold = (value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()

export function Jump({onView}:Pick<Props,'onView'>) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [term,setTerm]=useState('')
  const [index,setIndex]=useState(0)
  const matches=destinations.filter(item=>fold(item.label+' '+item.group).includes(fold(term)))
  function open(){
    if(document.querySelector('dialog[open]')) return
    setTerm('')
    setIndex(0)
    dialog.current?.showModal()
    dialog.current?.querySelector('input')?.focus()
  }
  useEffect(()=>{
    function shortcut(event:KeyboardEvent){
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!event.altKey){
        event.preventDefault()
        open()
      }
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  },[])
  useEffect(()=>{dialog.current?.querySelector('[data-active=true]')?.scrollIntoView({block:'nearest'})},[index,term])
  function choose(id:View){
    dialog.current?.close()
    onView(id)
  }
  return <>
    <button className="jump-trigger" type="button" onClick={open} aria-label="Ir para uma tela" title="Ir para uma tela (Ctrl+K)"><SearchRegular/><span>Ir para…</span><kbd>Ctrl K</kbd></button>
    <dialog className="jump-dialog" ref={dialog} aria-label="Navegação rápida" onClick={event=>{if(event.target===dialog.current)dialog.current.close()}}>
      <div className="jump-search"><SearchRegular/>
        <input aria-label="Buscar tela" placeholder="Buscar uma tela" autoComplete="off" value={term}
          onChange={event=>{setTerm(event.target.value);setIndex(0)}}
          onKeyDown={event=>{
            if(!matches.length)return
            if(event.key==='Enter'){event.preventDefault();choose(matches[index].id)}
            if(event.key==='ArrowDown'||event.key==='ArrowUp'){
              event.preventDefault()
              setIndex((index+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length)
            }
          }}/>
        <button onClick={()=>dialog.current?.close()}>Esc</button>
      </div>
      <div className="jump-items">
        {!matches.length && <p>Nenhuma tela encontrada.</p>}
        {matches.map((item,i)=><button key={item.id} data-active={i===index} onClick={()=>choose(item.id)}>{item.icon}{item.label}<small>{item.group}</small></button>)}
      </div>
    </dialog>
  </>
}
