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
  const [mode, setMode] = useState<'move' | 'restore'>('move')
  const [path, setPath] = useState('')
  const data = installation.data
  return <>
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
      <details><summary>Pastas auxiliares</summary><dl className="installation-details">
        <div><dt>Cache</dt><dd>{data.cache}</dd></div><div><dt>Logs</dt><dd>{data.logs}</dd></div>
        <div><dt>Artefatos</dt><dd>{data.artifacts}</dd></div>
      </dl></details>
    </section>
    <section className="installation-section" aria-label="Mover ou restaurar banco">
      <h3>Mover ou restaurar banco</h3>
      {data.env_override && <p>O endereço ativo vem de LEADFLOW_DB. O backup está disponível. A troca de banco pelo assistente requer iniciar sem essa variável.</p>}
      {data.pending && <div className="installation-feedback" role="status">
        <strong>{data.pending.mode === 'move' ? 'Mudança de pasta agendada' : 'Restauração agendada'}</strong>
        <p className="installation-path">{data.pending.path}</p>
        <p>Feche o CMD do servidor com Ctrl+C e abra o LeadFlow novamente para ativar a cópia.</p>
        {data.pending_error && <p role="alert">{data.pending_error}</p>}
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => void run(api.cancelDataChange, 'Operação pendente cancelada.')}>Cancelar operação pendente</button>
      </div>}
      <form className="installation-data-form" onSubmit={event => {
        event.preventDefault()
        void run(() => api.scheduleDataChange(mode, path), 'Operação agendada para o próximo início.', () => setPath(''))
      }}>
        <label className="field"><span>Operação</span><select disabled={busy || data.env_override} value={mode}
          onChange={event => { setMode(event.target.value as 'move' | 'restore'); setPath('') }}>
          <option value="move">Copiar o banco ativo para outra pasta</option><option value="restore">Restaurar um backup em uma nova base</option>
        </select></label>
        <label className="field"><span>{mode === 'move' ? 'Pasta de destino' : 'Caminho do backup SQLite'}</span>
          <input value={path} required maxLength={2048} disabled={busy || data.env_override} onChange={event => setPath(event.target.value)} /></label>
        {mode === 'restore' && data.backups.length > 0 && <label className="field"><span>Backups recentes</span>
          <select disabled={busy || data.env_override} value={data.backups.some(item => item.path === path) ? path : ''} onChange={event => setPath(event.target.value)}>
            <option value="">Escolher um backup</option>{data.backups.map(item => <option key={item.path} value={item.path}>{item.name}</option>)}
          </select></label>}
        <button type="submit" className="button button--quiet" disabled={busy || data.env_override || !path.trim()}>Agendar para próximo início</button>
      </form>
    </section>
  </>
}
