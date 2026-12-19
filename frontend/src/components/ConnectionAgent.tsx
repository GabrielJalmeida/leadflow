import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, request, type WhatsAppConnection } from '../lib/api'
import './connection-agent.css'

type Choice = { phone:string; number:string; name:string; waba:string }
const advice:Record<string,string> = {
  coexist:'Mantenha o aplicativo instalado. Procure “Conectar seu WhatsApp Business existente” no cadastro incorporado de um provedor compatível. Se essa opção faltar, use o número de teste.',
  account:'Expanda “Conta e versão” e copie a Identificação da conta de mensagens da Etapa 1 da Meta.',
  permission:'Confira a validade do token e o acesso à conta do WhatsApp. Para listar empresas pode ser necessário business_management. Tente informar o ID da conta diretamente.',
  install:'Instale o Cloudflared pelo comando abaixo e reinicie o LeadFlow.',
  restart:'Encerre o túnel em ferramentas avançadas e inicie outro. O endereço vai mudar.',
  callback:'Na Meta, confira o webhook do app e a assinatura de messages. Se necessário, copie abaixo o endereço e o token para a Etapa 2.',
  test:'Com o app publicado e o número habilitado, envie uma mensagem de outro telefone para esse número e aguarde o recebimento.',
  inbox:'Uma mensagem chegou nesta sessão. Confira Conversas antes de ativar o atendimento.'
}
function post<T>(path:string,body:unknown){
  return request<T>('/whatsapp/connection/'+path,{method:'POST',body:JSON.stringify(body),cache:'no-store'})
}
export function ConnectionAgent({data,metaId,activate}:{data:WhatsAppConnection;metaId:string;activate:()=>void}){
  const cache=useQueryClient()
  const tunnel=useQuery({queryKey:['wa-tunnel'],queryFn:api.tunnel,refetchInterval:4000}).data
  const [mode,setMode]=useState(data.configured?'saved':'start')
  const [token,setToken]=useState(''),[secret,setSecret]=useState(''),[waba,setWaba]=useState('')
  const [version,setVersion]=useState(data.version||'v27.0')
  const [options,setOptions]=useState<Choice[]>([]),[pick,setPick]=useState<Choice>()
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[tip,setTip]=useState('')
  const [verify,setVerify]=useState(''),[bound,setBound]=useState('')
  const [issue,setIssue]=useState(data.configured?'waiting':'discovery')
  const url=tunnel?.url||''
  const app='https://developers.facebook.com/apps/'+(metaId?metaId+'/':'')
  const ready=mode==='route'&&pick&&data.phone_id===pick.phone
  const reuse=!token.trim()&&data.configured&&pick?.phone===data.phone_id
  function reset(next:string){
    setMode(next);setWaba('');setOptions([]);setPick(undefined);setSecret('');setToken('');setVerify('');setBound('');setError('');setTip('');setIssue(next==='mobile'?'existing':'discovery')
  }
  useEffect(()=>{
    if(!data.configured&&mode==='saved')reset('start')
    if(mode==='route'&&!busy&&pick?.phone!==data.phone_id)reset(data.configured?'saved':'start')
    if(data.configured&&mode==='start')reset('saved')
  },[data.configured,data.phone_id,mode,pick,busy])
  async function run(stage:string,fn:()=>Promise<void>){
    setBusy(true);setIssue(stage);setTip('')
    if(stage!==issue||fn!==diagnose)setError('')
    try{await fn()}catch(e){setError(e instanceof Error?e.message:'Tente novamente.')}finally{setBusy(false)}
  }
  async function discover(){
    const r=await post<{options:Choice[];partial:boolean}>('discover',{token,waba,version})
    setOptions(r.options);setPick(r.options.length===1?r.options[0]:undefined)
    if(r.partial)setTip('Lista parcial. Se faltar um número, informe o ID da conta.')
  }
  async function prepare(){
    if(!pick)return
    const verification=reuse?'':crypto.randomUUID().replaceAll('-','')
    const result=await post<WhatsAppConnection>('prepare',{token,secret,version,verification,phone:pick.phone,waba:pick.waba,previous:data.phone_id})
    setToken('');setSecret('');setVerify(verification)
    await cache.cancelQueries({queryKey:['whatsapp-connection']})
    cache.setQueryData(['whatsapp-connection'],result)
    setMode('route')
    setIssue('tunnel')
    if(tunnel?.installed&&!tunnel.running)await start()
  }
  async function start(){
    const state=await api.toggleTunnel(true)
    cache.setQueryData(['wa-tunnel'],state)
    if(state.error)throw new Error(state.error)
  }
  async function route(){
    if(!pick)return
    await post('route',{phone:pick.phone,waba:pick.waba,url,confirmed:true})
    setBound(url);setIssue('waiting')
    await cache.invalidateQueries({queryKey:['whatsapp-connection']})
  }
  async function diagnose(){
    const r=await post<{ai:boolean;action:string}>('diagnose',{issue})
    setTip((r.ai?'Gemini · ':'Diagnóstico local · ')+advice[r.action])
  }
  return <section className="connect-agent">
    <small>AGENTE DE CONEXÃO</small>
    <h3>{data.signals.incoming?'Mensagem recebida nesta sessão':ready?'Ative o recebimento':mode==='saved'?'WhatsApp Business configurado':mode==='api'?'Localizar números na Meta':'Onde você usa o WhatsApp?'}</h3>
    {data.signals.incoming&&<button className="button button--primary" onClick={activate}>Revisar atendimento e oferta</button>}
    <fieldset disabled={busy}>
      {mode==='saved'&&<>
        <strong>{data.signals.number||'Número cadastrado · final '+data.phone_id.slice(-4)}</strong>
        <p>{data.signals.checked?'Acesso verificado nesta sessão.':'Credenciais salvas. Verifique o acesso sem trocar os dados.'} {data.signals.incoming?'Já recebemos uma mensagem.':data.signals.challenge?'A Meta confirmou o endereço. Ainda não chegou uma mensagem.':'Ainda sem confirmação de entrada nesta sessão.'}</p>
        <button className="button button--primary" onClick={()=>run('number',async()=>{
          const result=await api.checkConnection()
          cache.setQueryData(['whatsapp-connection'],result)
          setTip('A Meta confirmou o acesso. A configuração foi preservada.')
          setIssue('waiting')
        })}>Verificar conexão existente</button>
        <button className="button" onClick={activate}>Atendimento e oferta</button>
        <button className="button" onClick={()=>reset('api')}>Reconfigurar número ou recebimento</button>
      </>}
      {mode==='start'&&<>
        <p>Escolha como começar. Nenhuma mensagem será enviada.</p>
        <button className="ca-choice" onClick={()=>reset('mobile')}><b>Uso o WhatsApp Business no celular →</b><span>Quero manter meu número e minhas conversas.</span></button>
        <button className="ca-choice" onClick={()=>reset('api')}><b>Usar número de teste ou da API →</b><span>O agente busca os números, valida o acesso e prepara o recebimento.</span></button>
      </>}
      {mode==='mobile'&&<>
        <p>Se a Meta diz que o número já está registrado, pare nessa tela. Não exclua sua conta.</p>
        <p>Para manter o celular, o número precisa passar pelo cadastro de coexistência de um provedor compatível. A disponibilidade e os custos dependem do provedor. O LeadFlow ainda não oferece esse cadastro.</p>
        <button className="button button--primary" onClick={()=>reset('api')}>Usar número de teste ou já vinculado</button>
      </>}
      {mode==='api'&&(!options.length?<>
        <p>{data.configured?'Já existe uma conexão salva. Deixe o token vazio para consultar essa conta. ':'Abra seu app na Meta e vá a WhatsApp → Etapa 1. Experimente → Gerar token. '}O token de teste expira.</p>
        <a href={app} target="_blank" rel="noreferrer">Abrir painel da Meta ↗</a>
        <label>Token de acesso<input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)}/></label>
        <details open={!!error||undefined}><summary>Conta e versão (opcional)</summary>
          <label>ID da conta de mensagens (WABA)<input inputMode="numeric" value={waba} onChange={e=>setWaba(e.target.value.trim())}/></label>
          <label>Versão da API exibida na Meta<input value={version} onChange={e=>setVersion(e.target.value)}/></label>
        </details>
        <button className="button button--primary" disabled={!data.configured&&!token.trim()} onClick={()=>run('discovery',discover)}>Buscar meus números</button>
      </>:<>
        {options.map(o=><label key={o.waba+'-'+o.phone}><input type="radio" checked={pick===o} onChange={()=>{setPick(o);setSecret('')}}/> {o.number||o.phone} · {o.name} · Conta {o.waba}</label>)}
        {pick&&!reuse&&<>
          {!token.trim()&&<p>Para trocar de número, volte e informe o token.</p>}
          <a href={metaId?app+'settings/basic/':app} target="_blank" rel="noreferrer">Configurações do app → Básico → Chave secreta ↗</a>
          <label>Chave secreta do app<input type="password" autoComplete="off" value={secret} onChange={e=>setSecret(e.target.value)}/></label>
        </>}
        {pick&&data.configured&&pick.phone!==data.phone_id&&<strong>Trocar o número desativa o atendimento e cancela os envios pendentes.</strong>}
        <p>O agente validará o número, salvará o acesso no cofre do Windows e abrirá um túnel temporário da Cloudflare só para o webhook, se instalado.</p>
        <button className="button button--primary" disabled={!pick||(!reuse&&(!token.trim()||!secret.trim()))} onClick={()=>run('number',prepare)}>Validar e preparar conexão</button>
        <button className="button" onClick={()=>{setOptions([]);setPick(undefined);setSecret('')}}>Rever conta</button>
      </>)}
      {ready&&<>
        <strong>{pick.number} · Acesso verificado</strong>
        {!tunnel?.installed&&<p>Para o endereço temporário, execute no PowerShell e reabra o LeadFlow. <code>winget install --id Cloudflare.cloudflared -e</code></p>}
        {tunnel?.installed&&!tunnel.running&&<button className="button" onClick={()=>run('tunnel',start)}>Abrir túnel temporário</button>}
        {tunnel?.error&&<p>{tunnel.error}</p>}
        {tunnel?.running&&!url&&<p>Aguardando endereço público…</p>}
        {url&&<>
          <code>{url}</code>
          {bound!==url?<>
            <p>A inscrição pode substituir o destino deste app para todos os números da conta {pick.waba}. Use uma conta de teste. O endereço muda ao reiniciar o túnel e será preciso repetir a inscrição.</p>
            <button className="button button--primary" onClick={()=>run('subscription',route)}>Autorizar inscrição desta conta na Meta</button>
          </>:<p>Inscrição aceita. Para confirmar a entrada, envie uma mensagem de outro celular ao número conectado. Um app não publicado pode receber somente eventos de teste do painel.</p>}
          <button className="button" onClick={()=>run(issue,async()=>navigator.clipboard.writeText(url).then(()=>setTip('Endereço copiado.')))}>Copiar endereço</button>
        </>}
        {verify&&<button className="button" onClick={()=>run(issue,async()=>navigator.clipboard.writeText(verify).then(()=>setTip('Token de verificação copiado para a Etapa 2 da Meta.')))}>Copiar token de verificação</button>}
      </>}
      {mode!=='start'&&mode!=='saved'&&<button className="button" onClick={()=>reset(data.configured?'saved':'start')}>Voltar ao início</button>}
      {(error||ready||mode==='mobile'||mode==='saved')&&<>
        <button className="button" onClick={()=>run(issue,diagnose)}>Diagnosticar com Gemini</button>
        <span>Compartilha apenas a etapa e indicadores de estado. Sem Gemini, usa regras locais.</span>
      </>}
    </fieldset>
    <div role="status">{busy?'Verificando…':tip}</div>
    {error&&<p role="alert">{error}</p>}
  </section>
}
