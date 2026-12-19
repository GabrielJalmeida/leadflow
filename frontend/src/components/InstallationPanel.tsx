import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { InstallationPreferences, InstallationProvider, InstallationStatus } from '../lib/types'

const providerNames: Record<InstallationProvider, string> = {
  gemini: 'Gemini', tavily: 'Tavily', brave: 'Brave', outscraper: 'Outscraper',
}
const keyOrigins = { environment: 'Variável de ambiente', dotenv: 'Arquivo .env', protected: 'Cofre do Windows', missing: 'Chave ausente' }
const steps = ['Conexões e limites', 'Dados e backup', 'Concluir'] as const
type Message = { text: string; error: boolean }

type Props = {
  installation?: InstallationStatus
  failed: boolean
  onRefresh: () => Promise<unknown>
  onFinish: () => void
}
type RunAction = (action: () => Promise<unknown>, message: string, after?: () => void) => Promise<void>

export function InstallationPanel({ installation, failed, onRefresh, onFinish }: Props) {
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Message>()
  const [backup, setBackup] = useState('')
  useEffect(() => {
    if (installation?.data.problem) setStep(1)
  }, [installation?.data.problem])

  const run: RunAction = async (action, message, after) => {
    if (busy) return
    setBusy(true)
    setFeedback(undefined)
    try {
      await action()
      await onRefresh()
      setFeedback({ text: message, error: false })
      after?.()
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : 'A operação não foi concluída.', error: true })
    } finally {
      setBusy(false)
    }
  }

  return <section className="results-surface installation-panel" aria-label="Configurar LeadFlow">
    <header className="results-toolbar"><h2>Configurar LeadFlow</h2></header>
    {!installation ? <div className="installation-content" role="status">
      {failed ? <>Não foi possível consultar a instalação. <button className="button button--quiet" onClick={() => void onRefresh()}>Tentar novamente</button></> : 'Carregando diagnóstico…'}
    </div> : <>
      <nav className="installation-steps" aria-label="Etapas da configuração">
        {steps.map((label, index) => <button type="button" className="button button--quiet" key={label}
          aria-current={step === index ? 'step' : undefined} disabled={busy}
          onClick={() => { setStep(index); setFeedback(undefined) }}>{label}</button>)}
      </nav>
      <div className="installation-content" aria-busy={busy}>
        {step === 0 && <>
          <Providers installation={installation} busy={busy} run={run} />
          <Limits settings={installation.preferences} busy={busy} run={run} />
        </>}
        {step === 1 && <DataPanel installation={installation} busy={busy} run={run} backup={backup} onBackup={setBackup} />}
        {step === 2 && <>
          <h3>Instalação local</h3>
          <dl className="installation-details">
            <div><dt>Python</dt><dd>{installation.python.version}</dd></div>
            <div><dt>Auditoria com navegador</dt><dd>{installation.python.browser_audit ? 'Playwright detectado' : 'Playwright opcional não encontrado'}</dd></div>
            <div><dt>Banco ativo</dt><dd>{installation.data.database}</dd></div>
          </dl>
          {installation.data.problem && <p role="alert">{installation.data.problem}</p>}
          {!Object.entries(installation.providers).some(([key, info]) => key !== 'gemini' && info.configured) &&
            <p>A biblioteca, as propostas e o Pipeline ficam disponíveis. Para buscar novas empresas, configure Tavily, Brave ou Outscraper.</p>}
          <button type="button" className="button button--primary" disabled={busy || Boolean(installation.data.problem)}
            onClick={() => void run(api.finishInstallation, 'Configuração concluída.', onFinish)}>Concluir e abrir LeadFlow</button>
        </>}
        {feedback && <p className={`installation-feedback ${feedback.error ? 'installation-feedback--error' : ''}`} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
      </div>
    </>}
  </section>
}

function Providers({ installation, busy, run }: {
  installation: InstallationStatus; busy: boolean; run: RunAction
}) {
  const [editing, setEditing] = useState<InstallationProvider>()
  const [key, setKey] = useState('')

  return <section className="installation-section" aria-label="Conexões dos provedores">
    <h3>Provedores de pesquisa e IA</h3>
    {!installation.secure_storage && <p>Neste sistema, as chaves podem ser fornecidas pela variável de ambiente ou pelo .env. O cofre integrado usa a conta do Windows.</p>}
    {installation.credential_error && <div className="installation-feedback installation-feedback--error" role="alert">
      <p>{installation.credential_error}</p>
      {installation.secure_storage && <button type="button" className="button button--quiet" disabled={busy}
        onClick={() => void run(api.recoverKeys, 'Cofre anterior preservado para recuperação. Você já pode recadastrar as chaves.')}>Preservar cofre antigo e recadastrar</button>}
    </div>}
    <ul className="installation-providers">
      {(Object.keys(providerNames) as InstallationProvider[]).map(provider => {
        const info = installation.providers[provider]
        const name = providerNames[provider]
        return <li key={provider}>
          <div><strong>{name}</strong><span>{keyOrigins[info.source]}</span></div>
          <div className="composer-actions">
            {installation.secure_storage && info.source !== 'environment' &&
              <button type="button" className="button button--quiet" disabled={busy} aria-label={`Editar chave de ${name}`}
                onClick={() => { setEditing(provider); setKey('') }}>Editar chave</button>}
            {info.source === 'protected' && <button type="button" className="button button--quiet" disabled={busy}
              aria-label={`Remover chave protegida de ${name}`}
              onClick={() => void run(() => api.removeProviderKey(provider), `Chave protegida do ${name} removida. Confira a origem disponível.`)}>Remover</button>}
            <button type="button" className="button button--quiet" disabled={busy || !info.configured}
              aria-label={`Testar ${name}`} onClick={() => void run(async () => {
                const result = await api.testProvider(provider)
                if (!result.ok) throw new Error(`${name}: ${result.message}`)
              }, `Conexão com ${name} confirmada.`)}>Testar</button>
          </div>
          {editing === provider && <form className="installation-key" onSubmit={event => {
            event.preventDefault()
            const supplied = key
            setKey('')
            void run(() => api.saveProviderKey(provider, supplied), `Chave do ${name} salva no cofre do Windows.`, () => setEditing(undefined))
          }}>
            <label className="field"><span>Nova chave de {name}</span><input type="password" autoComplete="new-password" maxLength={512}
              value={key} disabled={busy} onChange={event => setKey(event.target.value)} /></label>
            <button className="button button--primary" type="submit" disabled={busy || !key.trim()}>Salvar chave</button>
            <button className="button button--quiet" type="button" disabled={busy} onClick={() => { setEditing(undefined); setKey('') }}>Cancelar</button>
          </form>}
        </li>
      })}
    </ul>
    <p className="settings-help">Cada botão Testar verifica apenas o provedor escolhido. O Brave usa uma consulta curta e pode consumir uma chamada.</p>
  </section>
}

function Limits({ settings, busy, run }: { settings: InstallationPreferences; busy: boolean; run: RunAction }) {
  const [values, setValues] = useState(settings)
  useEffect(() => setValues(settings), [settings])
  return <form className="installation-section" onSubmit={event => {
    event.preventDefault()
    void run(() => api.saveInstallationPreferences(values), 'Preferências salvas para as próximas pesquisas.')
  }}>
    <h3>Padrões de pesquisa</h3>
    <div className="installation-grid">
      <label className="field"><span>Provedor padrão</span><select disabled={busy} value={values.provider}
        onChange={event => setValues(current => ({ ...current, provider: event.target.value as InstallationPreferences['provider'] }))}>
        <option value="auto">Automático</option><option value="tavily">Tavily</option><option value="brave">Brave</option><option value="outscraper">Outscraper</option>
      </select></label>
      <label className="field"><span>Teto de buscas externas</span><input type="number" disabled={busy} min={1} max={50} required value={values.search_cap || ''}
        onChange={event => setValues(current => ({ ...current, search_cap: Number(event.target.value) }))} /></label>
      <label className="field"><span>Teto de chamadas de IA</span><input type="number" disabled={busy} min={1} max={100} required value={values.llm_cap || ''}
        onChange={event => setValues(current => ({ ...current, llm_cap: Number(event.target.value) }))} /></label>
    </div>
    <button className="button button--primary" disabled={busy} type="submit">Salvar padrões de pesquisa</button>
  </form>
}

function DataPanel({ installation, busy, run, backup, onBackup }: {
  installation: InstallationStatus; busy: boolean; run: RunAction; backup: string; onBackup: (path: string) => void
}) {
  const [mode, setMode] = useState<'move' | 'restore' | 'new' | 'select'>('move')
  const [path, setPath] = useState('')
  const [release, setRelease] = useState<Awaited<ReturnType<typeof api.checkDesktopUpdates>>>()
  const [checkingRelease, setCheckingRelease] = useState(false)
  const [releaseError, setReleaseError] = useState('')
  const [diagnosticReport, setDiagnosticReport] = useState('')
  const [diagnosticNotice, setDiagnosticNotice] = useState('')
  const [diagnosing, setDiagnosing] = useState(false)
  const data = installation.data

  async function createDiagnostic() {
    setDiagnosing(true)
    setDiagnosticNotice('')
    try {
      const report = JSON.stringify(await api.setupDiagnostics(), null, 2)
      setDiagnosticReport(report)
      try {
        await navigator.clipboard.writeText(report)
        setDiagnosticNotice('Relatório copiado. Ele não inclui dados dos leads, caminhos ou credenciais.')
      } catch {
        setDiagnosticNotice('Copie o conteúdo exibido abaixo. Ele não inclui dados dos leads, caminhos ou credenciais.')
      }
    } catch (error) {
      setDiagnosticNotice(error instanceof Error ? error.message : 'Não foi possível gerar o relatório.')
    } finally {
      setDiagnosing(false)
    }
  }

  return <>
    <section className="installation-section" aria-label="Versão e atualizações">
      <h3>Versão e atualizações</h3>
      <p>Versão instalada: <strong>{installation.version}</strong>. A consulta é manual e não baixa nem substitui o executável.</p>
      <button type="button" className="button button--quiet" disabled={checkingRelease || busy} onClick={() => {
        setCheckingRelease(true); setReleaseError('')
        void api.checkDesktopUpdates().then(setRelease).catch(error => setReleaseError(error instanceof Error ? error.message : 'Não foi possível consultar as versões.')).finally(() => setCheckingRelease(false))
      }}>{checkingRelease ? 'Consultando GitHub…' : 'Verificar versão publicada'}</button>
      {releaseError && <p className="installation-feedback--error" role="alert">{releaseError}</p>}
      {release?.status === 'no_release' && <p role="status">{release.message}</p>}
      {release?.release && <div className="installation-feedback" role="status">
        <strong>{release.status === 'update_available' ? `Atualização disponível: ${release.release.name}`
          : release.status === 'current' ? `Você já está na versão ${release.release.version}`
            : release.status === 'local_newer' ? 'A versão instalada é mais nova que o último pacote publicado'
              : `Último pacote: ${release.release.name}`}</strong>
        <p>Local {release.current_version} · publicado {release.release.version} · {release.release.published_at ? new Date(release.release.published_at).toLocaleDateString('pt-BR') : 'data não informada'}</p>
        <div className="installation-release-links">
          {release.release.package_url && <a className="button button--primary" href={release.release.package_url} target="_blank" rel="noreferrer">Baixar pacote Windows x64</a>}
          {release.release.checksum_url && <a className="button button--quiet" href={release.release.checksum_url} target="_blank" rel="noreferrer">Baixar SHA-256</a>}
          <a className="button button--quiet" href={release.release.url} target="_blank" rel="noreferrer">Notas do release</a>
        </div>
        {release.status === 'unavailable' && <p>A versão do pacote não pôde ser comparada automaticamente; confira as notas antes de atualizar.</p>}
        {!release.release.checksum_url ? <p>Este release não publicou arquivo de checksum.</p>
          : <p>Para conferir o ZIP no Windows, execute <code>certutil -hashfile caminho-do-arquivo.zip SHA256</code> e compare com o arquivo baixado.</p>}
        <p>Faça um backup antes de atualizar. O banco não inclui as chaves protegidas no cofre do Windows.</p>
      </div>}
    </section>
    <section className="installation-section" aria-label="Banco e backup">
      <h3>Banco e backup</h3>
      {data.problem && <p className="installation-feedback--error" role="alert">{data.problem}</p>}
      <dl className="installation-details">
        <div><dt>Banco em uso</dt><dd>{data.database}</dd></div>
        {data.metadata && <div><dt>Conteúdo</dt><dd>{data.metadata.leads} leads · estrutura {data.metadata.schema}</dd></div>}
        <div><dt>Pasta de backup</dt><dd>{data.backup_directory}</dd></div>
        {data.previous_database && <div><dt>Banco anterior</dt><dd>{data.previous_database}</dd></div>}
      </dl>
      <button type="button" className="button button--primary" disabled={busy || !!data.problem || !data.metadata}
        onClick={() => void run(async () => onBackup((await api.createBackup()).path), 'Backup SQLite criado.')}>Criar backup agora</button>
      {backup && <p className="installation-path">{backup}</p>}
      <div className="installation-diagnostic">
        <h4>Diagnóstico para suporte</h4>
        <p>Gera um resumo técnico local sem incluir nomes de leads, mensagens, caminhos de arquivos ou chaves.</p>
        <button type="button" className="button button--quiet" disabled={diagnosing} onClick={() => void createDiagnostic()}>
          {diagnosing ? 'Gerando diagnóstico…' : 'Gerar e copiar diagnóstico'}
        </button>
        {diagnosticNotice && <p role="status">{diagnosticNotice}</p>}
        {diagnosticReport && <details><summary>Ver relatório para copiar manualmente</summary>
          <textarea readOnly rows={10} value={diagnosticReport} aria-label="Relatório técnico de diagnóstico" />
        </details>}
      </div>
      {(data.problem || installation.credential_error || !data.backups.length) && <div className="installation-feedback">
        <strong>Próximo passo recomendado</strong>
        {data.problem ? <p>O banco ativo apresentou um problema. Crie uma cópia se possível, selecione um backup válido abaixo e restaure em uma nova base.</p>
          : installation.credential_error ? <p>O cofre do Windows precisa de recuperação. Preserve o arquivo antigo e recadastre as chaves antes de buscar leads.</p>
            : <p>Ainda não existe backup local. Crie um antes de atualizar o executável ou mover os dados.</p>}
      </div>}
      <details><summary>Pastas auxiliares</summary><dl className="installation-details">
        <div><dt>Cache</dt><dd>{data.cache}</dd></div><div><dt>Logs</dt><dd>{data.logs}</dd></div>
        <div><dt>Artefatos</dt><dd>{data.artifacts}</dd></div>
      </dl></details>
    </section>
    <section className="installation-section" aria-label="Gerenciar banco de dados">
      <h3>Gerenciar banco de dados</h3>
      {data.env_override && <p>O endereço ativo vem de LEADFLOW_DB. O backup está disponível. A troca de banco pelo assistente requer iniciar sem essa variável.</p>}
      {data.pending && <div className="installation-feedback" role="status">
        <strong>{data.pending.mode === 'new' ? 'Nova base agendada' : data.pending.mode === 'select' ? 'Troca de base agendada' : 'Cópia agendada'}</strong>
        <p className="installation-path">{data.pending.path}</p>
        <p>Feche o CMD do servidor com Ctrl+C e abra o LeadFlow novamente para ativar a cópia.</p>
        {data.pending_error && <p role="alert">{data.pending_error}</p>}
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => void run(api.cancelDataChange, 'Operação pendente cancelada.')}>Cancelar operação pendente</button>
      </div>}
      {data.previous_database && !data.env_override && <button type="button" className="button button--quiet" disabled={busy} onClick={()=>{
        if(confirm('Voltar ao banco anterior na próxima abertura? Os dados desta operação serão preservados.'))
          void run(()=>api.scheduleDataChange('select',data.previous_database!), 'Banco anterior selecionado. Reinicie o LeadFlow.')
      }}>Voltar ao banco anterior</button>}
      <form className="installation-data-form" onSubmit={event => {
        event.preventDefault()
        if(mode==='new'&&!confirm('Criar uma base vazia? O histórico ficará na base anterior, as preferências serão copiadas e os agentes ficarão pausados até você retomar.'))return
        void run(() => api.scheduleDataChange(mode, path), 'Operação agendada para o próximo início.', () => setPath(''))
      }}>
        <label className="field"><span>Operação</span><select disabled={busy || data.env_override} value={mode}
          onChange={event => { setMode(event.target.value as 'move' | 'restore' | 'new' | 'select'); setPath('') }}>
          <option value="move">Copiar o banco ativo para outra pasta</option><option value="restore">Restaurar um backup em uma nova base</option><option value="new">Começar nova operação vazia</option><option value="select">Abrir banco existente</option>
        </select></label>
        {mode!=='new'&&<label className="field"><span>{mode === 'move' ? 'Pasta de destino' : 'Caminho do banco SQLite'}</span>
          <input value={path} required maxLength={2048} disabled={busy || data.env_override} onChange={event => setPath(event.target.value)} /></label>}
        {mode === 'restore' && data.backups.length > 0 && <label className="field"><span>Backups recentes</span>
          <select disabled={busy || data.env_override} value={data.backups.some(item => item.path === path) ? path : ''} onChange={event => setPath(event.target.value)}>
            <option value="">Escolher um backup</option>{data.backups.map(item => <option key={item.path} value={item.path}>{item.name}</option>)}
          </select></label>}
        <button type="submit" className="button button--quiet" disabled={busy || data.env_override || (mode!=='new'&&!path.trim())}>Agendar para próximo início</button>
      </form>
    </section>
  </>
}
