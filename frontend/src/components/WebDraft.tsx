import {useEffect,useRef,useState} from 'react'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {request} from '../lib/api'

type Draft={lead_key:string;number:string;name:string;body:string;owner:string;state:string}
type Snapshot={recentInitial?:{name:string;state:string;event?:string};nextAt?:number;globalPause?:boolean;usage?:{sent:number;reserved:number;limit:number};candidates?:number;waiting?:number;base?:string;localState?:string;triage?:string;available:boolean;enabled:boolean;connected:boolean;paused:boolean;hours:boolean;failed:boolean;active:boolean;item?:Draft}
function update(command:string,key=''){
  return request<Snapshot>('/whatsapp/local/web-draft',{method:'POST',body:JSON.stringify({command,key})})
}
export function WebDraft({office,onLocal}:{office:boolean;onLocal:()=>void}){
  const client=useQueryClient()
  const dialog=useRef<HTMLDialogElement>(null)
  const [later,defer]=useState('')
  const [notice,notify]=useState('')
  const queryKey=['web-draft']
  const {data:d,isError}=useQuery({queryKey,queryFn:()=>update('tick'),refetchInterval:q=>q.state.data?.available===false?false:5000,refetchIntervalInBackground:true,retry:false})
  const item=d?.item
  const review=item?.state==='review'
  const key=item?.lead_key||''
  const show=review&&d?.active&&d.connected&&!d.paused&&!!item?.owner&&later!==key
  const action=useMutation({
    mutationFn:async(command:string)=>{
      notify('')
      if(command==='approve'&&item){
        const result=await request<{opened:boolean}>('/whatsapp/local/approve-greeting',{method:'POST',body:JSON.stringify({...item,confirmed:true})})
        notify(item.name+' · Mensagem na fila do agente.'+(result.opened?'':' A aba não abriu. Confira o histórico antes de reenviar.'))
        defer(key)
        return {...d!,item:undefined}
      }
      return update(command,key)
    },
    onSuccess:next=>{
      client.setQueryData(queryKey,next)
      for(const k of ['queue','localWa','wa-local-signal']) void client.invalidateQueries({queryKey:[k]})
    }
  })
  useEffect(()=>{
    const el=dialog.current
    if(show&&el&&!el.open)el.showModal()
    if(!show&&el?.open)el.close()
  },[show,key,isError])
  useEffect(()=>{action.reset()},[key]) // clear errors from the previous contact
  if(isError)return <div className="web-draft" role="alert">Não foi possível consultar a fila do WhatsApp Web.</div>
  if(!d?.available||(!office&&!item&&!notice))return null
  const recent=d.recentInitial
  const initialLabels:Record<string,string>={queued:'Na fila',sending:'Enviando',sent:'Enviada',uncertain:'Envio incerto — confira o WhatsApp antes de reenviar',cancelled:'Cancelada'}
  const blocked=!d.connected||!item?.owner?'Conecte o WhatsApp local por QR em Conversas.':d.paused?'Retome a fila em Conversas → WhatsApp local · QR.':''
  const busy=action.isPending
  return <section className="web-draft" aria-label="Primeiro contato">
    <div aria-live="polite">
      <strong>{item?'WhatsApp · '+item.name:'Primeiro contato'}</strong>
      <span>{(!d.enabled?'Confirmações pausadas':!d.active?(d.globalPause?'Agência pausada':d.usage&&d.usage.sent+d.usage.reserved>=d.usage.limit?'Limite diário atingido':'Aguardando retomada'):!item?(d.waiting?d.waiting+' mensagens na fila local'+(d.nextAt&&d.nextAt*1000>Date.now()?' · próximo envio após '+new Date(d.nextAt*1000).toLocaleTimeString('pt-BR'):''):d.candidates?d.candidates+' empresas elegíveis · conferindo autorizações':d.triage||'Aguardando empresas qualificadas'):review?'Aguardando sua confirmação':'Envie no WhatsApp. Se o QR não detectar, confirme aqui.')}</span>
      {office&&recent&&<span>Último primeiro contato · {recent.name} · {recent.event==='local_unreachable'?'Número não localizado pelo conector':(initialLabels[recent.state]||recent.state)}</span>}
      {notice&&(!office||!recent)&&<span>{notice}</span>}
      {office&&<span>WhatsApp local · {!d.connected?({starting:'Iniciando',qr:'Leia o QR',error:'Falha na conexão',reconnecting:'Restaurando'}[d.localState as 'starting'|'qr'|'error'|'reconnecting']||'Desconectado'):d.paused?'Fila pausada — retome em Conversas':d.hours?'Conectado':'Conectado · fora do horário de envio'} · Base {d.base}</span>}
    </div>
    {office&&(!d.connected||d.paused)&&<button className="web-sent" onClick={onLocal}>{d.connected?'Abrir fila local':'Configurar WhatsApp local'}</button>}
    {item&&<>
      {review?<button className="web-sent" disabled={!d.active||busy||!!blocked} onClick={()=>defer('')}>Conferir empresa</button>:<>
        <button disabled={!d.active||busy} onClick={()=>action.mutate('retry')}>Reabrir</button>
        <button disabled={busy} onClick={()=>action.mutate('sent')}>Já enviei pelo Web</button>
      </>}
      <button disabled={busy} onClick={()=>action.mutate('skip')}>Pular</button>
    </>}
    <button disabled={busy} onClick={()=>action.mutate(d.enabled?'disable':'enable')}>{d.enabled?'Pausar confirmações':'Ativar confirmações'}</button>
    {!show&&action.error&&<span role="alert">{action.error.message}</span>}
    {review&&item&&<dialog className="closing-list greeting-check" ref={dialog} aria-labelledby="confirm-company" onCancel={e=>{e.preventDefault();defer(key)}}>
      <header>WhatsApp · Primeiro contato</header>
      <h2 id="confirm-company">{item.name}</h2>
      <p>Para +{item.number}{item.owner?' · De +'+item.owner:''}</p>
      <blockquote>{item.body}</blockquote>
      <strong>Você conhece esta empresa e ela já autorizou receber esta mensagem pelo WhatsApp?</strong>
      <p>{blocked||(!d.hours?'Fora do horário comercial. O agente enviará na próxima janela disponível.':'Ao confirmar, o agente abre a conversa e envia pela fila local, respeitando o intervalo entre contatos.')}</p>
      {action.error&&<p role="alert">{action.error.message}</p>}
      <footer>
        <button className="button" disabled={busy} onClick={()=>defer(key)}>Depois</button>
        <button className="button" disabled={busy} onClick={()=>action.mutate('skip')}>Não · Pular</button>
        {blocked?<button className="button" disabled={busy} onClick={()=>action.mutate('retry')}>Abrir manualmente</button>:
        <button className="button button--primary" disabled={busy||!d.active} onClick={()=>action.mutate('approve')}>{busy?'Aguarde…':'Sim, autorizou · Enviar'}</button>}
      </footer>
    </dialog>}
  </section>
}
