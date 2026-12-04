const providers = {
  chatgpt: { url: 'https://chatgpt.com/', fields: ['#prompt-textarea'] },
  claude: { url: 'https://claude.ai/new', fields: ['[contenteditable="true"][data-placeholder]', '.tiptap[contenteditable="true"]'] },
  gemini: { url: 'https://gemini.google.com/app', fields: ['rich-textarea [contenteditable="true"]', '.ql-editor[contenteditable="true"]'] },
  v0: { url: 'https://v0.app/', fields: ['#chat-main-textarea', 'textarea[placeholder]', '[contenteditable="true"][role="textbox"]'] },
  lovable: { url: 'https://lovable.dev/', fields: ['#chatinput', 'textarea[placeholder]', '[contenteditable="true"][role="textbox"]'] },
  midjourney: { url: 'https://www.midjourney.com/imagine', fields: ['input[placeholder*="imagine" i]', 'textarea[placeholder*="imagine" i]'] },
}

function isLeadFlowPage(sender) {
  if (sender.frameId !== 0 || !sender.tab || !sender.url) return false
  const url = new URL(sender.url)
  return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)
    && ['8765', '5173'].includes(url.port)
}

function fillDraft(origin, selectors, text) {
  if (location.origin !== origin) return 'outside'
  const field = selectors.flatMap(selector => [...document.querySelectorAll(selector)])
    .find(element => element.getClientRects().length && !element.disabled && !element.readOnly &&
      (element.isContentEditable || element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement))
  if (!field) return 'waiting'

  const current = field.isContentEditable ? field.textContent : field.value
  if (current?.trim()) return 'occupied'

  field.focus()
  if (field.isContentEditable) {
    // insertText updates the editor using its normal input events and preserves line breaks.
    return document.execCommand('insertText', false, text) ? 'filled' : 'waiting'
  }
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, text)
  field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }))
  return field.value === text ? 'filled' : 'waiting'
}

async function openAndFill(provider, text) {
  const tab = await chrome.tabs.create({ url: provider.url, active: true })
  const deadline = Date.now() + 16000
  while (Date.now() < deadline) {
    let current
    try { current = await chrome.tabs.get(tab.id) } catch { return false }
    if (current.status === 'complete') {
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: fillDraft,
          args: [new URL(provider.url).origin, provider.fields, text],
        })
        if (result === 'filled') return { filled: true, opened: true }
        if (result === 'occupied') return { filled: false, opened: true }
      } catch { /* Navigation may be replacing the page. */ }
    }
    await new Promise(resolve => setTimeout(resolve, 400))
  }
  return { filled: false, opened: true }
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (request?.type !== 'leadflow:fill-prompt' || !isLeadFlowPage(sender)) return false
  if (!Object.hasOwn(providers, request.provider) || typeof request.text !== 'string' || !request.text.trim() || request.text.length > 50000) {
    respond({ filled: false })
    return false
  }
  openAndFill(providers[request.provider], request.text).then(
    result => respond(result),
    () => respond({ filled: false }),
  )
  return true
})
