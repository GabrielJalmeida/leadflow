import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { request } from '../lib/api'

const states = {
  off: 'Desconectado',
  starting: 'Iniciando navegador',
  qr: 'Aguardando leitura',
  ready: 'Conectado',
  error: 'Conexão interrompida',
  reconnecting: 'Restaurando conexão…',
}
const labels: Record<string, string> = {
  sent: 'Enviada',
  received: 'Recebida',
  ignored_clock: 'Ignorada · relógio fora da janela',
  queued: 'Na fila',
  uncertain: 'Envio incerto',
  reconciled: 'Entrega incerta revisada',
  sending: 'Enviando',
  cancelled: 'Cancelada',
  blocked: 'Contato bloqueado',
  human: 'Com responsável',
  lookup_hold: 'Aguardando contato confirmado',
  payment: 'Pedido confirmado',
  paid: 'Pagamento confirmado',
  building: 'Em produção',
  prepared: 'Gerado · aguardando hospedagem',
  created: 'Endereço reservado',
  working: 'Publicando',
  checking: 'Validando página',
  verified: 'Publicado',
  revoked: 'Autorização retirada',
  error: 'Erro de integridade',
  active: 'Agente',
  test: 'Teste de conexão',
  test_sales: 'Teste comercial',
}
type Target = { number: string; key?: string; name?: string; body?: string; commercial?: boolean; from_phone?: boolean; ack_uncertain?: boolean }
type Snapshot = {
  state: keyof typeof states
  qr: string
  reason?: string
  retries?: number
  restore?: boolean
  owner: string
  paused: boolean
  globalPause: boolean
  hours: boolean
  usage: { sent: number; reserved: number; limit: number; next: number }
  invite: string
  permissions: number
  deals: {name:string,number:string,reason:string,closed_at:number,services:string,job:string|null}[]
  hosting: boolean
  preview_hosting?: {enabled:boolean;limit:number;used:number}
  previews?: {job:number;number:string;state:string;url:string|null;note:string;delivery:string;created:number}[]
  quality?: {job:number;number:string;state:string;attempt:number;score:number|null;note:string;updated:number;delivery:string}[]
  recoveries?: {id:number;number:string;name:string;reason:string;message_kind:string}[]
  lookup_wait?: {number:string;name:string;attempts:number;next_at:number;reason:string}[]
  voice?: boolean
  test_session?: {number:string;state:string;phase:string|null;reason:string|null;last_state:string|null}|null
  sites: {name:string,state:string,note:string,url:string|null,payment_state:string}[]
  candidates: Target[]
  messages: {
    id: number
    created: number
    processed: number | null
    body: string
    number: string
    kind: string
    state: string
    chat: string
    voice_in?: string|null
    voice_out?: string|null
  }[]
}
const path = '/whatsapp/local/'
const when = (n: number) => new Date(n * 1000).toLocaleString('pt-BR')
export function LocalWhatsApp() {
  const [phone, setPhone] = useState('')
  const [testNotice,setTestNotice] = useState('')
  const [cap, setCap] = useState('')
  const [previewCap,setPreviewCap]=useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [before, setBefore] = useState(0)
  const query = useQuery({
    queryKey: ['localWa', before],
    queryFn: () =>
      request<Snapshot>(path + 'status?before=' + before, {
        cache: 'no-store',
      }),
    refetchInterval: 3000,
    gcTime: 0,
    retry: false,
  })
  const d = query.data
  async function returnChat(item:{id:number;number:string},mode:'manual_contact'|'retry_initial') {
    const question=mode==='manual_contact'?'Já fez contato autorizado com este número no WhatsApp? O agente responderá às próximas mensagens, sem reenviar as anteriores.':'Confirma que nenhuma mensagem foi enviada por você a este contato? O agente tentará novamente a saudação autorizada, no horário e limite da fila.'
    if(!confirm(question))return
    setBusy(true);setNotice('')
    try {
      await request(path+'attention/return',{method:'POST',body:JSON.stringify({id:item.id,number:item.number,owner:d?.owner,mode,confirmed:true})})
      setNotice('Atendimento devolvido ao agente.');await query.refetch()
    }catch(e){setNotice(e instanceof Error?e.message:'Não foi possível retomar.')}finally{setBusy(false)}
  }
  async function run(action: string, target?: Target) {
    setBusy(true)
    setNotice('')
    if(action==='test') setTestNotice('')
    try {
      if (action === 'limit')
        await request('/autopilot/contact-cap', {
          method: 'PUT',
          body: JSON.stringify({ limit: Number(cap) }),
        })
      else
        await request(path + action, {
          method: 'POST',
          body: JSON.stringify(
            target ? { ...target, owner: d?.owner, confirmed: true } : action==='recover-profile'?{confirmed:true}:{},
          ),
        })
      setNotice(
        action==='revoke'?'Solicitação processada. Confira o total de autorizações.': action==='test'?'Teste iniciado na fila isolada.': action==='authorize'
          ? 'Adicionada à fila. Confira a pausa e os horários.'
          : '',
      )
      if(action==='test') setTestNotice(target?.from_phone?'Teste preparado. Envie o código abaixo pelo segundo celular.':'Pedido de teste registrado. Acompanhe o estado abaixo; ainda não confirma entrega.')
      setBefore(0)
      await query.refetch()
    } catch (e) {
      const error=e instanceof Error ? e.message : 'Confira o conector.'
      setNotice(error)
      if(action==='test') setTestNotice(error)
    } finally {
      setBusy(false)
    }
  }
  const ready = d?.state === 'ready'
  const u = d?.usage
  return (
    <div className="wa-stack local-channel">
      <div className="wa-actions">
        <strong>
          Conector local · {d ? states[d.state] : 'Consultando'}{' '}
          {d?.owner && '+' + d.owner}
        </strong>
        <button className="button local-stop" onClick={() => void run('pause')}>
          Pausar automação
        </button>
      </div>
      <p className="local-risk">
        Canal experimental e não oficial. O WhatsApp pode restringir ou banir
        seu número. O navegador vinculado tem acesso à conta. Use apenas em
        computador privado e com autorização dos contatos. A pausa aqui afeta só
        a fila local.
      </p>
      {query.isError && <p role="alert">{query.error.message}</p>}
      {notice && <p role="status">{notice}</p>}
      {!!d?.retries && d.state==='error'&&<p role="status">Tentativa automática de recuperação {d.retries} de 2. Você também pode restaurar manualmente.</p>}
      {d?.reason&&<p role="status">{({
        setup:'Confira Node.js 22+, internet e permissões da instalação.',
        session_access:'O Windows negou acesso ao perfil salvo. Feche instâncias anteriores do LeadFlow e restaure a conexão. Se persistir, reinicie o PC. Seu banco e perfil foram preservados.',
        authentication:'O WhatsApp solicitou autenticação novamente. Restaure e leia o QR se solicitado.',
        conflict:'A sessão entrou em conflito com outro navegador vinculado. Restaure a conexão.',
        browser_missing:'Chrome ou Edge não localizado. Instale um navegador compatível.',
        browser_busy:'O perfil do navegador ainda está em uso. Feche o conector anterior e restaure.',
        startup:'O navegador não conseguiu iniciar. Restaure a conexão; mantenha o perfil salvo.',
        transport:'Conexão temporariamente indisponível. Confira a rede.',
        disconnected:'O navegador perdeu a sessão. Restaure a conexão.',
        operation:'Uma etapa da fila falhou. A sessão foi mantida e envios incertos exigem conferência.'
      } as Record<string,string>)[d.reason]||'Falha na conexão. Restaure a sessão salva.'}</p>}
      {d && u && (
        <>
          {d.deals.map(deal=><article className="wa-box" key={deal.number}>
            <strong>Fechamento · {deal.name} · R$ 99</strong>
            <p>{deal.reason} · {when(deal.closed_at)}</p>
            <p>{deal.services} · {deal.job?'Site salvo em Produção':'Confira o projeto em Clientes'}</p>
            <div className="wa-actions">
              <a href={'https://wa.me/'+deal.number} target="_blank" rel="noreferrer">Abrir conversa</a>
              <button className="button" disabled={busy} onClick={()=>void run('assumed',{number:deal.number})}>Já assumi</button>
            </div>
          </article>)}
          <details className="wa-box">
            <summary>Prévia online · {d.preview_hosting?.enabled?'Publicação automática ativa':d.hosting?'Netlify conectado · ativar prévias':'Conectar Netlify'}</summary>
            <p>O agente só entrega a captura aprovada e o link HTTPS verificado juntos. Sem aprovação ou link, nenhuma prévia é enviada. A página não terá telefone pessoal, pedido ou pagamento. O link é público para quem o possuir, mesmo fora dos buscadores. O uso pode consumir créditos da Netlify; nenhum domínio será comprado.</p>
            <a href="https://app.netlify.com/user/applications" target="_blank" rel="noreferrer">Abrir tokens da Netlify</a>
            <form className="wa-actions" onSubmit={async e=>{
              e.preventDefault()
              const form=e.currentTarget
              const token=new FormData(form).get('token')
              if(!confirm('Conectar Netlify e ativar prévias públicas solicitadas, com limite inicial de 10 publicações por mês? O plano pode consumir créditos; pedidos autorizados pendentes também poderão ser publicados.')) return
              setBusy(true)
              try{
                await request(path+'hosting',{method:'POST',body:JSON.stringify({token,confirmed:true,enable_previews:true})})
                setNotice('Conta validada e prévias online ativadas. Token salvo no cofre do Windows.')
                await query.refetch()
              }catch(error){setNotice(error instanceof Error?error.message:'Falha na conexão.')}
              finally{form.reset();setBusy(false)}
            }}>
              <input type="password" name="token" placeholder="Token pessoal da Netlify" autoComplete="off" required/>
              <button className="button" disabled={busy}>Conectar e ativar prévias</button>
            </form>
            {d.hosting && <form className="wa-actions" onSubmit={async e=>{
              e.preventDefault()
              const enabled=!d.preview_hosting?.enabled
              if(enabled && !confirm('Autorizar prévias públicas solicitadas por clientes e demonstrações no laboratório? A Netlify pode consumir créditos do seu plano.'))return
              setBusy(true)
              try{
                await request(path+'preview-hosting',{method:'POST',body:JSON.stringify({enabled,limit:Number(previewCap||d.preview_hosting?.limit||10)})})
                setNotice(enabled?'Prévias online ativadas.':'Prévias online pausadas; imagens continuam.')
                await query.refetch()
              }catch(error){setNotice(error instanceof Error?error.message:'Falha ao salvar.')}
              finally{setBusy(false)}
            }}>
              <label>Limite mensal de publicações (1–20) <input type="number" min="1" max="20" value={previewCap||String(d.preview_hosting?.limit||10)} onChange={e=>setPreviewCap(e.target.value)} disabled={d.preview_hosting?.enabled}/></label>
              <button type="submit" className="button button--primary" disabled={busy}>{d.preview_hosting?.enabled?'Pausar prévias online':'Ativar imagem + link automático'}</button>
              <span>{d.preview_hosting?.used||0} de {d.preview_hosting?.limit||10} tentativas neste mês</span>
            </form>}
            {d.previews?.map(p=><div className="wa-box" key={p.job}>
              <strong>Prévia · {p.state==='ready'?'Link verificado':p.state==='error'?'Link não confirmado':'Publicação em andamento'}</strong>
              <p>{when(p.created)} · {p.note||labels[p.delivery]||p.delivery}</p>
              {p.url&&<a href={p.url} target="_blank" rel="noreferrer">Abrir demonstração</a>}
            </div>)}
          </details>
          <div className="wa-box">
            <strong>Agente de qualidade · aprovação obrigatória</strong>
            <p>Compara o site em desktop e celular com referências visuais do segmento. Até seis tentativas; se faltar qualidade ou link válido, não envia nada.</p>
            {!d.quality?.length&&<p>Nenhuma prévia em auditoria nesta conta.</p>}
            {d.quality?.map(v=><div className="wa-box" key={v.job}>
              <strong>{v.state==='approved'?'Aprovado visualmente':v.state==='rejected'?'REPROVADO — envio bloqueado':v.state==='blocked'?'Revisão indisponível':v.state==='reviewing'?'Auditando': 'Aguardando nova tentativa'} · {v.attempt}/6 {v.score!==null?' · Nota '+v.score+'/100':''}</strong>
              <p>+{v.number} · {labels[v.delivery]||v.delivery} · {v.note}</p>
              {v.delivery==='queued'&&['rejected','blocked','pending','approved'].includes(v.state)&&!d.previews?.some(p=>p.job===v.job)&&<button className="button" disabled={busy} onClick={async()=>{setBusy(true);try{await request(path+'quality-retry',{method:'POST',body:JSON.stringify({job:v.job})});await query.refetch()}catch(e){setNotice(e instanceof Error?e.message:'Falha ao solicitar revisão.')}finally{setBusy(false)}}}>Revisar novamente</button>}
            </div>)}
          </div>
          <div className="wa-box">
            {d.state === 'off' || d.state === 'error' ? (
              <>
                <p>
                  O LeadFlow verifica e instala o conector automaticamente. Na primeira conexão, mantenha a internet ligada. Use Chrome ou Edge.
                  {notice.includes('Node.js') && <> <a href="https://nodejs.org/pt-br/download" target="_blank" rel="noreferrer">Baixar Node.js LTS</a></>}
                </p>
                <button
                  className="button button--primary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        'O LeadFlow instalará as dependências ausentes e iniciará o navegador local. Este canal tem risco de banimento. Continuar?',
                      )
                    )
                      void run('start')
                  }}
                >
                  {busy?'Preparando conexão…':d.state==='error'?'Restaurar conexão':'Conectar ou restaurar sessão'}
                </button>
                {d.reason==='session_access'&&<button className="button" disabled={busy} onClick={()=>{
                  if(confirm('Criar outra sessão sem apagar a anterior? Será necessário ler um novo QR e retomar a fila.'))void run('recover-profile')
                }}>Vincular nova sessão</button>}
              </>
            ) : (
              <div className="wa-actions">
                <button
                  className="button"
                  onClick={() => void run('close')}
                  disabled={busy}
                >
                  Encerrar e manter sessão
                </button>
                <small>
                  Para revogar o acesso, desconecte o aparelho no celular.
                </small>
              </div>
            )}
            {d.state === 'error' && (
              <p role="alert">
                Fila pausada. Confira o navegador, a rede e possíveis restrições
                no celular. Verifique envios incertos antes de reconectar. Não
                há reenvio automático.
              </p>
            )}
            {d.qr && (
              <>
                <p>
                  No celular, abra Aparelhos conectados → Conectar aparelho. Não
                  compartilhe o código.
                </p>
                <img
                  style={{ maxWidth: '100%' }}
                  src={d.qr}
                  alt="QR privado para vincular o WhatsApp"
                />
              </>
            )}
            <div className="wa-actions">
              <strong>
                {d.globalPause
                  ? 'Agência pausada'
                  : d.paused
                    ? 'Fila pausada'
                    : 'Fila ativa'}
              </strong>
              {ready && d.paused && (
                <button
                  className="button button--primary"
                  disabled={busy || d.globalPause}
                  onClick={() => void run('resume')}
                >
                  Retomar fila local
                </button>
              )}
              <span>
                {u.sent} de {u.limit} contatos hoje · {u.reserved} reservados
              </span>
              {u.sent + u.reserved >= u.limit && (
                <strong>
                  Limite atingido. Novos contatos aguardam o próximo dia
                  disponível.
                </strong>
              )}
            </div>
            <small>
              {!d.hours ? 'Fora do horário. ' : ''}Segunda a sexta das 9h às 18h
              e sábado das 9h às 12h, pelo relógio do PC. Intervalo de 60 a 180
              segundos.{' '}
              {u.next * 1000 > Date.now() &&
                'Próximo envio a partir de ' + when(u.next)}
            </small>
            <details>
              <summary>Limite diário compartilhado</summary>
              <form
                className="wa-actions"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run('limit')
                }}
              >
                <input
                  aria-label="Limite diário"
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={cap}
                  placeholder={String(u.limit)}
                  onChange={(e) => setCap(e.target.value)}
                />
                <button className="button" disabled={busy}>
                  Salvar limite
                </button>
              </form>
            </details>
          </div>
          {ready && (
            <div className="wa-box">
              <strong>
                Laboratório de atendimento · outro número seu
              </strong>
              <form
                className="wa-actions"
                onSubmit={(e) => {
                  e.preventDefault()
                  const fromPhone=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='from-phone'
                  if (!confirm('Confirmo que este número de teste é meu e autorizo o atendimento.')) return
                  const uncertain=d.test_session?.number===phone && d.test_session?.last_state==='uncertain'
                  if (uncertain && !confirm('Você conferiu a última entrega no outro celular? O envio incerto será registrado como revisado, sem reenvio automático.')) return
                  void run('test', { number: phone, commercial:true, from_phone:fromPhone, ack_uncertain:!!uncertain })
                }}
              >
                <input
                  aria-label="Número de teste"
                  placeholder="55 + DDD + número"
                  required
                  pattern="[0-9]{8,15}"
                  value={phone || ''}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                />
                <button className="button button--primary" disabled={busy || d.paused || d.globalPause}>
                  Iniciar teste comercial
                </button>
                <button type="submit" value="from-phone" className="button" disabled={busy || d.paused || d.globalPause}>
                  Iniciar pelo outro celular
                </button>
              </form>
              <p>Use um segundo número que seja seu. Funciona também fora do horário comercial, sem alterar seus leads ou contratar uma venda. Se ativar prévias online, publique somente dados fictícios; o deploy pode consumir créditos. Retome a agência e a fila local antes de iniciar.</p>
              {testNotice && <p role="status">{testNotice}</p>}
              {d.test_session && <div className="wa-box" role="status">
                <strong>+{d.test_session.number} · {d.test_session.phase==='closed'?'Teste concluído':d.test_session.phase==='awaiting_start'?'Aguardando código no WhatsApp':d.test_session.phase==='send_error'?'Falha no teste':labels[d.test_session.state]||d.test_session.state}</strong>
                {d.test_session.phase==='awaiting_start' ? <>
                  <p>No outro celular, abra uma conversa com a conta conectada (+{d.owner}) e envie exatamente esta mensagem:</p>
                  <p><strong>{d.test_session.reason}</strong></p>
                  <button type="button" className="button" onClick={async()=>{try{await navigator.clipboard.writeText(d.test_session!.reason||'');setTestNotice('Código copiado.')}catch{setTestNotice('Copie o código manualmente.')}}}>Copiar código</button>
                  <p>O agente enviará a saudação de teste após reconhecer o código. Nenhuma empresa real será acionada.</p>
                </> : <p>{d.test_session.last_state ? 'Última mensagem: '+(labels[d.test_session.last_state]||d.test_session.last_state):'Aguardando mensagem'}{d.test_session.reason?' · '+d.test_session.reason:''}</p>}
                {d.test_session.state==='test_sales' && d.test_session.phase!=='awaiting_start' && d.test_session.phase!=='closed' && <>
                  {(d.paused || d.globalPause) ? <p role="alert">Agente pausado. Retome a agência e a fila local para responder.</p> :
                    d.test_session.last_state==='received' && !d.test_session.reason ? <p role="status">Mensagem recebida, sem resposta registrada após ela. Envie uma nova pergunta; se persistir, confira o relógio do PC e o aviso do conector.</p> :
                    d.test_session.last_state==='queued' || d.test_session.last_state==='sending' ? <p role="status">Resposta aguardando o conector. O laboratório não depende do horário comercial.</p> : null}
                </>}
                <button className="button" type="button" onClick={()=>setPhone(d.test_session!.number)}>Reutilizar número</button>
              </div>}
              <p>Roteiro no segundo celular: “Quanto custa?” → “Quero ver a prévia” → “Serviços: corte, barba” → “Quero fechar por R$ 99”. Você também pode enviar uma mensagem de voz.</p>
              <div className="wa-box">
                <strong>Atendimento por áudio</strong>
                <p>A transcrição é ativada por padrão. O agente entende os áudios das conversas vinculadas e responde sempre em texto. O áudio é enviado ao Gemini para transcrição e não é salvo no banco. Usa a cota diária e pode consumir créditos. Se a transcrição falhar, você recebe um alerta de atendimento.</p>
                <button className="button" disabled={busy} onClick={async()=>{
                  if(!d.voice&&!confirm('Autorizo o processamento de áudio pelo Gemini para este atendimento.')) return
                  setBusy(true)
                  try {await request(path+'voice',{method:'POST',body:JSON.stringify({enabled:!d.voice})}); await query.refetch()}
                  catch(e){setTestNotice(e instanceof Error?e.message:'Não foi possível salvar áudio.')}
                  finally{setBusy(false)}
                }}>{d.voice?'Desativar atendimento por áudio':'Ativar atendimento por áudio'}</button>
                <span> {d.voice?'Ativado':'Desativado'}</span>
              </div>
              {d.sites.map((site,i)=><article key={i}>
                <strong>{site.name} · {labels[site.state]}</strong>
                {site.url && <p><a href={site.url} target="_blank" rel="noreferrer">{site.url}</a></p>}
                {site.note && <p>{site.note}</p>}
                {site.payment_state==='awaiting_payment' && <b>Conferir pagamento · R$ 99 em Clientes</b>}
              </article>)}
              <strong>Propostas automáticas · criação de site por R$ 99</strong>
              <p>Pedidos comerciais explícitos recebidos pelo WhatsApp iniciam atendimento mesmo sem busca anterior. Cumprimentos isolados e conversas pessoais não entram automaticamente. A fila e a agência precisam estar ativas para responder; os horários comerciais continuam valendo. O agente envia a prévia no WhatsApp e acompanha o interesse. Quando houver aceite, você assume a conversa. A prévia só é enviada após aprovação visual e verificação do link HTTPS. Sem Netlify ativo, a tarefa aguarda; não é enviada uma imagem isolada.</p>
              <button className="button" onClick={async()=>{
                try{await navigator.clipboard.writeText('https://wa.me/'+d.owner+'?text='+encodeURIComponent(d.invite));setNotice('Link de pedido copiado.')}
                catch{setNotice('Não foi possível copiar o link de pedido.')}
              }}>Copiar link para clientes</button>
              <details className="wa-box"><summary>Primeiro contato automático · {d.permissions} autorizações externas</summary>
                <p>Importe somente pedidos de proposta por WhatsApp já autorizados. Um por linha, com país, DDD, número e referência. O agente cruza esses registros com a fila por 30 dias. Com a fila ativa, o conector envia diretamente a mensagem da fila ou a saudação de Configurações. Use {'{{name}}'} para personalizar.</p>
                <form onSubmit={async e=>{
                  e.preventDefault()
                  const f=e.currentTarget
                  const entries=String(new FormData(f).get('rows')).trim().split(/\r?\n/).map(line=>{
                    const [number,...proof]=line.split(';')
                    return {number:number.replace(/\D/g,''),proof:proof.join(';').trim()}
                  })
                  if(entries.length>500||entries.some(x=>!/^\d{10,15}$/.test(x.number)||x.proof.length<5||x.proof.length>180)){
                    setNotice('Informe até 500 linhas com número e referência separados por ponto e vírgula.');return
                  }
                  setBusy(true)
                  try{
                    await request(path+'permissions',{method:'POST',body:JSON.stringify({owner:d.owner,confirmed:true,entries})})
                    f.reset();setNotice('Registros importados. A fila fará a correspondência automaticamente.');await query.refetch()
                  }catch{setNotice('Falha ao importar. Confira a conexão e os dados.')}finally{setBusy(false)}
                }}>
                  <textarea name="rows" required rows={4} style={{width:'100%'}} aria-label="Autorizações registradas" placeholder="55DDDNÚMERO; Pedido no formulário 123"/>
                  <button disabled={busy} className="button">Importar autorizações e ativar envios elegíveis</button>
                </form>
                <form className="wa-actions" onSubmit={async e=>{
                  e.preventDefault()
                  const number=String(new FormData(e.currentTarget).get('number'))
                  await run('revoke',{number})
                }}>
                  <input required pattern="[0-9]{10,15}" name="number" aria-label="Número a retirar" placeholder="55 + DDD + número"/>
                  <button className="button" disabled={busy}>Retirar autorização</button>
                </form>
              </details>
              <details><summary>Opção manual para autorizações externas</summary>
              {!d.candidates.length && (
                <p>
                  Aguardando leads elegíveis da fila de uma missão ativa, com
                  WhatsApp e sem contato anterior.
                </p>
              )}
              {d.candidates.map((c) => (
                <details key={c.key}>
                  <summary>
                    {c.name} · +{c.number}
                  </summary>
                  <p>{c.body}</p>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          'A empresa autorizou receber esta mensagem pelo WhatsApp? Confirmar coloca o texto na fila de envio automático.',
                        )
                      )
                        void run('authorize', c)
                    }}
                  >
                    Confirmar autorização e enfileirar
                  </button>
                </details>
              ))}
              </details>
            </div>
          )}
          {!!(d.lookup_wait?.length||d.recoveries?.length)&&<div className="wa-box">
            <strong>Recuperação de contatos</strong>
            {d.lookup_wait?.map(r=><article key={r.number}><b>{r.name||r.number}</b><p>Consulta pendente · tentativa {r.attempts}/3 · nova verificação após {when(r.next_at)}. Nenhum envio realizado.</p></article>)}
            {d.recoveries?.map(r=><article key={r.id}><b>{r.name}</b><p>{r.reason}</p><a href={'https://wa.me/'+r.number} target="_blank" rel="noreferrer">Abrir WhatsApp</a>{' '}
            <button className="button button--primary" disabled={busy||!ready} onClick={()=>void returnChat(r,'manual_contact')}>Devolver atendimento ao agente</button>{' '}
            {r.message_kind==='initial'&&<button className="button" disabled={busy||!ready} onClick={()=>void returnChat(r,'retry_initial')}>Tentar primeiro envio novamente</button>}</article>)}
          </div>}
          <div className="wa-box">
            <strong>Histórico local · mais recentes primeiro</strong>
            {!d.messages.length && (
              <p>
                Aqui aparecem somente mensagens de conversas vinculadas e testes
                do conector.
              </p>
            )}
            {d.messages.map((m) => (
              <article key={m.id}>
                <small>
                  {when(m.processed || m.created)} · +{m.number} ·{' '}
                  {labels[m.state]} · {labels[m.chat]}{m.voice_in==='transcribed'?' · Áudio transcrito':m.voice_in==='unavailable'?' · Áudio indisponível':''}{m.voice_out==='sent'?' · Resposta por voz':m.voice_out==='fallback'?' · Voz indisponível; texto usado':m.voice_out==='uncertain'?' · Envio de áudio incerto':''}
                </small>
                <p>{m.body}</p>
                {ready && m.chat === 'active' && (
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          'Cancelar a fila deste contato e assumir a conversa no celular?',
                        )
                      )
                        void run('takeover', { number: m.number })
                    }}
                  >
                    Assumir no celular
                  </button>
                )}
              </article>
            ))}
            <div className="wa-actions">
              {!!before && (
                <button className="button" onClick={() => setBefore(0)}>
                  Mais recentes
                </button>
              )}
              {d.messages.length === 50 && (
                <button
                  className="button"
                  onClick={() => setBefore(d.messages[49].id)}
                >
                  Anteriores
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
