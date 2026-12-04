(() => {
  if (!['8765', '5173'].includes(location.port) || !document.querySelector('#root')) return

  document.documentElement.dataset.leadflowPromptBridge = '1'
  window.addEventListener('message', event => {
    const request = event.data
    if (event.source !== window || event.origin !== location.origin || request?.type !== 'leadflow:fill-prompt') return
    if (!navigator.userActivation.isActive) return

    chrome.runtime.sendMessage({
      type: request.type,
      provider: request.provider,
      text: request.text,
    }).then(
      reply => respond(reply?.filled === true, reply?.opened === true),
      () => respond(false),
    )

    function respond(filled, opened = false) {
      window.postMessage({ type: 'leadflow:prompt-result', id: request.id, filled, opened }, location.origin)
    }
  })
})()
