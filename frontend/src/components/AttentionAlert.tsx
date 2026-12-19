import { useQuery,useMutation,useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { request } from '../lib/api'
import './closing.css'
type Alert={id:number;number:string;owner:string;name:string;kind:string;reason:string;summary:string;test:boolean;created:number;recoverable?:boolean;recoverable_kind?:string|null}
export function AttentionAlert(){
  const dialog=useRef<HTMLDialogElement>(null)
  const client=useQueryClient()
  const {data:alerts=[]}=useQuery({queryKey:['agent-attention'],queryFn:()=>request<Alert[]>('/whatsapp/local/attention',{cache:'no-store'}),refetchInterval:4000,refetchIntervalInBackground:true})
  const ack=useMutation({mutationFn:(a:Alert)=>request('/whatsapp/local/attention/ack',{method:'POST',body:JSON.stringify({id:a.id,number:a.number,owner:a.owner})}),onSuccess:()=>client.invalidateQueries({queryKey:['agent-attention']})})
  const recover=useMutation({mutationFn:({alert:a,mode}:{alert:Alert;mode:'manual_contact'|'retry_initial'})=>request('/whatsapp/local/attention/return',{method:'POST',body:JSON.stringify({id:a.id,number:a.number,owner:a.owner,confirmed:true,mode})}),onSuccess:()=>{client.invalidateQueries({queryKey:['agent-attention']});client.invalidateQueries({queryKey:['localWa']})}})
  if(!alerts.length)return null
  const purchase=alerts.some(a=>a.kind==='purchase'&&!a.test)
  const testPurchase=alerts.some(a=>a.kind==='purchase'&&a.test)
  const heading=purchase?'CLIENTE QUER CONTRATAR':testPurchase?'TESTE · intenção de contratação detectada':'ATENDIMENTO REQUER SUA ATENÇÃO'
  return <>
    <section className="closing-alert" role="alert" aria-label="Alertas dos agentes">
      <div><strong>{heading}</strong><span>{alerts.length} alerta{alerts.length>1?'s':''} pendente{alerts.length>1?'s':''} · {alerts[0].name} · {alerts[0].reason}</span></div>
      <button onClick={()=>dialog.current?.showModal()}>Ver e assumir ({alerts.length})</button>
    </section>
    <dialog className="closing-list" ref={dialog}>
      <header><strong>Alertas dos agentes ({alerts.length})</strong><button className="button" onClick={()=>dialog.current?.close()}>Voltar</button></header>
      <p>Os alertas permanecem até você marcar como visto. Em caso de entrega incerta, confira a conversa antes de enviar novamente.</p>
      {alerts.map(a=><article key={a.id}><strong>{a.test?'TESTE · ':''}{a.kind==='purchase'?'INTENÇÃO DE COMPRA':(a.kind==='delivery'||a.kind==='lookup')?'ENTREGA / CONEXÃO':a.kind==='quality'?'QUALIDADE / PUBLICAÇÃO':'INTERVENÇÃO HUMANA'} · {a.name}</strong><p>{a.reason}</p>{a.summary&&<p>“{a.summary}”</p>}<p>+{a.number} · {new Date(a.created*1000).toLocaleString('pt-BR')}</p>
      <footer><a href={'https://wa.me/'+a.number} target="_blank" rel="noreferrer">Abrir WhatsApp</a>{a.recoverable&&<button className="button button--primary" disabled={recover.isPending} onClick={()=>{if(confirm('Você conferiu o número correto, já fez contato autorizado pelo WhatsApp e deseja que o agente responda às próximas mensagens? Nenhuma mensagem antiga será reenviada.'))recover.mutate({alert:a,mode:'manual_contact'})}}>Devolver atendimento ao agente</button>}{a.recoverable_kind==='initial'&&<button className="button" disabled={recover.isPending} onClick={()=>{if(confirm('Confirma que não enviou a saudação manualmente e quer nova tentativa do agente?'))recover.mutate({alert:a,mode:'retry_initial'})}}>Tentar envio novamente</button>}<button className="button" disabled={ack.isPending} onClick={()=>ack.mutate(a)}>Marcar visto</button></footer></article>)}
      {recover.isError&&<p role="alert">{recover.error instanceof Error?recover.error.message:'Não foi possível retomar.'}</p>}
      {ack.isError&&<p role="alert">Não foi possível registrar. Tente novamente.</p>}
    </dialog>
  </>
}
