import {useState} from 'react'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {api,request} from '../lib/api'
import type {LeadCard} from '../lib/types'
import type {InspectorSection} from './CommercialWorklists'
import type {View} from './NavRail'
import './projects.css'

const base='/autopilot/projects'
const path=(id:string)=>base+'/client/'+encodeURIComponent(id)
const money=(n:number)=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const date=(value:string)=>new Date(value).toLocaleString('pt-BR')
const fields={goal:'Objetivo do site',audience:'Público',services:'Serviços e produtos',objections:'Objeções e pendências',materials:'Materiais autorizados e origem',concept:'Conceito visual'}
const terms={title:'Nome do serviço',terms:'Escopo, inclusões e exclusões',price:'Preço inicial e recorrência',deadline:'Prazo e condições',questions:'Perguntas frequentes e limites',tone:'Tom de voz e exemplos'}
type Offer=Record<keyof typeof terms,string>&{contextual:boolean;revision:number}
type Brief=Record<keyof typeof fields,string>&{offer:number;approved:boolean;monthly:number;due:number;start:string;allowance:number|null;revision:number}
type Client={key:string;name:string;contact:string;payment:string;notice:string|null;received:number;cost:number;initial:number;overdue:string[];deployed:boolean}
type Portfolio={clients:Client[];month:string;active:boolean;catalog:Offer|null;channel:string;versions:{id:number;title:string;created_at:string}[]}
type Detail={pages:{version:number;decision:string|null;sha256:string;fields:Record<string,string>}[];job:{id:string;revision:number;state:string}|null;lead:LeadCard;brief:Brief;hints:Partial<Record<keyof typeof fields,{source:number;date:string;value:string}>>;offer:Offer|null
  history:{at:string;body:Brief}[];used:number;entries:{id:number;amount:number;kind:string;month:string;reference:string}[]
  deployments:{id:number;artifact_version:number;url:string;created_at:string}[];events:{id:number;kind:string;created_at:string;data:{text?:string;note?:string;historical?:boolean;offer_version?:number}}[]}
type Props={onOpen:(lead:LeadCard,section?:InspectorSection)=>void;onView:(view:View)=>void}
const entries=<T extends object>(o:T)=>Object.keys(o) as (keyof T)[]
function phase(c:Client){
  return ['declined','opted_out'].includes(c.contact)&&c.payment==='none'?'Contato encerrado':c.overdue.length?'Mensalidade vencida':c.deployed?'Entregue':c.payment==='paid'?'Preparar entrega':c.payment==='awaiting_payment'?'Conferir Pix':c.contact==='interested'?'Interessado':c.contact==='approved'?'Primeiro envio':'Em conversa'
}
function useRefresh(){
  const cache=useQueryClient()
  return ()=>Promise.all(['portfolio','project','whatsapp-settings','agency','proposal','brief','leads'].map(k=>cache.invalidateQueries({queryKey:[k]})))
}
export function Projects({onOpen,onView}:Props){
  const [id,select]=useState('')
  const [term,search]=useState('')
  const [mode,set]=useState('Todos')
  const [editing,edit]=useState(false)
  const board=useQuery({queryKey:['portfolio'],queryFn:()=>request<Portfolio>(base),refetchInterval:20000})
  const details=useQuery({queryKey:['project',id],enabled:!!id,queryFn:()=>request<Detail>(path(id)),refetchInterval:20000})
  const data=board.data
  if(!data)return <p role="status">{board.error?.message||'Consultando projetos…'}</p>
  const selected=data.clients.find(c=>c.key===id)
  const shown=data.clients.filter(c=>c.name.toLowerCase().includes(term.toLowerCase())&&(mode==='Todos'||(mode==='Em atraso'?c.overdue.length:mode==='Entregues'?c.deployed:mode==='Encerrados'?phase(c)==='Contato encerrado':!c.deployed&&phase(c)!=='Contato encerrado')))
  const paid=data.clients.reduce((s,c)=>s+c.received,0)
  const costs=data.clients.reduce((s,c)=>s+c.cost,0)
  return <section className="agency projects">
    <header className="agency-line"><h2>Clientes e projetos</h2>
      <button className="button" onClick={()=>onView('whatsapp')}>WhatsApp</button>
      <button className="button button--primary" onClick={()=>edit(!editing)}>{editing?'Fechar oferta':data.catalog?'Editar oferta':'Configurar oferta'}</button>
    </header>
    {board.error && <p role="alert">{board.error.message}</p>}
    {editing && <Catalog data={data} close={()=>edit(false)}/>}
    {!editing && data.catalog && <small>{data.catalog.title} · v{data.catalog.revision} · {data.active?'Texto sincronizado com o WhatsApp':'Texto do WhatsApp diferente da oferta. Revise antes de responder.'}</small>}
    {selected?<><div className="agency-line"><button className="button" onClick={()=>select('')}>Voltar aos clientes</button>
      <strong>{selected.name}</strong><span>{phase(selected)}</span></div>
      {details.error && <p role="alert">{details.error.message}</p>}
      {details.data?<Dossier key={selected.key+'-'+details.data.brief.revision} client={selected} data={details.data} board={data} onOpen={onOpen}/>:<p>Carregando ficha…</p>}</>:<>
    <div className="agency-grid">{[['Recebido',money(paid)],['Custos lançados',money(costs)],['Saldo registrado',money(paid-costs)],['Clientes em atraso',data.clients.filter(c=>c.overdue.length).length]].map(([label,n])=><article key={label}><small>{label}</small><strong>{n}</strong></article>)}</div>
    <div className="agency-line"><input type="search" placeholder="Buscar empresa" aria-label="Buscar empresa" value={term} onChange={e=>search(e.target.value)}/>
      {['Todos','Em andamento','Encerrados','Em atraso','Entregues'].map(t=><button className="button" key={t} aria-pressed={mode===t} onClick={()=>set(t)}>{t}</button>)}</div>
    {shown.map(c=><button key={c.key} className="project-line" onClick={()=>select(c.key)}><b>{c.name}</b><span>{phase(c)}</span><small>{c.notice||'Abrir ficha'}</small><span>{money(c.received)}</span></button>)}
    {!shown.length && <div className="agency-card"><h3>{data.clients.length?'Nenhum cliente neste filtro':'Nenhum contato comercial registrado'}</h3>
      <p>Ao preparar o primeiro contato na revisão, o cliente passa a aparecer aqui. Você pode configurar a oferta agora.</p>
      <div><button className="button" onClick={()=>onView('review')}>Revisar leads</button></div></div>}
    </>}
  </section>
}

function Catalog({data,close}:{data:Portfolio;close:()=>void}){
  const [form,change]=useState<Offer>(()=>{const c=data.catalog;return {title:c?.title||'',terms:c?.terms||'',price:c?.price||'',deadline:c?.deadline||'',questions:c?.questions||'',tone:c?.tone||'',contextual:c?.contextual||false,revision:c?.revision||0}})
  const [version,choose]=useState('')
  const previous=useQuery({queryKey:['catalog',version],enabled:!!version,queryFn:()=>request<Offer>(base+'/offers/'+version)})
  const refresh=useRefresh()
  const save=useMutation({mutationFn:()=>request(base+'/offer',{method:'PUT',body:JSON.stringify(form)}),onSuccess:async()=>{await refresh();close()}})
  return <form className="agency-card" onSubmit={e=>{e.preventDefault();if(confirm('Atualizar a oferta do WhatsApp? Respostas na fila serão canceladas para revisão.'))save.mutate()}}>
    <h3>Oferta da agência · versão {form.revision+1}</h3>
    {data.channel && <details><summary>Texto atual do WhatsApp</summary><p>{data.channel}</p></details>}
    {!!data.versions.length && <label>Consultar versão<select value={version} onChange={e=>choose(e.target.value)}><option value="">Histórico</option>{data.versions.map(v=><option key={v.id} value={v.id}>v{v.id} · {v.title} · {date(v.created_at)}</option>)}</select></label>}
    {previous.data && <div className="project-note">{entries(terms).map(k=><p key={k}>{terms[k]} · {previous.data[k]}</p>)}</div>}
    <div className="project-form">{entries(terms).map(k=><label key={k}>{terms[k]}<textarea rows={k==='terms'?4:2} required={!['questions','tone'].includes(k)} maxLength={{title:120,terms:1100,price:140,deadline:100,questions:1200,tone:400}[k]} value={form[k]} onChange={e=>change({...form,[k]:e.target.value})}/></label>)}</div>
    <label className="agency-option"><input type="checkbox" checked={form.contextual} onChange={e=>change({...form,contextual:e.target.checked})}/>Usar perguntas de briefing no atendimento ativo</label>
    <p>O cliente pode receber nome do serviço, escopo, preço e prazo. FAQ e tom orientam a seleção de ações com Gemini. Salvar não conecta nem ativa o canal.</p>
    {save.error && <p role="alert">{save.error.message}</p>}
    <div><button disabled={save.isPending} className="button button--primary">Salvar e usar no WhatsApp</button></div>
  </form>
}

function Dossier({client:c,data:d,board,onOpen}:{client:Client;data:Detail;board:Portfolio;onOpen:Props['onOpen']}){
  const [tab,set]=useState('Briefing')
  const [form,change]=useState({...d.brief,offer:d.brief.revision?d.brief.offer:board.catalog?.revision||0})
  const [notice,tell]=useState('')
  const refresh=useRefresh()
  const save=useMutation({mutationFn:()=>request(path(c.key)+'/brief',{method:'PUT',body:JSON.stringify(form)}),onSuccess:refresh})
  const last=d.events.find(e=>e.kind==='reply'&&!e.data.historical)
  const offer=d.offer
  const approved=d.brief.approved
  const useBrief=useMutation({mutationFn:async(kind:string)=>{
    if(kind==='proposal'&&offer){
      const current=(await api.getProposal(c.key)).proposal
      if(current&&!confirm('Substituir a proposta editável pela versão gerada a partir deste briefing?'))return
      await api.saveProposal(c.key,{offer_title:offer.title,price:offer.price,delivery_time:offer.deadline,
        proposal_text:[c.name,offer.title,offer.terms,'Objetivo do projeto · '+d.brief.goal,offer.price,offer.deadline].join('\n\n'),notes:'Oferta v'+offer.revision+' · briefing v'+d.brief.revision},current?.revision||0)
      tell('Proposta salva. Confira o texto em Proposta antes de enviar.')
    }else{
      const current=(await api.getBrief(c.key)).brief
      if(current&&!confirm('Atualizar o briefing usado pela produção? A URL de prévia será preservada.'))return
      await api.saveBrief(c.key,{objective:d.brief.goal,scope:[d.brief.services,d.brief.concept].join('\n'),preview_url:current?.preview_url||''},current?.revision||0)
      tell('Briefing transferido para novas produções. Pedidos existentes mantêm o contexto original.')
    }
    await refresh()
  }})
  const dirty=entries(form).some(k=>form[k]!==d.brief[k])
  return <>
    {last&&<div className="project-note"><small>{date(last.created_at)} · Última resposta</small><p>{last.data.text}</p>{c.notice&&<strong>{c.notice}</strong>}</div>}
    <div className="agency-line">{['Briefing','Entrega','Financeiro','Histórico'].map(t=><button key={t} className="button" aria-pressed={tab===t} onClick={()=>set(t)}>{t}</button>)}
      <button className="button button--primary" onClick={()=>onOpen(d.lead,'operations')}>Abrir atendimento</button></div>
    {tab==='Briefing' && <form className="agency-card" onSubmit={e=>{e.preventDefault();save.mutate()}}>
      <div className="agency-line"><h3>Briefing v{d.brief.revision} · {approved?'Aprovado':'Em preparação'}</h3>
        <label>Oferta<select disabled={c.payment!=='none'&&!!d.brief.offer} value={form.offer} onChange={e=>change({...form,offer:+e.target.value,approved:false})}>
          <option value={0}>Sem vínculo</option>{board.versions.map(v=><option key={v.id} value={v.id}>{v.title} · v{v.id}</option>)}</select></label></div>
      <div className="project-form">{entries(fields).map(k=>{
        const hint=d.hints[k]
        return <label key={k}>{fields[k]}<textarea rows={3} value={form[k]} maxLength={k==='concept'?1000:['materials','services'].includes(k)?800:400} onChange={e=>change({...form,[k]:e.target.value,approved:false})}/>
          {hint&&hint.value!==form[k]&&<button className="button" type="button" onClick={()=>change({...form,[k]:hint.value,approved:false})}>Usar trecho #{hint.source} · {hint.value}</button>}</label>
      })}</div>
      <div><button className="button" type="button" onClick={()=>change({...form,approved:false,concept:[c.name,'Abrir a página com o objetivo escolhido · '+(form.goal||'confirmar objetivo'),'Apresentar '+(form.services||'os serviços a confirmar'),'Público · '+(form.audience||'a definir'),'Finalizar com um convite para contato. Usar somente materiais autorizados.'].join('\n').slice(0,1000)})}>Sugerir conceito</button></div>
      <label className="agency-option"><input type="checkbox" checked={form.approved} onChange={e=>change({...form,approved:e.target.checked})}/>Revisei objetivo, serviços e conceito. Autorizo usar os serviços na prévia.</label>
      <details onInvalidCapture={e=>e.currentTarget.open=true}><summary>Contrato de manutenção e mensalidade</summary>
        <div className="project-form">
          <label>Mensalidade em reais<input type="number" step=".01" min="0" defaultValue={form.monthly/100} onChange={e=>change({...form,monthly:Math.round(+e.target.value*100)})}/></label>
          <label>Primeira competência<input type="month" required={!!form.monthly} value={form.start} onChange={e=>change({...form,start:e.target.value})}/></label>
          <label>Dia de vencimento (1 a 28)<input type="number" min="1" max="28" required defaultValue={form.due} onChange={e=>change({...form,due:+e.target.value})}/></label>
          <label>Alterações por mês · vazio para não limitar<input type="number" min="0" max="999" value={form.allowance??''} onChange={e=>change({...form,allowance:e.target.value===''?null:+e.target.value})}/></label>
        </div>
        <small>O valor e o início vigentes recalculam os meses em aberto. Os lançamentos pagos são preservados.</small>
      </details>
      {save.error && <p role="alert">{save.error.message}</p>}
      <div><button className="button button--primary" disabled={save.isPending||(!dirty&&!!d.brief.revision)}>Salvar versão</button></div>
    </form>}
    {tab==='Entrega' && <section className="agency-card">
      <h3>{approved?'Briefing aprovado · v'+d.brief.revision:'Aprove e salve o briefing para gerar os documentos'}</h3>
      {offer&&<p>{offer.title} · v{offer.revision} · {offer.price}</p>}
      {dirty && <p>Salve as alterações antes de gerar documentos.</p>}
      <div className="agency-line">
        <button className="button" disabled={!approved||!offer||dirty||!d.brief.offer||useBrief.isPending||c.payment!=='none'} onClick={()=>useBrief.mutate('proposal')}>Gerar proposta</button>
        <button className="button" disabled={!approved||dirty||useBrief.isPending} onClick={()=>useBrief.mutate('brief')}>Enviar briefing à produção</button>
        <button className="button" onClick={()=>onOpen(d.lead,'proposal')}>Proposta</button>
        <button className="button" onClick={()=>onOpen(d.lead,'production-real')}>Produção e arquivos</button>
      </div>
      {(notice||useBrief.error)&&<p role="status">{useBrief.error?.message||notice}</p>}
      {approved && !dirty && <SiteBuilder c={c} d={d}/> }
      {d.pages.map(page=><div className="project-note" key={page.version}>
        <b>Site v{page.version} · {page.decision==='approve'?'aprovado':page.decision==='changes'?'ajustes solicitados':'em revisão'}</b>
        <p>{page.fields.headline} · {page.fields.phone}</p>
        <code>SHA-256 · {page.sha256}</code>
        {page.decision==='approve' && c.payment==='paid' && <div><a className="button" href={api.delivery(c.key,page.version)}>Baixar entrega v{page.version}</a></div>}
      </div>)}
      <h3>Publicações e manutenção</h3>
      <p>Alterações abertas neste mês · {d.used} de {d.brief.allowance??'sem limite definido'}</p>
      {d.deployments.map(x=><p key={x.id}>{date(x.created_at)} · v{x.artifact_version} · {x.url}</p>)}
      <small>Use Abrir atendimento para confirmar o aceite, registrar Pix, publicação, reversão e pedidos de alteração.</small>
    </section>}
    {tab==='Financeiro' && <Ledger c={c} d={d} month={board.month}/>}
    {tab==='Histórico' && <section className="agency-card">
      {d.history.map(h=><details key={h.body.revision}><summary>Briefing v{h.body.revision} · {date(h.at)} · oferta {h.body.offer||'sem vínculo'} · {h.body.approved?'aprovado':'rascunho'}</summary>
        {entries(fields).map(k=><p key={k}>{fields[k]} · {h.body[k]||'—'}</p>)}
        <p>{money(h.body.monthly)} por mês · desde {h.body.start||'—'} · vence dia {h.body.due} · franquia {h.body.allowance??'livre'}</p></details>)}
      {d.events.map(e=><p key={e.id}>#{e.id} · {date(e.created_at)} · {({approve:"Abordagem",reply:"Cliente",sent:"Primeiro envio",outgoing:"Resposta enviada",accept:"Aceite",payment:"Pagamento",maintenance:"Alteração",publish:"Publicação",rollback:"Reversão",interest:"Interesse",stop:"Encerrado"} as Record<string,string>)[e.kind]||e.kind}{e.data.offer_version?" · oferta v"+e.data.offer_version:""} · {e.data.text||e.data.note}</p>)}
    </section>}
  </>
}

function Ledger({c,d,month}:{c:Client;d:Detail;month:string}){
  const [kind,choose]=useState('expense')
  const [ref,write]=useState('')
  const [amount,set]=useState('')
  const [period,select]=useState(c.overdue[0]||month)
  const refresh=useRefresh()
  const price=kind==='monthly'?d.brief.monthly:Math.round(+amount*100)
  const save=useMutation({mutationFn:()=>request(path(c.key)+'/entries',{method:'POST',body:JSON.stringify({kind,amount:price,reference:ref,month:period})}),onSuccess:async()=>{write('');set('');await refresh()}})
  return <section className="agency-card">
    <h3>Recebido {money(c.received)} · custos {money(c.cost)} · saldo {money(c.received-c.cost)}</h3>
    <p>{c.payment==='paid'?'Pagamento inicial confirmado · '+money(c.initial):'Pagamento inicial ainda não confirmado'}. Para registrar o Pix inicial use Abrir atendimento.</p>
    {!!c.overdue.length&&<p role="alert">Em atraso · {c.overdue.join(', ')}</p>}
    <form className="agency-line" onSubmit={e=>{e.preventDefault();if(confirm('Confirmar '+(kind==='monthly'?'recebimento verificado':'despesa')+' de '+money(price)+' para '+c.name+' em '+period+'?'))save.mutate()}}>
      <label>Lançamento<select value={kind} onChange={e=>choose(e.target.value)}><option value="expense">Despesa</option><option disabled={c.payment!=='paid'||!d.brief.monthly} value="monthly">Mensalidade recebida</option></select></label>
      <label>Competência<input type="month" required value={period} onChange={e=>select(e.target.value)}/></label>
      <label>Reais<input type="number" min=".01" step=".01" required disabled={kind==='monthly'} value={kind==='monthly'?price/100:amount} onChange={e=>set(e.target.value)}/></label>
      <label>{kind==='monthly'?'Referência do extrato':'Descrição'}<input required minLength={3} maxLength={120} value={ref} onChange={e=>write(e.target.value)}/></label>
      <button className="button button--primary" disabled={save.isPending}>Registrar</button>
    </form>
    {save.error&&<p role="alert">{save.error.message}</p>}
    {d.entries.map(x=><p key={x.id}>{x.month} · {x.kind==='monthly'?'Recebido':'Despesa'} · {money(x.amount)} · {x.reference}</p>)}
  </section>
}

function SiteBuilder({c,d}:{c:Client;d:Detail}){
  const refresh=useRefresh()
  const cache=useQueryClient()
  const generate=useMutation({mutationFn:(body:Record<string,unknown>)=>request<{job:string;version:number}>(path(c.key)+'/site',{method:'POST',body:JSON.stringify(body)}),
    onSuccess:async()=>{await Promise.all([refresh(),cache.invalidateQueries({queryKey:['lead-production']}),cache.invalidateQueries({queryKey:['production-pending']})])}})
  const previous=d.pages[0]?.fields
  if(d.job && (d.job.state==='in_review'||(c.deployed&&d.job.state==='approved')))return <p>{d.job.state==='approved'?'Site aprovado.':'Há uma versão para revisar.'} Abra Produção e arquivos para conferir o ZIP. Para substituir uma prévia, solicite alterações primeiro.</p>
  return <details open>
    <summary>Criar site local para revisão</summary>
    <form className="agency-card" onSubmit={e=>{
      e.preventDefault()
      if(d.job?.state==='approved'&&!confirm('Abrir nova revisão antes da primeira publicação? A versão aprovada permanece no histórico.'))return
      generate.mutate({...Object.fromEntries(new FormData(e.currentTarget)),confirmed:true,revision:d.brief.revision,job_revision:d.job?.revision||0})
    }}>
      <p>A página contém o nome da empresa e os campos públicos abaixo. As notas comerciais ficam fora do ZIP.</p>
      <div className="project-form">
        <label>Título principal<input required name="headline" defaultValue={previous?.headline} minLength={3} maxLength={140} placeholder="Título da página"/></label>
        <label>WhatsApp público com DDI e DDD<input required name="phone" defaultValue={previous?.phone} pattern="[1-9][0-9]{9,14}" placeholder="Somente dígitos"/></label>
        <label>Apresentação<textarea required name="intro" defaultValue={previous?.intro} minLength={5} maxLength={450} rows={4}/></label>
        <label>Serviços públicos · um por linha<textarea required name="services" minLength={3} maxLength={1800} defaultValue={previous?.services||d.brief.services} rows={4}/></label>
        <label>Cores<select name="palette" defaultValue={previous?.palette}><option value="ink">Azul e gelo</option><option value="forest">Verde e creme</option><option value="clay">Terracota e areia</option></select></label>
      </div>
      <label className="agency-option"><input required type="checkbox"/>Conferi os textos e o número público do cliente.</label>
      <div><button className="button button--primary" disabled={generate.isPending}>Gerar site para revisão</button></div>
      {generate.error&&<p role="alert">{generate.error.message}</p>}
    </form>
  </details>
}
