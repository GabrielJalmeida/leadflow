import { LocalWhatsApp } from './LocalWhatsApp'
import { ConnectionAgent } from './ConnectionAgent'
import { OpenRegular } from '@fluentui/react-icons'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type WhatsAppConnection } from '../lib/api'
import type { LeadCard } from '../lib/types'
import { AgentOptions, TunnelOptions, Inbox } from './WhatsAppDesk'
import { WhatsAppSettings } from './WhatsAppSettings'

const connectionKey = ['whatsapp-connection']
const secrets = { token: 'Token de acesso', secret: 'Chave secreta do app (App Secret)', verify: 'Token de verificação do webhook' }
const blank = { token: '', secret: '', verify: '' }

const metaApps = 'https://developers.facebook.com/apps/'
const shortcutKey = 'leadflow.meta.appId'

function appIdFrom(value: string) {
  const input = value.trim()
  if (/^[0-9]{1,32}$/.test(input)) return input
  try {
    const url = new URL(input)
    if (url.origin === 'https://developers.facebook.com' && !url.username && !url.password)
      return url.pathname.match(/^\/apps\/([0-9]{1,32})(?:\/|$)/)?.[1] ?? ''
  } catch { /* Incomplete URL */ }
  return ''
}

function MetaGuide({ id, onChange }: { id: string; onChange: (id: string) => void }) {
  const [input, setInput] = useState('')
  const [message, setMessage] = useState('')
  function save(next: string) {
    onChange(next)
    setInput('')
    try {
      if (next) localStorage.setItem(shortcutKey, next)
      else localStorage.removeItem(shortcutKey)
      setMessage(next ? 'Atalho salvo neste navegador.' : 'Atalho removido.')
    } catch { setMessage('Alteração válida apenas nesta tela. O navegador bloqueou o armazenamento.') }
  }
  return <section className="wa-box">
    <div className="wa-actions">
      <h3>1 · Abra seu app na Meta</h3>
      <a className="button button--primary" href={id ? metaApps + id + '/dashboard/' : metaApps} target="_blank" rel="noopener noreferrer">
        {id ? 'Abrir meu app na Meta' : 'Abrir painel da Meta'} <OpenRegular aria-hidden="true"/>
      </a>
      {id && <a href={metaApps} target="_blank" rel="noopener noreferrer">Ver todos os apps <OpenRegular aria-hidden="true"/></a>}
    </div>
    <p>{!id && 'Escolha seu aplicativo. '}Em <strong>Casos de uso</strong>, abra <strong>Conectar-se com os clientes pelo WhatsApp → Personalizar → Etapa 1. Experimente</strong>. Comece com o número de teste.</p>
    <details>
      <summary>{id ? 'Alterar atalho do app ' + id : 'Opcional · Abrir meu app direto na próxima vez'}</summary>
      <p>Cole o endereço do painel aberto em developers.facebook.com/apps/ ou o ID do aplicativo. Só o ID do app fica salvo neste navegador. Não cole tokens.</p>
      <form onSubmit={event => {event.preventDefault(); const next = appIdFrom(input); if (next) save(next)}}>
        <div className="wa-actions">
          <input aria-label="URL do painel ou ID do aplicativo da Meta" placeholder="URL do painel ou ID do app" autoComplete="off" value={input} onChange={e => {setInput(e.target.value); setMessage('')}} />
          <button className="button" disabled={!appIdFrom(input)}>Salvar atalho</button>
          {id && <button className="button" type="button" onClick={() => save('')}>Remover atalho</button>}
        </div>
        {input && !appIdFrom(input) && <p role="alert">Use o endereço do painel do aplicativo ou seu ID numérico.</p>}
      </form>
      <span role="status">{message}</span>
    </details>
  </section>
}

function callbackUrl(input: string) {
  try {
    const url = new URL(input.trim())
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        !['/', '/webhooks/whatsapp'].includes(url.pathname) || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return ''
    return url.origin + '/webhooks/whatsapp'
  } catch { return '' }
}

export function WhatsAppConnectionPanel({onOpen, onSetup,inboxFirst,localFirst}: {localFirst?:boolean;inboxFirst?:boolean;onOpen: (lead: LeadCard) => void; onSetup: () => void}) {
  const [tab, setTab] = useState<'connect' | 'agent' | 'inbox' | 'local'>(localFirst?'local':inboxFirst?'inbox':'connect')
  useEffect(()=>{if(localFirst)setTab('local');else if(inboxFirst)setTab('inbox');else setTab('connect')},[localFirst,inboxFirst])
  const [metaId, setMetaId] = useState(() => {
    try { return appIdFrom(localStorage.getItem(shortcutKey) ?? '') } catch { return '' }
  })
  const query = useQuery({ queryKey: connectionKey, queryFn: api.connection, refetchInterval: 5000 })
  const status=useQuery({queryKey:['whatsapp-settings'],queryFn:api.whatsAppSettings,refetchInterval:10000})
  const session=query.data?.signals
  const step=!query.data?.configured?'number':!session?.checked?'check':!session.challenge&&!session.incoming?'callback':!session.incoming?'inbound':!status.data?.enabled?'activate':'inbox'
  const guide={
    number:['Vincule o número','Use as credenciais do número na Meta. Se o cadastro exigir remover sua conta do celular, interrompa e confira as opções de coexistência.','Ver campos'],
    check:['Conferir acesso','As credenciais estão salvas. Verifique o número para confirmar o acesso nesta sessão.','Ir à verificação'],
    callback:['Conferir recebimento','Nenhuma verificação ou mensagem foi observada nesta sessão. Se o endereço mudou, atualize o callback na Meta.','Ver endereço e token'],
    inbound:['Aguardando mensagem','A verificação chegou. Confira a inscrição e use uma conversa de teste para validar o recebimento.','Ver inscrição'],
    activate:['Mensagem recebida','Confira a oferta e ative as respostas quando estiver pronto.','Agente e oferta'],
    inbox:['Mensagem recebida nesta sessão','Confira o vínculo de cada conversa e assuma as pendências.','Ver conversas']
  }[step]
  return <section className="results-surface wa-connect">
    <header className="results-toolbar"><h2>WhatsApp Business</h2>

    </header>
    <div className="worklist-filters" role="group" aria-label="WhatsApp">
      <button className="button" aria-pressed={tab==='connect'} onClick={() => setTab('connect')}>Conexão</button>
      <button className="button" aria-pressed={tab==='local'} onClick={() => setTab('local')}>WhatsApp local · QR</button>
      <button className="button" aria-pressed={tab==='agent'} onClick={() => setTab('agent')}>Agente e oferta</button>
      <button className="button" aria-pressed={tab==='inbox'} onClick={() => setTab('inbox')}>Conversas</button>
    </div>
    {query.isError && <p role="alert">{query.error.message} <button className="button" onClick={() => void query.refetch()}>Tentar de novo</button></p>}
    <div hidden={tab !== 'connect'} className="wa-stack">
      {query.data && <ConnectionAgent data={query.data} metaId={metaId} activate={()=>setTab('agent')} />}
      <details><summary style={{cursor:'pointer'}}>Configuração manual e ferramentas avançadas</summary>
      {query.data && <div className="project-note wa-guide">
        <strong>{guide[0]}</strong><p>{guide[1]}</p>
        <button className="button button--primary" onClick={()=>{
          if(step==='activate'||step==='inbox'){setTab(step==='activate'?'agent':'inbox');return}
          const target=document.getElementById('wa-'+step)
          if(target instanceof HTMLDetailsElement)target.open=true
          target?.scrollIntoView({block:'center',behavior:'auto'})
          target?.focus({preventScroll:true})
        }}>{guide[2]}</button>
      </div>}
      <MetaGuide id={metaId} onChange={setMetaId} />
      {query.data ? <ConnectionEditor metaId={metaId} data={query.data} /> : query.isPending && <p>Consultando conexão…</p>}
      {query.data?.configured && <button className="button button--primary" onClick={() => setTab('agent')}>Configurar atendimento →</button>}
      </details>
    </div>
    {tab === 'local' && <LocalWhatsApp />}
    {tab === 'agent' && <><AgentOptions onSetup={onSetup} /><WhatsAppSettings /></>}
    {tab === 'inbox' && <Inbox pendingFirst={inboxFirst} onOpen={onOpen} onConnect={() => setTab('connect')} />}
  </section>
}

function ConnectionEditor({ data, metaId }: { data: WhatsAppConnection; metaId: string }) {
  const app = metaId ? metaApps + metaId + '/' : metaApps
  const cache = useQueryClient()
  const [phone, setPhone] = useState(data.phone_id)
  const [version, setVersion] = useState(data.version)
  const [values, setValues] = useState(() => data.configured ? blank : {...blank, verify: crypto.randomUUID().replaceAll('-', '')})
  const [recentToken, setRecentToken] = useState('')
  const [domain, setDomain] = useState('')
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [copyNotice, setCopyNotice] = useState('')
  const [editing, setEditing] = useState(!data.configured)
  const callback = callbackUrl(domain)
  const same = data.configured && phone === data.phone_id
  const { signals } = data

  async function run(action: string, request: () => Promise<WhatsAppConnection>, success: string) {
    setBusy(action)
    setNotice('')
    setError('')
    try {
      const next = await request()
      await cache.cancelQueries({ queryKey: connectionKey })
      cache.setQueryData(connectionKey, next)
      if (action === 'save' || action === 'remove') {
        setRecentToken(action === 'save' ? values.verify : '')
        setValues(blank)
        setPhone(next.phone_id)
        setVersion(next.version)
        setAccount('')
        setCopyNotice('')
        setEditing(!next.configured)
        for (const key of ['whatsapp-settings', 'whatsapp-thread']) void cache.invalidateQueries({ queryKey: [key] })
      }
      setNotice(success)
      if (action === 'save') {
        setBusy('check')
        cache.setQueryData(connectionKey, await api.checkConnection())
        setNotice('Número confirmado. Configure o recebimento de mensagens abaixo.')
      }
      if (action === 'remove') void cache.invalidateQueries({queryKey: ['wa-tunnel']})
    } catch (reason) {
      setNotice('')
      setError(reason instanceof Error ? reason.message : 'Não foi possível concluir.')
      void cache.invalidateQueries({ queryKey: connectionKey })
    } finally { setBusy('') }
  }

  async function copy(value: string, message: string) {
    try { await navigator.clipboard.writeText(value); setCopyNotice(message) }
    catch { setCopyNotice('Selecione o campo e copie com Ctrl+C.') }
  }

  return <>
    <div className="wa-monitor">
      {([['Número na Meta', signals.checked, signals.number || (data.configured ? 'Verificar número' : 'Aguardando credenciais')],
         ['Verificação do webhook', signals.challenge, signals.challenge ? 'Solicitação recebida' : 'Aguardando verificação'],
         ['Última mensagem assinada', signals.incoming, signals.incoming ? 'Recebida' : 'Aguardando mensagem']] as const).map(([label, time, detail]) =>
        <div key={label} data-ok={!!time}><small>{label}</small><strong>{detail}</strong>
          {time && <small>{new Date(time).toLocaleString('pt-BR')}</small>}</div>)}
    </div>
    <p className="settings-help">Indicadores desta sessão. Deixe o LeadFlow aberto para receber as mensagens.</p>
    <fieldset id="wa-number" tabIndex={-1} disabled={!!busy} className="wa-box">
      <h3>2 · Conecte o número</h3>
      {data.source === 'error' && <p role="alert">O Windows não conseguiu abrir o cofre. Confira o usuário do Windows antes de substituir as credenciais.</p>}
      {data.configured && <div className="wa-actions">
        <span>{signals.name && signals.name + ' · '}ID {data.phone_id} · {data.version} · {data.source === 'windows' ? 'Cofre do Windows' : 'Terminal'}</span>
        <button id="wa-check" className="button button--primary" onClick={() => void run('check', api.checkConnection, 'A Meta confirmou o acesso ao número.')}>{busy === 'check' ? 'Consultando…' : 'Verificar número na Meta'}</button>
        {data.windows && <button className="button" onClick={() => {setEditing(!editing); setValues(blank); setPhone(data.phone_id); setVersion(data.version); setCopyNotice('')}}>{editing ? 'Cancelar edição' : 'Editar credenciais'}</button>}
        {data.windows && <button className="button" onClick={() => {
          if (window.confirm('Remover as credenciais locais, desativar o atendimento e cancelar envios em fila? As variáveis do terminal também serão ignoradas.')) void run('remove', api.disconnect, 'Conexão local removida.')
        }}>Desconectar</button>}
      </div>}
      {!data.windows && <p>O cofre está disponível no Windows. Em outros sistemas, configure as variáveis indicadas no README.</p>}
      {editing && data.windows && <form onSubmit={event => {
        event.preventDefault()
        void run('save', () => api.saveConnection({phone_id: phone, version, ...values}), 'Credenciais salvas. Consultando a Meta…')
      }}>
        <p>Na Etapa 1, copie o <strong>Phone Number ID</strong> e clique em <strong>Gerar token</strong>. O token de teste é temporário. Use a versão exibida no exemplo da API.</p>
        <div className="wa-fields">
          <label className="field"><span>ID do número (Phone Number ID)</span><input required inputMode="numeric" pattern="[0-9]{1,32}" value={phone} onChange={e => setPhone(e.target.value.trim())} placeholder="ID fornecido pela Meta" /></label>
          <label className="field"><span>Versão da Graph API</span><input required pattern="v[0-9]{1,3}[.][0-9]{1,2}" value={version} onChange={e => setVersion(e.target.value.trim())} placeholder="Ex. v27.0" /></label>
        </div>
        {(Object.keys(secrets) as (keyof typeof secrets)[]).map(key => <label key={key} className="field"><span>{secrets[key]}</span>
          {key === 'secret' && <small>Configurações do app → Básico → Mostrar. <a href={metaId ? app + 'settings/basic/' : metaApps} target="_blank" rel="noopener noreferrer">{metaId ? 'Abrir configurações básicas' : 'Escolher app na Meta'} <OpenRegular aria-hidden="true"/></a></small>}
          {key === 'verify' && <small>O LeadFlow gera este valor na primeira configuração. Copie-o para a etapa de recebimento.</small>}
          <input required={!same} type="password" autoComplete="new-password" value={values[key]} placeholder={same ? 'Em branco para manter o valor salvo' : ''} onChange={e => {setValues({...values, [key]: e.target.value.trim()}); setCopyNotice('')}} />
        </label>)}
        <div className="wa-actions">
          <button type="button" className="button" onClick={() => {setValues({...values, verify: crypto.randomUUID().replaceAll('-', '')}); setCopyNotice('Copie o token antes de salvar e cole no campo Verificar token da Meta.')}}>Gerar token de verificação</button>
          <button type="button" className="button" disabled={!values.verify} onClick={() => void copy(values.verify, 'Token copiado. Cole em Verificar token na Meta.')}>Copiar token</button>
          <span role="status">{copyNotice}</span>
        </div>
        <p>O Windows protege os segredos na sua conta. Trocar de número pausa o atendimento e cancela envios pendentes.</p>
        <button className="button button--primary">{busy === 'save' ? 'Salvando…' : 'Salvar e verificar número'}</button>
      </form>}
    </fieldset>
    {notice && <p role="status" className="installation-feedback">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    <fieldset id="wa-callback" tabIndex={-1} className="wa-box" disabled={!!busy}>
      <div className="wa-actions"><h3>3 · Receba mensagens</h3>
        <a className="button" href={metaId ? app + 'dashboard/' : metaApps} target="_blank" rel="noopener noreferrer">Voltar à Meta <OpenRegular aria-hidden="true"/></a>
      </div>
      <p>No caso de uso do WhatsApp, abra <strong>Etapa 2. Configuração da produção → Configurar webhooks</strong>. Deixe essa tela aberta para colar os dois dados abaixo.</p>
      <TunnelOptions configured={data.configured} />
      <details><summary>Usar meu endereço HTTPS fixo</summary>
      <p>Encaminhe apenas GET e POST de /webhooks/whatsapp do seu domínio HTTPS para o mesmo caminho no LeadFlow local. Use o endereço público do túnel ou servidor abaixo.</p>
      <label className="field"><span>Domínio público</span><input type="url" value={domain} placeholder="https://seu-dominio.com" onChange={e => {setDomain(e.target.value);setCopyNotice('')}} /></label>
      {domain && !callback && <p role="alert">Informe a origem HTTPS pública sem parâmetros ou caminhos adicionais.</p>}
      {callback && <div className="wa-actions"><code>{callback}</code><button className="button" onClick={() => void copy(callback, 'URL de callback copiada.')}>Copiar URL de callback</button></div>}
      </details>
      {recentToken && !editing && <div className="wa-actions">
        <button className="button" onClick={() => void copy(recentToken, 'Token copiado. Cole em Verificar token na Meta.')}>Copiar token de verificação</button>
        <button className="button" onClick={() => {setRecentToken(''); setCopyNotice('')}}>Esquecer cópia temporária</button>
        <span>Disponível até sair desta tela.</span>
      </div>}
      {data.configured && data.windows && !editing && !recentToken && <button className="button" onClick={() => {
        setValues({...blank, verify: crypto.randomUUID().replaceAll('-', '')})
        setEditing(true)
        setCopyNotice('Novo token gerado. Copie, salve e atualize na Meta.')
        document.querySelector('.wa-connect')?.scrollIntoView({block: 'start'})
      }}>Gerar novo token se perdi o anterior</button>}
      {!editing && copyNotice && <span role="status">{copyNotice}</span>}
      <p>Em Configurar webhooks na Meta, cole a URL e o token de verificação, clique em Verificar e salvar e assine o campo <code>messages</code>.</p>
      <details id="wa-inbound" tabIndex={-1}><summary>Vincular o app à conta comercial (WABA)</summary>
        <p>Se o app ainda não estiver inscrito na conta, use o ID da conta de mensagens. A Meta exige permissão de gerenciamento do WhatsApp. A inscrição vale para a conta inteira.</p>
        <div className="wa-actions"><input aria-label="ID da conta de mensagens" placeholder="ID da conta de mensagens" value={account} onChange={e => setAccount(e.target.value.trim())} />
        <button className="button" disabled={!data.configured || !/^[0-9]{1,32}$/.test(account)} onClick={() => void run('subscribe', () => api.subscribeConnection(account), 'Inscrição confirmada pela Meta.')}>{busy === 'subscribe' ? 'Vinculando…' : 'Inscrever app na conta'}</button></div>
        {signals.subscribed && <p>Inscrição confirmada nesta sessão.</p>}
        {error && <p role="alert">{error}</p>}
      </details>
    </fieldset>
  </>
}
