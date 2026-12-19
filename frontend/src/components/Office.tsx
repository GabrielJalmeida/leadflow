import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { SearchRegular, DataTrendingRegular, PeopleTeamRegular, SparkleRegular, ClipboardTaskList16Regular, DismissRegular } from '@fluentui/react-icons'
import { api, request, type OfficeData } from '../lib/api'
import { type View } from './NavRail'
import { OfficeScene, roles, type Role, type AgentState } from './OfficeScene'
import './office.css'

const AgencyRoom=lazy(()=>import('./AgencyRoom'))
type Navigate = (page:View)=>void
type Props = { onLocal:()=>void; onConnection:()=>void; onInbox:()=>void; onView:Navigate;  onMission:(id:string,filter?:string)=>void }
const icons = { director:PeopleTeamRegular,search:SearchRegular,analysis:DataTrendingRegular,sales:ClipboardTaskList16Regular,studio:SparkleRegular }
const describe = (m:OfficeData['missions'][number])=>[m.spec.segment, m.spec.city, m.spec.state].filter(Boolean).join(' · ')
const clock = (date:string)=>new Date(date).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})
const counts = (data:OfficeData) => {
  const sum = (key:'found'|'fresh'|'previews')=>data.missions.reduce((total,m)=>total+(key==='fresh'&&m.state!=='active'?0:m[key]),0)
  return {found:sum('found'),fresh:sum('fresh'),previews:sum('previews')}
}



function Modal({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const node=ref.current!;node.showModal();return ()=>node.close()},[])
  return <dialog className="office-modal" ref={ref} aria-label={title} onCancel={close}>
    <header><h2>{title}</h2><button className="icon-button" aria-label="Fechar" onClick={close}><DismissRegular/></button></header>
    {children}
  </dialog>
}

function team(data:OfficeData):Record<Role,AgentState> {
  const {missions,channel:w,working,warning,ready}=data
  const active=missions.filter(m=>m.state==='active')
  const running=active.find(m=>m.stage==='searching')
  const review=active.find(m=>m.stage==='assessing')
  const failed=active.find(m=>m.stage==='failed'||m.stage==='interrupted')
  const due=active.filter(m=>m.due).length
  const daily=active.filter(m=>m.spec.hour!==null).length
  const plans=active.filter(m=>m.spec.preview).length
  const providers=data.providers.filter(p=>p!=='gemini')
  const {fresh,previews}=counts(data)
  const busy=!!working && ready && !warning
  return {
    director:{busy,label:warning||!ready?'Verificar serviço':busy?'Coordenando':due?'Na fila':daily?'Monitorando':'Disponível',
      attention:!!warning||!ready,detail:warning || (!ready?'Serviço local indisponível':due?`${due} na fila de execução`:daily?`${daily} buscas recorrentes`:'Aguardando busca')},
    search:{busy:busy&&working==='search',label:running?'Pesquisa em curso':!providers.length?'Configurar':failed?'Revisar':due?'Na fila':'Disponível',
      attention:!providers.length||!!failed,detail:running?describe(running)+(running.progress?` · ${running.progress.candidates} candidatos`:''):failed?failed.note:providers.length?providers.map(p=>p==='brave'?'Brave':'Tavily').join(' e ')+' configurado':'Conecte Tavily ou Brave'},
    analysis:{busy:busy&&working==='analysis',label:review?working==='analysis'?'Avaliando':'Na fila':fresh?'Concluída':'Disponível',
      attention:false,detail:review?describe(review):fresh?`${fresh} candidatos em buscas ativas`:'Sem leads na fila'},
    sales:{busy:!!w.sending,label:w.sending?'Enviando':!w.configured?'Configurar':!w.enabled?'Desligado':w.attention?'Sua vez':w.queued?'Na fila':'Habilitado',
      attention:!!w.attention||!w.configured,detail:!w.configured?'WhatsApp sem credenciais':w.attention?`${w.attention} conversas para assumir`:w.queued?`${w.queued} respostas na fila`:w.enabled?'Verificar recepção no WhatsApp':'Respostas automáticas pausadas'},
    studio:{busy:busy&&working==='studio',label:working==='studio'?'Gerando':previews?'Sua vez':'Disponível',attention:!!previews,
      detail:previews?`${previews} prévias para revisar`:plans?'Aguardando interesse real':'Sem produção na fila'},
  }
}

export function Office({onView,onMission,onInbox,onConnection,onLocal}:Props) {
  const signal=useQuery({queryKey:['wa-local-signal'],queryFn:()=>request<{state:string,paused:boolean,queued:number,sending:number,closed:number,payments:number,hours:boolean,human:number,limited:boolean,preview_build?:number,preview_wait?:number,preview_error?:number,quality_review?:number,quality_blocked?:number,quality_approved?:number}>('/whatsapp/local/signal'),refetchInterval:5000}).data
  const cache=useQueryClient()
  const [selected,pick]=useState<Role>()
  const [list,setList]=useState(()=>{try{return localStorage.getItem('lf.office.view')==='list'}catch{return false}})
  function layout(next:boolean){
    setList(next)
    expand(false)
    try{localStorage.setItem('lf.office.view',next?'list':'map')}catch{/* Temporary session */}
  }
  const [three,setThree]=useState(()=>{try{return localStorage.getItem('lf.room')!=='2d'}catch{return true}})
  const [unavailable,setUnavailable]=useState(false)
  const fallback=useCallback(()=>{setUnavailable(true);setThree(false)},[])
  function chooseRoom(use3D:boolean){
    layout(false)
    setThree(use3D)
    try{localStorage.setItem('lf.room',use3D?'3d':'2d')}catch{/* Optional */}
  }
  const [wide,expand]=useState(false)
  const [motion,animate]=useState(true)
  const query=useQuery({queryKey:['agency','office'],queryFn:api.office,refetchInterval:2500,retry:1})
  const control=useMutation({mutationFn:api.control,onSuccess:()=>void cache.invalidateQueries({queryKey:['agency']})})
  function create(){onView('agency')}
  const data=query.isError?undefined:query.data
  const agents=data?team(data):null
  if(agents && signal && signal.state!=='ready'){
    agents.sales={...agents.sales,detail:'API Meta · '+agents.sales.detail+' | QR local · '+(signal.state==='qr'?'aguardando leitura':signal.state==='starting'?'iniciando':'indisponível'),label:'Meta · '+agents.sales.label,attention:true}
  }
  if(agents && signal?.state==='ready'){
    const reason=signal.paused?'Fila local pausada':signal.sending?'Enviando proposta ou resposta':!signal.queued?'Aguardando pedidos de clientes':!signal.hours?'Fora do horário comercial':signal.limited?'Limite de primeiros contatos atingido':'Aguardando intervalo de envio'
    agents.sales={busy:!!signal.sending,attention:!!(signal.payments||signal.human||signal.paused),
      label:signal.payments?'Pagamento':signal.human?'Atendimento':signal.paused?'Pausado':signal.sending?'Enviando':'Monitorando',
      detail:signal.payments?signal.payments+' aguardando pagamento':signal.human?signal.human+' conversas transferidas':reason}
  }
  if(agents && signal && (signal.preview_build||signal.preview_wait||signal.preview_error)){
    const running=Boolean(signal.preview_build||signal.preview_wait)
    agents.studio={busy:running&&!signal.paused&&signal.state==='ready',attention:!!signal.preview_error,
      label:signal.paused&&running?'Pausado':signal.preview_build?'Gerando prévia':signal.preview_wait?'Verificando link':'Verificar Netlify',
      detail:signal.preview_build?signal.preview_build+' prévias na fila':signal.preview_wait?signal.preview_wait+' links em verificação':signal.preview_error+' links sem confirmação · envio bloqueado'}
  }
  const busy=roles.filter(r=>agents?.[r.id].busy).map(r=>r.id)
  const missions=data?.missions||[]
  const current=missions.find(m=>m.state==='active'&&['searching','assessing'].includes(m.stage||'')) || missions.find(m=>m.state!=='ended')
  const totals=data?counts(data):null
  const role=roles.find(r=>r.id===selected)
  const w=data?.channel
  const decisions=missions.filter(m=>m.pending || m.note)
  const focus=(selected==='analysis'?missions.find(m=>m.state==='active'&&m.fresh):selected==='studio'?missions.find(m=>m.previews):selected==='search'?missions.find(m=>m.stage==='failed'||m.stage==='interrupted'):current) || current
  const instructions={
    director:'Organiza as buscas por horário e executa uma pesquisa por vez. O computador precisa estar ligado com o LeadFlow aberto.',
    search:'Pesquisa o segmento e a cidade da busca. Usa o provedor escolhido, exclui empresas conhecidas e respeita a cota do ciclo.',
    analysis:'A triagem encaminha os qualificados à fila. Para o envio, o comercial verifica se a empresa autorizou a conversa.',
    sales:'Atende conversas vinculadas, responde dúvidas e acompanha automaticamente o interesse com um lembrete. Assuma quando o cliente confirmar a contratação.',
    studio:'Produz a página solicitada, passa pelo veto de qualidade e publica o arquivo aprovado. Envia juntos a captura e o link HTTPS verificado. O fechamento fica com você.',
  }
  return <div className={'office-home'+(motion?'':' still')}>
    <main>
      <header className="office-heading">
        <div><h1>Escritório</h1>
          <p><i className={data?.ready&&!data.warning?'led live':'led'}/>{query.isError?'Sem conexão local':!data?'Consultando equipe…':!data.ready||data.warning?'Verifique o serviço local':`${busy.length} de 5 em atividade`}</p>
        </div>
        <div className="desk-actions">
          <div className="desk-switch" role="group" aria-label="Visualização da equipe">
            <button disabled={unavailable} title={unavailable?'WebGL 2 indisponível neste navegador':'Escritório interativo'} aria-pressed={!list&&three} onClick={()=>chooseRoom(true)}>Sala 3D</button>
            <button aria-pressed={!list&&!three} onClick={()=>chooseRoom(false)}><svg viewBox="0 0 20 20"><path d="M10 2 18 6 10 10 2 6Z M2 6v8l8 4 8-4V6M10 10v8"/></svg>Sala 2D</button>
            <button aria-pressed={list} onClick={()=>layout(true)}><svg viewBox="0 0 20 20"><path d="M2 5h2m3 0h11M2 10h2m3 0h11M2 15h2m3 0h11"/></svg>Lista</button>
          </div>
          <button className="button" onClick={()=>onView('queue')}>Abrir fila</button>
          <button className="office-primary" onClick={create}>＋ Planejar busca</button>
        </div>
      </header>
      {(query.error||data?.warning||control.error)&&<div className="office-alert" role="alert">{query.error?.message||data?.warning||control.error?.message} <button onClick={()=>{control.reset();void query.refetch()}}>Atualizar</button></div>}
      <div className={'office-layout'+(wide?' wide':'')+(list?' as-list':'')}>
        {!list && <section className="office-world" aria-label="Escritório isométrico">
          <div className="office-tools">
            <button onClick={()=>animate(!motion)} aria-pressed={!motion}>{motion?'Pausar animação':'Animar'}</button>
            <button onClick={()=>expand(!wide)} aria-pressed={wide}>{wide?'Reduzir':'Ampliar'}</button>
          </div>
          {three?<Suspense fallback={<div className="lf3-frame lf3-loading">Preparando escritório 3D…</div>}>
            <AgencyRoom agents={agents} selected={selected} motion={motion} pick={pick} fallback={fallback}/>
          </Suspense>:<OfficeScene attention={roles.filter(r=>agents?.[r.id].attention).map(r=>r.id).join(' ')} busy={busy.join(' ')} selected={selected} pick={pick}/>}
          <div className="office-key"><span><i className="led live"/>Em execução</span><span><i className="led wait"/>Atenção</span><span><i className="led"/>Em espera</span></div>
        </section>}
        <aside className="office-panel team-panel">
          <div className="office-row"><h2>Equipe</h2><small>{data?'Atualizado '+clock(data.observed):'Sem dados'}</small></div>
          {roles.map(r=>{
            const Icon=icons[r.id], state=agents?.[r.id]
            return <button key={r.id} className="team-row" onClick={()=>pick(r.id)} style={{'--station':r.color} as CSSProperties}>
              <span className="agent-icon"><Icon/></span>
              <span><b>{r.name}</b><small>{state?.detail||'Aguardando dados'}</small></span>
              <span className="role-state"><i className={'led '+(state?.busy?'live':state?.attention?'wait':'')}/>{state?.label||'—'}</span>
            </button>
          })}
          <button className="team-row" onClick={onLocal} style={{'--station':'#e9bb63'} as CSSProperties}>
            <span className="agent-icon"><SparkleRegular/></span>
            <span><b>Qualidade</b><small>{signal?.quality_blocked?signal.quality_blocked+' prévias bloqueadas':signal?.quality_review?signal.quality_review+' em revisão visual':signal?.quality_approved?signal.quality_approved+' aprovadas · entrega pendente':'Veto independente · imagem + link'}</small></span>
            <span className="role-state"><i className={'led '+(signal?.quality_blocked?'wait':signal?.quality_review?'live':'')}/>{signal?.quality_blocked?'Atenção':signal?.quality_review?'Auditando':'Disponível'}</span>
          </button>
          <button className="office-link" onClick={onConnection}>{w?.configured?'Verificar WhatsApp':'Conectar WhatsApp'}</button>
          <button className="office-link" onClick={onLocal}>WhatsApp local · {signal?.state==='error'?'Falha · revisar':signal?.state==='ready'?(signal.paused?'Pausado':'Ativo'):'QR'}</button>
          <button className="office-link" onClick={()=>onView('installation')}>Configurar provedores →</button>
        </aside>
      </div>
      <div className="office-stats">
        {([['Buscas',data?missions.length:'—',()=>onView('agency')],['Leads encontrados',totals?.found??'—',()=>onView('agency')],
          ['Candidatos',totals?.fresh??'—',()=>onMission(missions.find(m=>m.state==='active'&&m.fresh)?.id||'','review')],
          ['Conversas pendentes',w?.attention??'—',onInbox],
          ['Prévias em revisão',totals?.previews??'—',()=>onMission(missions.find(m=>m.previews)?.id||'','pending')]] as const).map(([label,value,action])=>
          <button key={label} onClick={action}><small>{label}</small><strong>{value}</strong></button>)}
      </div>
      {!!signal?.payments && <button className="office-link" onClick={onLocal}>Pagamentos a conferir ({signal.payments})</button>}
      {(decisions.length>0 || !!w?.attention) && <section className="office-panel office-decisions">
        <h2>Sua atenção</h2>
        {!!w?.attention && <button className="office-link" onClick={onInbox}>Assumir conversas no WhatsApp ({w.attention})</button>}
        {decisions.map(m=><div key={m.id}>
          <b>{describe(m)}</b>
          {m.state==='active' && !!m.fresh && <button className="office-link" onClick={()=>onMission(m.id,'review')}>Ver candidatos ({m.fresh})</button>}
          {!!m.pending && <button className="office-link" onClick={()=>onMission(m.id,'pending')}>Resolver pendências ({m.pending})</button>}
          {!!m.note && <button className="office-link" onClick={()=>onMission(m.id,'all')}>Verificar ciclo</button>}
        </div>)}
      </section>}
      <div className="office-lower">
        <section className="office-panel">
          <div className="office-row"><h2>Buscas recentes</h2><button className="office-link" onClick={()=>onView('agency')}>Ver todas →</button></div>
          {!missions.length && <p>{!data?'Sem dados disponíveis.':'Crie uma busca para iniciar ou agendar uma busca.'}</p>}
          {missions.slice(0,5).map(m=><div className="mission-row" key={m.id}>
            <button onClick={()=>onMission(m.id)}><b>{describe(m)}</b><small>{m.state==='ended'?'Encerrada':m.state==='paused'?'Pausada':m.stage==='searching'?'Pesquisando':m.stage==='assessing'?'Avaliando':m.note?'Verificar ciclo':m.due?'Na fila':m.spec.hour!=null?`Programada às ${m.spec.hour}h`:'Busca única'} · {m.found} leads · Meta de {m.spec.target} por ciclo</small></button>
            {m.state!=='ended'&&<button className="office-link" disabled={control.isPending} onClick={()=>control.mutate({id:m.id,action:m.state==='paused'?'resume':'pause'})}>{m.state==='paused'?'Retomar':'Pausar'}</button>}
          </div>)}
          {!!missions.length && <small>Pausar uma busca mantém o atendimento do WhatsApp independente.</small>}
        </section>
        <section className="office-panel">
          <h2>Atividade recente</h2>
          {!data?.feed.length && <p>Nenhuma atividade registrada.</p>}
          {data?.feed.map((e,index)=><div className="event-row" key={index}><time title={new Date(e.at_time).toLocaleString('pt-BR')}>{clock(e.at_time)}</time>
            <i className="led" style={{background:roles.find(r=>r.id===e.role)?.color}}/><span>{e.label} · {e.subject}</span></div>)}
        </section>
      </div>
    </main>
    {role && selected && <Modal title={role.name} close={()=>pick(undefined)}>
      <div className="role-info">
        <b>{agents?.[selected].label} · {agents?.[selected].detail||'Sem dados'}</b>
        <p>{instructions[selected]}</p>
        {selected==='sales' && w && <p>{w.offer?'Oferta salva':'Oferta pendente'} · {w.ai?`Gemini · ${w.calls}/${w.limit} chamadas hoje (UTC)`:'Regras locais'} · {w.queued} na fila</p>}
        {focus && selected!=='sales' && <><h3>{describe(focus)}</h3>
          <p>Meta de {focus.spec.target} por ciclo · {focus.spec.provider} · até {focus.spec.calls} buscas · {focus.spec.ai?'com Gemini':'sem Gemini'} · {focus.spec.preview?'prévia automática':'prévia manual'}</p>
          {focus.note && <p>{focus.note}</p>}</>}
        <div className="agency-line">
          {selected==='sales'?<button className="office-primary" onClick={onConnection}>Atendimento e oferta</button>:
            <button className="office-primary" onClick={()=>focus?onMission(focus.id,selected==='analysis'?'review':selected==='studio'?'pending':'all'):onView('agency')}>{focus?'Abrir busca':'Ver buscas'}</button>}
          {selected==='search'&&<button className="button" onClick={()=>onView('installation')}>Provedores</button>}
          {selected==='sales'&&<button className="button" onClick={()=>onView('settings')}>Saudação</button>}
          {(selected==='sales'||selected==='studio')&&<button className="button" onClick={()=>onView('projects')}>Clientes e projetos</button>}
          {selected==='studio'&&<button className="button" onClick={()=>onView('today')}>Toda a produção</button>}
          {selected==='director'&&<button className="button" onClick={()=>{pick(undefined);create()}}>Planejar busca</button>}
        </div>
      </div>
    </Modal>}
  </div>
}
