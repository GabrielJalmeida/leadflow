import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertRegular } from '@fluentui/react-icons'
import { request } from '../lib/api'
import './closing.css'

type Deal = { name:string; number:string; owner:string; closed_at:number; services:string; reason:string; job:string|null }

export function ClosingAlert(){
  const dialog = useRef<HTMLDialogElement>(null)
  const client = useQueryClient()
  const {data:deals=[],isError}=useQuery({
    queryKey:['pending-closings'],
    queryFn:()=>request<Deal[]>('/whatsapp/local/closings',{cache:'no-store'}),
    refetchInterval:5000,refetchIntervalInBackground:true,retry:1,gcTime:0
  })
  const assume=useMutation({
    mutationFn:({number,owner}:Deal)=>request('/whatsapp/local/assumed',{method:'POST',body:JSON.stringify({number,owner})}),
    onSuccess:async()=>{await Promise.all(['pending-closings','localWa','wa-local-signal','agent-attention'].map(key=>client.invalidateQueries({queryKey:[key]})))}
  })
  const count=deals.length
  useEffect(()=>{
    if(!count)return
    const original=document.title
    document.title='('+count+') '+(count===1?'Fechamento':'Fechamentos')+' · LeadFlow'
    return ()=>{document.title=original}
  },[count])
  if(!count)return null
  return <>
    <section className="closing-alert" aria-label="Fechamentos pendentes">
      <AlertRegular aria-hidden/>
      <div role="alert" aria-atomic="true">
        <strong>{count===1?'Cliente quer contratar':count+' clientes querem contratar'}</strong>
        <span>{deals[0].name}{count>1?' e mais '+(count-1):''} · R$ 99 {count>1?'por site':''} · {isError?'Reconectando…':'Agente pausado na conversa'}</span>
      </div>
      <button onClick={()=>dialog.current?.showModal()}>{count===1?'Assumir fechamento':'Ver fechamentos ('+count+')'}</button>
    </section>
    <dialog className="closing-list" ref={dialog} aria-label="Fechamentos para assumir">
      <header><strong>Fechamentos ({count})</strong><button className="button" onClick={()=>dialog.current?.close()}>Voltar</button></header>
      <p>Abra a conversa para combinar o pagamento. Marcar “Já assumi” remove o aviso e mantém o agente pausado.</p>
      {deals.map(d=><article key={d.number}>
        <strong>{d.name} · R$ 99</strong>
        <p>+{d.number} · {new Date(d.closed_at*1000).toLocaleString('pt-BR')}</p>
        <p>{d.services}</p>
        <p>{d.reason}{d.job?' · Site salvo em Produção':''}</p>
        <footer>
          <a href={'https://wa.me/'+d.number} target="_blank" rel="noreferrer">Abrir WhatsApp</a>
          <button className="button" disabled={assume.isPending} onClick={()=>assume.mutate(d)}>Já assumi</button>
        </footer>
      </article>)}
      {assume.isError && <p role="alert">Não foi possível registrar. Tente novamente.</p>}
    </dialog>
  </>
}
