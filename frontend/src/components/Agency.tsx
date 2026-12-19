import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, request, type Budget, type Mission } from '../lib/api'
import type { LeadCard, ProviderCatalog } from '../lib/types'
import type { InspectorSection } from './CommercialWorklists'
import type { View } from './NavRail'
import { LeadContactChannels } from './LeadContactChannels'

type Props = {
  focus?: {id:string;filter:string}
  onOpen: (lead: LeadCard, section?: InspectorSection) => void
  onRun: (id: number) => void
  onView: (view: View) => void
  providers?: ProviderCatalog
}
const blank = {segment:'',city:'',state:'',auto_queue:true,min_score:0,target:10,calls:40,ai:false,instagram:false,no_site:true,preview:false}
const example = 'Buscar 15 confeitarias em Praia Grande/SP, priorizar Instagram e sem site'
const stages: Record<string,string> = {
  searching:'Pesquisando', assessing:'Avaliando empresas', done:'Pesquisa concluída',
  interrupted:'Interrompida', failed:'Precisa de atenção',
}
function title(status:string, run?:string|null) {
  if (status==='done' && run==='cancelled') return 'Busca cancelada · resultados preservados'
  if (status==='done' && run?.startsWith('partial')) return 'Resultado parcial'
  return stages[status] || 'Na fila'
}
export function NewMission({providers,onLaunch,onSetup,busy}:{providers?:ProviderCatalog;onLaunch:(spec:Mission)=>void;onSetup:()=>void;busy:boolean}) {
  const [form,set] = useState(blank)
  const [aiChoice,chooseAI]=useState<boolean>()
  const [command,write] = useState('')
  const [hint,help] = useState('')
  const [days,setDays]=useState([0,1,2,3,4,5,6])
  const [offset,setOffset]=useState('')
  const [hour,schedule] = useState('')
  const [choice,choose] = useState('')
  const available = (slug:string) => providers?.items.some(p=>p.slug===slug && p.configured)
  const provider = choice || (available('brave') && !available('tavily') ? 'brave' : 'tavily')
  const investigate=aiChoice ?? !!(form.auto_queue && available('gemini'))
  const [interpreting,setInterpreting]=useState(false)
  const [dialog,setDialog]=useState<{question:string;answer:string}[]>([])
  async function parse() {
    if(!command.trim() || interpreting) return
    setInterpreting(true)
    help('')
    const question=command
    try {
      const {segment,city,state,target,instagram,no_site}=form
      const r=await request<{draft:{segment:string;city:string;state:string;target:number;instagram:boolean;no_site:boolean};reply:string;source:string}>('/autopilot/agency/interpret',{method:'POST',body:JSON.stringify({message:question,draft:{segment,city,state,target,instagram,no_site}})})
      set(old=>({...old,...r.draft}))
      setDialog(old=>[...old.slice(-4),{question,answer:r.reply+' · '+(r.source==='gemini'?'Gemini':'Interpretação local')}])
      write('')
    } catch(e) {help(e instanceof Error?e.message:'Não foi possível interpretar.')}
    finally {setInterpreting(false)}
  }
  return <form className="agency-card" onSubmit={e=>{
    e.preventDefault()
    if(form.auto_queue && !investigate && !window.confirm('A investigação com Gemini está desligada. Empresas sem identidade confirmada ficarão fora da fila. Iniciar mesmo assim?'))return
    onLaunch({...form,ai:investigate,id:crypto.randomUUID().replaceAll('-',''),provider,days:hour===""?[0,1,2,3,4,5,6]:days,offset:offset===""?null:Number(offset),hour:hour===''?null:Number(hour)})
  }}>
    <h3>Qual é a meta da equipe?</h3>
    {dialog.map((turn,i)=><div key={i} className="agency-card"><p><strong>Você:</strong> {turn.question}</p><p><strong>Agente:</strong> {turn.answer}</p></div>)}
    <div className="agency-line">
      <input className="agency-command" aria-label="Comando rápido opcional" placeholder={example} value={command} maxLength={1000} disabled={interpreting}
        onChange={e=>{write(e.target.value);help('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();parse()}}}/>
      <button type="button" className="button" onClick={()=>void parse()} disabled={interpreting||!command.trim()}>{interpreting?"Interpretando…":"Preencher pelo comando"}</button>
    </div>
    {hint && <p role="status">{hint}</p>}
    <div className="agency-fields">
      <label>Segmento<input required maxLength={120} value={form.segment} placeholder="Confeitarias" onChange={e=>set({...form,segment:e.target.value})}/></label>
      <label>Cidade<input required maxLength={120} value={form.city} placeholder="Praia Grande" onChange={e=>set({...form,city:e.target.value})}/></label>
      <label>UF<input maxLength={2} pattern="[A-Z]{2}" value={form.state} placeholder="SP" onChange={e=>set({...form,state:e.target.value.toUpperCase()})}/></label>
      <label>{form.auto_queue&&form.no_site?"Meta de qualificados":"Meta de leads"}<input required type="number" min={1} max={100} value={form.target||''} onChange={e=>set({...form,target:+e.target.value})}/></label>
    </div>
    <div className="agency-grid">
      <label>Frequência<select value={hour} onChange={e=>schedule(e.target.value)}><option value="">Uma vez, agora</option>
        {Array.from({length:24},(_,i)=><option key={i} value={i}>Recorrente · {String(i).padStart(2,'0')}h às {String(i).padStart(2,'0')}h59</option>)}</select></label>
      <label>Busca<select value={provider} onChange={e=>choose(e.target.value)}><option value="tavily">Tavily</option><option value="brave">Brave</option></select></label>
      <label>Limite de buscas por ciclo<input type="number" required min={1} max={50} value={form.calls||''} onChange={e=>set({...form,calls:+e.target.value})}/></label>
    </div>
    <div className="agency-line">
      {([['instagram','Priorizar Instagram'],['no_site','Exigir evidência de site ausente para a fila'],['ai','Investigar com Gemini'],['preview','Criar rascunho de site após interesse real']] as const).map(([key,label])=>
        <label className="agency-option" key={key}><input type="checkbox" checked={key==='ai'?investigate:form[key]} onChange={e=>key==='ai'?chooseAI(e.target.checked):set({...form,[key]:e.target.checked})}/>{label}</label>)}
    </div>
    <div className="agency-line">
      <label className="agency-option"><input type="checkbox" checked={form.auto_queue} onChange={e=>set({...form,auto_queue:e.target.checked})}/>Colocar qualificados na fila</label>
      {form.auto_queue&&<label>Nota comercial mínima<input type="number" min={0} max={100} required value={form.min_score} onChange={e=>set({...form,min_score:+e.target.value})}/></label>}
    </div>
    {form.auto_queue&&form.no_site&&<p>O agente pode pesquisar até {Math.min(100,form.target*3)} empresas para tentar alcançar {form.target} qualificados, sem ultrapassar a cota. Para maior cobertura, use até 50 buscas por ciclo. A meta não é garantia de resultado.</p>}
    {form.auto_queue && <p>{investigate?'Investigação ativa · orçamento de IA proporcional ao limite de buscas.':'Sem investigação, empresas sem evidência de identidade ou de site ausente podem ficar fora da fila.'}</p>}
    {hour!=='' && <div className="agency-line">
      <label>Fuso<select value={offset} onChange={e=>setOffset(e.target.value)}><option value="">Computador</option>
        {[-2,-3,-4,-5,0].map(n=><option key={n} value={n}>UTC{n||'+0'}</option>)}</select></label>
      {['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map((day,i)=><label className="agency-option" key={i}><input type="checkbox" checked={days.includes(i)} onChange={e=>setDays(e.target.checked?[...days,i]:days.filter(d=>d!==i))}/>{day}</label>)}
      {!days.length && <span role="alert">Escolha pelo menos um dia.</span>}
    </div>}
    <p>Por ciclo, até {form.calls} buscas{form.auto_queue&&form.no_site?'':', 3 auditorias de site'}{investigate?' e até '+Math.max(10,Math.floor(form.calls/2)+(form.calls>20?Math.min(8,Math.floor(form.calls/5)):0))+' chamadas de IA':''}. Os provedores podem cobrar pelo uso. {hour!=='' && 'Sem reposição de períodos perdidos.'} A triagem é automática. No canal local ativo, um pedido do cliente elegível gera a proposta sem revisão do operador. {form.preview && 'A prévia é um modelo local para sua revisão. Nenhum site será publicado.'}</p>
    {providers && !available(provider) && <div><button className="button" type="button" onClick={onSetup}>Configurar {provider==='brave'?'Brave':'Tavily'}</button></div>}
    <div><button type="submit" disabled={!providers||busy||(hour!==""&&!days.length)||!form.city.trim()||!form.segment.trim()} className="button button--primary">{busy?'Salvando…':hour===''?'Iniciar busca':'Agendar busca'}</button></div>
  </form>
}

export function Agency({focus,onOpen,onRun,onView,providers}:Props) {
  const qc = useQueryClient()
  const [id,select] = useState(focus?.id || '')
  const [creating,show] = useState(false)
  const [filter,filterBy] = useState(focus?.filter || 'all')
  const [page,go] = useState(0)
  const board = useQuery({queryKey:['agency','missions'],queryFn:api.missions,refetchInterval:2500})
  const list = board.data?.items || []
  const current = list.find(i=>i.spec.id===id) || list[0]
  const spec = current?.spec
  const latest = current?.cycles[0]
  const query = useQuery({queryKey:['agency','leads',spec?.id,latest?.state],queryFn:()=>api.candidates(spec.id),enabled:!!spec,refetchInterval:6500})
  const wa = useQuery({queryKey:['whatsapp-settings'],queryFn:api.whatsAppSettings,refetchInterval:15000})
  const items = query.data?.items || []
  const refresh = () => { for(const k of ['agency','prospecting-runs','leads']) void qc.invalidateQueries({queryKey:[k]}) }
  function choose(key:string) { select(key); go(0); filterBy('all') }
  const launch = useMutation({mutationFn:api.launch,onSuccess:r=>{choose(r.id);show(false);refresh()}})
  const control = useMutation({mutationFn:api.control,onSuccess:refresh})
  const fresh = items.filter(i=>i.draft!==null)
  const pending = items.filter(i=>i.notice || i.preview_error || i.production==='in_review' || i.payment_state==='awaiting_payment' || i.contact_state==='approved')
  const visible = filter==='review'?fresh:filter==='pending'?pending:items
  const start = Math.min(page, Math.max(0, Math.ceil(visible.length/10)-1))*10
  const error = board.error || query.error || launch.error || control.error
  const ended = current?.state==='ended'
  const paused = current?.state==='paused'
  const status = ended?'Encerrada':paused?'Pausada':latest?title(latest.state,latest.run_status):spec?.hour!=null?'Agendada':'Na fila'
  return <section className="results-surface agency">
    <header className="agency-line"><div><p className="eyebrow">LeadFlow · operação local</p><h2>Buscas</h2></div>
      <button className="button" onClick={()=>onView('discover')}>Busca manual</button>
      {spec && <button className="button button--primary" onClick={()=>{show(!creating);launch.reset()}}>{creating?'Fechar formulário':'+ Nova busca'}</button>}
    </header>
    {board.data && <MissionBudget info={board.data.budget} refresh={refresh}/>}
    {board.isPending && <p>Carregando buscas…</p>}
    {(error || board.data?.warning) && <p role="alert">{error?.message || board.data?.warning}</p>}
    {(creating || board.isSuccess && !spec) && <NewMission providers={providers} busy={launch.isPending} onLaunch={launch.mutate} onSetup={()=>onView('installation')}/>}
    {spec && <>
      <div className="agency-card">
        <div className="agency-line">
          <select aria-label="Escolher busca" value={spec.id} onChange={e=>choose(e.target.value)}>
            {list.map(m=><option key={m.spec.id} value={m.spec.id}>{m.spec.segment} · {m.spec.city} {m.spec.state} {m.state==='ended'?'· encerrada':m.state==='paused'?'· pausada':''}</option>)}
          </select>
          <strong role="status">{status}</strong>
          {!ended && <><button disabled={control.isPending} className="button" onClick={()=>control.mutate({id:spec.id,action:paused?'resume':'pause'})}>{paused?'Retomar busca':'Pausar busca'}</button>
            <button disabled={control.isPending} className="button" onClick={()=>{if(confirm('Encerrar buscas e prévias desta busca? Dados preservados. O WhatsApp é controlado separadamente.'))control.mutate({id:spec.id,action:'end'})}}>Encerrar</button></>}
        </div>
        <p>{spec.hour==null?'Busca única':`${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].filter((_,i)=>!spec.days||spec.days.includes(i)).join(', ')} · ${spec.hour}h a ${spec.hour}h59 · ${spec.offset==null?'hora local':'UTC'+spec.offset}`} · {spec.provider} · até {spec.calls} buscas por ciclo · {spec.ai?'Gemini':'sem IA na busca'} · {spec.preview?'prévia automática após interesse':'produção manual'}</p>
        {spec.hour!=null && !ended && <div className="agency-line">
          <span>{paused?'Pausada':'Próxima execução · '+current.calendar.next} · {current.calendar.missed} janelas sem ciclo nos últimos 7 dias, incluindo pausas</span>
          {!paused && <button className="button" disabled={control.isPending||current.calendar.due} onClick={()=>{if(confirm('Usar o ciclo de hoje agora? A busca consome a cota do provedor e não será repetida hoje.'))control.mutate({id:spec.id,action:'now'})}}>Executar hoje</button>}
        </div>}
        <p>Deixe o LeadFlow aberto. Pausar interrompe a pesquisa e suspende novas prévias. Para repetir uma busca única já iniciada, encerre e crie outra busca. O atendimento tem pausa própria em WhatsApp.</p>
        {latest?.note && <p role="alert">{latest.note}</p>}
        <div className="agency-grid">
          <article><small>Pesquisa · último ciclo</small><strong>{latest?.progress ? latest.progress.candidates+' candidatos' : (latest?.total||0)+' empresas pesquisadas'}</strong>
            {latest?.run_id && <button className="button" onClick={()=>onRun(latest.run_id!)}>Ver evidências</button>}</article>
          <article><small>Analista · busca</small><strong>{spec.auto_queue && latest?.state==='done' && latest.queued_total!=null ? latest.queued_total+'/'+spec.target+' encaminhados no ciclo' : fresh.length+' com sugestão'}</strong><button className="button" onClick={()=>{filterBy('review');go(0)}}>Ver candidatos</button></article>
          <article><small>Produção · busca</small><strong>{items.filter(i=>i.production==='in_review').length} em revisão</strong><button className="button" onClick={()=>{filterBy('pending');go(0)}}>Ver pendências</button></article>
        </div>
        {!!current.cycles.length && <details><summary>Histórico dos últimos ciclos</summary>{current.cycles.map(c=><div className="agency-line" key={c.id}>
          <span>{new Date(c.started_at).toLocaleString('pt-BR')} · {title(c.state,c.run_status)} · {c.total} pesquisados{spec.auto_queue&&c.queued_total!=null?' · '+c.queued_total+' encaminhados':''} · {c.usage.search_calls??'—'} buscas · {c.usage.llm_calls??'—'} IA{c.cost!=null?' · estimativa '+(c.cost/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):''}{c.finished_at?' · '+Math.max(0,Math.round((Date.parse(c.finished_at)-Date.parse(c.started_at))/1000))+' s até concluir':''}</span>
          {c.run_id && <button className="button" onClick={()=>onRun(c.run_id!)}>Abrir pesquisa</button>}
        </div>)}</details>}
      </div>
      <div className="agency-card">
        <div className="agency-line"><h3>Oportunidades ativas</h3>
          {([['all','Todas',items.length],['review','Primeiro contato',fresh.length],['pending','Sua atenção',pending.length]] as const).map(([value,label,n])=>
            <button key={value} className="button" aria-pressed={filter===value} onClick={()=>{filterBy(value);go(0)}}>{label} · {n}</button>)}
        </div>
        {!visible.length && <p>{query.isPending?'Atualizando…':'Nenhuma oportunidade nesta seleção. Leads descartados e entregas concluídas ficam fora desta lista.'}</p>}
        {visible.slice(start,start+10).map(i=><article key={i.lead.lead_key}>
          <div className="agency-line"><strong>{i.lead.name}</strong><span>{i.score}/100 · {i.explanation}</span></div>
          <LeadContactChannels lead={i.lead}/>
          <p>{i.lead.website.url || (i.lead.website.status==='not_found'?'Site não localizado · conferir':'Site a verificar')}</p>
          {i.draft && <details><summary>Mensagem sugerida</summary><p>{i.draft}</p></details>}
          <div className="agency-line">
            {i.notice && <strong>{i.notice}</strong>}{i.preview_error && <span>{i.preview_error}</span>}
            {i.production && <button className="button" onClick={()=>onOpen(i.lead,'production-real')}>{i.production==='in_review'?'Revisar prévia':'Ver produção'}</button>}
            {i.draft!==null ? <button className="button button--primary" onClick={()=>onOpen(i.lead,'review')}>Ver dados</button> :
              <button className="button" onClick={()=>onOpen(i.lead,'operations')}>{i.payment_state==='awaiting_payment'?'Conferir pagamento':i.contact_state==='approved'?'Confirmar envio':'Ver negociação'}</button>}
            <button className="button" onClick={()=>onOpen(i.lead)}>Detalhes</button>
          </div>
        </article>)}
        {visible.length>10 && <div className="agency-line"><button className="button" disabled={!start} onClick={()=>go(start/10-1)}>Anterior</button>{start+1}–{Math.min(start+10,visible.length)} de {visible.length}<button className="button" disabled={start+10>=visible.length} onClick={()=>go(start/10+1)}>Próxima</button></div>}
      </div>
    </>}
    <div className="agency-line agency-card"><div><h3>Atendimento pelo WhatsApp</h3><p>{wa.isError?'Status indisponível':!wa.data?'Consultando…':!wa.data.configured?'Conexão pendente. Você pode registrar respostas em Hoje.':wa.data.enabled?'Habilitado para conversas vinculadas. Confira a recepção na conexão.':'Credenciais salvas · atendimento desligado'}</p></div>
      <button className="button" onClick={()=>onView('whatsapp')}>Abrir WhatsApp</button><button className="button" onClick={()=>onView('today')}>Hoje</button>
    </div>
  </section>
}

function MissionBudget({info,refresh}:{info:Budget;refresh:()=>void}){
  const save=useMutation({mutationFn:(body:Budget['policy'])=>request<Budget>('/autopilot/mission-policy',{method:'PUT',body:JSON.stringify(body)}),onSuccess:refresh})
  return <details className="agency-card"><summary>Consumo das buscas · {info.used.tavily+info.used.brave} buscas e {info.used.gemini} chamadas de IA reservadas hoje</summary>
    <form onChange={()=>save.reset()} onSubmit={e=>{
      e.preventDefault()
      const fields=new FormData(e.currentTarget)
      const policy:Budget['policy']={}
      for(const [key,value] of fields.entries())policy[key]=value===''?null:Number(value)
      save.mutate(policy)
    }}>
      <p>Limites compartilhados pelas buscas por dia UTC. O coordenador reserva o máximo do ciclo antes de começar. A cota não volta após cancelamento ou uso parcial. Uma reserva recusada encerra o ciclo sem pesquisa.</p>
      {['tavily','brave','gemini'].map(name=><div className="agency-line" key={name}>
        <strong>{name} · {info.used[name]} reservadas</strong>
        <label>Limite diário<input type="number" name={name} min="0" max="100000" defaultValue={info.policy[name]??''} placeholder="Sem teto diário"/></label>
        <label>Centavos por chamada<input type="number" name={name+'_rate'} min="0" max="100000" required defaultValue={info.policy[name+'_rate']??0}/></label>
      </div>)}
      <p>Zero no limite bloqueia o provedor. Zero no preço desativa a estimativa. Os valores não incluem uso manual ou WhatsApp.</p>
      <button className="button" disabled={save.isPending}>Salvar limites</button>
      {save.isSuccess&&<span role="status"> Limites salvos.</span>}
      {save.error&&<p role="alert">{save.error.message}</p>}
    </form>
  </details>
}
