import { useEffect, useState } from 'react'

const providers: Record<string, { name: string; url: string }> = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
  v0: { name: 'v0', url: 'https://v0.app/' },
  lovable: { name: 'Lovable', url: 'https://lovable.dev/' },
  midjourney: { name: 'Midjourney', url: 'https://www.midjourney.com/imagine' },
}
type PromptState = { message: string; text: string; url: string; fallback: boolean; busy: boolean }

export function usePromptLauncher() {
  const [state, setState] = useState<PromptState>()
  // A launcher belongs to the current lead and drops listeners when the lead changes.
  const [cleanups] = useState(() => new Set<() => void>())
  useEffect(() => () => { cleanups.forEach(close => close()) }, [cleanups])

  function launch(text: string, provider: string) {
    if (state?.busy) return
    const target = providers[provider] ?? providers.chatgpt
    const request = { text, url: target.url }
    const clipboard = navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false)

    function finish(copied: boolean, filled: boolean, opened: boolean) {
      const message = filled ? `Rascunho preenchido em ${target.name}. Revise e envie quando quiser.`
        : copied ? 'Prompt copiado. Use Ctrl+V no campo da IA.'
        : 'A cópia automática falhou. Selecione o prompt abaixo e use Ctrl+C.'
      setState({ ...request, message, fallback: !filled && (!copied || !opened), busy: false })
    }

    if (document.documentElement.dataset.leadflowPromptBridge === '1') {
      setState({ ...request, message: `Abrindo ${target.name}…`, fallback: false, busy: true })
      const id = crypto.randomUUID()
      function clear() {
        window.removeEventListener('message', receive)
        window.clearTimeout(timeout)
        cleanups.delete(clear)
      }
      function receive(event: MessageEvent) {
        if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'leadflow:prompt-result' || event.data.id !== id) return
        clear()
        void clipboard.then(copied => finish(copied, event.data.filled === true, event.data.opened === true))
      }
      const timeout = window.setTimeout(() => {
        clear()
        void clipboard.then(copied => finish(copied, false, false))
      }, 19000)
      cleanups.add(clear)
      window.addEventListener('message', receive)
      window.postMessage({ type: 'leadflow:fill-prompt', id, provider, text }, location.origin)
      return
    }

    setState({ ...request, message: 'Preparando prompt…', fallback: false, busy: true })
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    void clipboard.then(copied => {
      const opened = Boolean(tab && !tab.closed && copied)
      if (tab && opened) tab.location.replace(target.url)
      else tab?.close()
      finish(copied, false, opened)
    })
  }

  return { launch, state }
}

export function PromptFeedback({ state }: { state?: PromptState }) {
  if (!state) return null
  return (
    <div className="prompt-feedback">
      <p className="settings-help" role="status">{state.message}</p>
      {state.fallback && <>
        <textarea aria-label="Prompt preparado" rows={4} readOnly value={state.text} onFocus={event => event.target.select()} />
        <a className="button button--quiet" href={state.url} target="_blank" rel="noopener noreferrer">Abrir ferramenta de IA</a>
      </>}
    </div>
  )
}
