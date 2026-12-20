'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const QR = require('qrcode')
const phone = /^\d{8,15}$/
const recent = at => Number.isFinite(at) && Date.now()/1000-at<86400 && at<=Date.now()/1000+900
function commercialRequest(body) {
  if (typeof body !== 'string') return false
  const t=body.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x00-\x7F]/g,'').trim().replace(/\s+/g,' ')
  if (!t || t.length>1000 || /\b(pare|parar|remov[ae]|retire|exclua|apague|sair|cancele|chega|nao obrigado|nao obrigada|nao (?:mande|envie|quero|desejo|preciso|tenho interesse)|me tire|me exclua|me deixe em paz|sem interesse|nao estou interessad[oa]|nao precisamos|ja (?:tenho|temos) (?:um )?site|nao (?:me )?interessa)\b/.test(t)) return false
  if (['quero receber pelo whatsapp a proposta de site do gabriel por r$ 99','quero receber pelo whatsapp a proposta de criacao de site por r$ 99'].includes(t)) return true
  return /\b(site|sites|pagina (?:web|online|de apresentacao|para (?:minha|nossa) empresa)|landing page)\b/.test(t)
    && /\b(quero|queria|gostaria|preciso|precisamos|interesse|orcamento|quanto custa|qual (?:o )?(?:preco|valor)|voces (?:fazem|criam|desenvolvem)|podem (?:criar|fazer))\b/.test(t)
    && !/\b(meu site (?:que )?(?:caiu|nao funciona)|ajuda com (?:o |meu )?site|entrar no site|acessar (?:o |um )?site|site da prefeitura|site de voces|qual (?:e )?o site|link do site|suporte|senha|login|cancelar|reembolso)\b/.test(t)
}
function sameBrazilPhone(a,b) {
  if (a===b) return true
  const [long,short]=a.length>b.length?[a,b]:[b,a]
  return /^55[1-9][0-9]9[6-9][0-9]{7}$/.test(long) &&
    short.length===12 && long.slice(0,4)+long.slice(5)===short
}
function phoneOf(jid) {
  if (typeof jid!=='string') return null
  if (phone.test(jid)) return jid
  const match=jid.match(/^(\d{8,15})@(?:c\.us|s\.whatsapp\.net)$/)
  return match ? match[1] : null
}
function connector(client, token, callback) {
  let state = 'starting',
    owner = '',
    qr = '',
    busy = false,
    rendering = false,
    watched = new Set(),
    lab = null,
    labRoute = null,
    verifiedRoutes = new Map(),
    draft = null,
    generation = 0,
    reason = ''
  function halt(code = 'connection') {
    reason = code
    state = 'error'
    qr = ''
    generation++
    labRoute = null
    verifiedRoutes.clear()
  }
  client.on('qr', async (value) => {
    if (state === 'error') return
    if (state === 'ready' || state === 'reconnecting') return halt('authentication')
    const rev = ++generation
    try {
      const image = await QR.toDataURL(value, { width: 288, margin: 4 })
      if (rev === generation) {
        state = 'qr'
        qr = image
      }
    } catch {
      halt('qr')
    }
  })
  client.on('ready', () => {
    if (state === 'error') return
    generation++
    qr = ''
    if (owner && owner!==client.info.wid.user) verifiedRoutes.clear()
    owner = client.info.wid.user
    if (!phone.test(owner)) return halt()
    state = 'ready'
    reason = ''
  })
  client.on('auth_failure', () => halt('authentication'))
  client.on('disconnected', code => halt(code === 'LOGOUT' ? 'authentication' : 'disconnected'))
  client.on('change_state', (s) => {
    if (state === 'error' || !owner) return
    if (s === 'CONNECTED') {
      state = 'ready'
      reason = ''
    } else if (['UNPAIRED','UNPAIRED_IDLE','TOS_BLOCK','SMB_TOS_BLOCK','PROXYBLOCK','DEPRECATED_VERSION','CONFLICT'].includes(s)) {
      halt(s === 'CONFLICT' ? 'conflict' : 'authentication')
    } else {
      state = 'reconnecting'
      reason = 'transport'
    }
  })
  // A Brazilian legacy phone ID or LID can differ from the typed number.
  // Only the explicitly enrolled own-number lab may use such aliases. Never
  // guess another number, never accept a collision with any watched recipient.
  function safeLabPhone(pn) {
    return !!(lab && pn && sameBrazilPhone(lab.number,pn) &&
      !sameBrazilPhone(owner,pn) && ![...watched].some(n=>n!==lab.number && sameBrazilPhone(n,pn)))
  }
  async function resolvedLab(jid) {
    if (typeof jid!=='string') return null
    let pn = phoneOf(jid)
    if (/^\d+@lid$/.test(jid)) {
      try { pn=phoneOf((await client.getContactLidAndPhone([jid]))[0]?.pn) }
      catch { return null }
    }
    if (!safeLabPhone(pn)) return null
    const target = jid.endsWith('@lid') ? jid : pn+'@c.us'
    return {jid:target, pn, inbound:false, verifiedAt:Date.now()}
  }
  function inboundRouteUsable() {
    return labRoute?.inbound && Date.now()-labRoute.verifiedAt < 86400000 &&
      safeLabPhone(labRoute.pn)
  }
  async function labDestination(number) {
    // Once the one-time challenge is consumed by the backend, the chat
    // that actually sent it is stronger evidence than a fresh directory lookup.
    if (!lab.challenge && labRoute?.challengeVerified && inboundRouteUsable())
      return {jid:labRoute.jid}
    let wid
    try { wid=await client.getNumberId(number) }
    catch {
      return inboundRouteUsable() ? {jid:labRoute.jid} : {reason:'lookup_failed'}
    }
    if (!wid) return inboundRouteUsable() ? {jid:labRoute.jid} : {reason:'not_registered'}
    const mapped=await resolvedLab(wid._serialized)
    if (!mapped) return {reason:'identity_mismatch'}
    // Preserve the independently verified inbound route for the current test.
    if (!inboundRouteUsable()) labRoute=mapped
    return {jid:mapped.jid}
  }
  // Strict commercial identity: accept a provider-confirmed LID only
  // when its mapped phone exactly matches the authorized number. An actual
  // recent inbound event is also proof when directory lookup is unavailable.
  async function exactDestination(number) {
    const cached=verifiedRoutes.get(number)
    const fallback=()=>cached && Date.now()-cached.at<86400000 && watched.has(number)
      ? {jid:cached.jid} : null
    let wid
    try { wid=await client.getNumberId(number) }
    catch { return fallback() || {reason:'lookup_failed'} }
    if (!wid) return fallback() || {reason:'not_registered'}
    const jid=wid._serialized
    if (jid===number+'@c.us') return {jid}
    if (typeof jid==='string' && /^\d+@lid$/.test(jid)) {
      try {
        const mapped=phoneOf((await client.getContactLidAndPhone([jid]))[0]?.pn)
        if (mapped===number) return {jid}
      } catch { return fallback() || {reason:'lookup_failed'} }
    }
    return {reason:'identity_mismatch'}
  }
  let chain = Promise.resolve()
  async function deliverEvent(route, data) {
    // Events are idempotent by provider message ID. Permit calls are intentionally
    // excluded: never retry an uncertain outbound authorization.
    for (let i=0;i<3;i++) {
      if (state==='error' || owner!==data.owner) return
      try { return await callback(route,data) }
      catch { if (i<2) await new Promise(resolve=>setTimeout(resolve,1000*(i+1))) }
    }
  }
  client.on('message_create', m => {
    const expected=draft
    if (!expected || !m.fromMe || m.type!=='chat' || state!=='ready' || !/^\d+@(c\.us|lid)$/.test(m.to)) return
    const digest=require('node:crypto').createHash('sha256').update((m.body||'').trim()).digest('hex')
    if (digest!==expected.digest) return
    chain=chain.then(async()=>{
      const jid=m.to.endsWith('@lid') ? (await client.getContactLidAndPhone([m.to]))[0]?.pn : m.to
      if (jid!==expected.number+'@c.us') return
      const result=await deliverEvent('web-receipt',{owner,number:expected.number,digest,id:m.id._serialized,at:m.timestamp})
      if (result?.accepted) watched.add(expected.number)
    }).catch(()=>{}) // Manual confirmation remains available if sync fails.
  })
  client.on('message', (m) => {
    if (m.fromMe || !/^\d+@(c\.us|lid)$/.test(m.from) || state !== 'ready')
      return
    chain = chain
      .then(async () => {
        let pn
        if (m.from.endsWith('@lid')) {
          try { pn=phoneOf((await client.getContactLidAndPhone([m.from]))[0]?.pn) }
          catch {}
          if (!pn && labRoute?.jid===m.from && safeLabPhone(labRoute.pn)) pn=labRoute.pn
        } else pn=phoneOf(m.from)
        if (!pn || sameBrazilPhone(pn,owner)) return
        let number=pn
        if (safeLabPhone(pn)) {
          const challenge=lab.challenge && m.type==='chat' && m.body?.trim()===lab.challenge
            && m.timestamp>=lab.authorized_at && recent(m.timestamp)
          if (lab.challenge && !challenge) return
          // For an unrecognized legacy alias, accept only a matching challenge
          // or a positive service lookup for this exact enrolled number.
          let verified = pn===lab.number || labRoute?.pn===pn || challenge
          if (!verified) {
            try {
              const wid=await client.getNumberId(lab.number)
              const mapped=await resolvedLab(wid?._serialized)
              verified=!!mapped && mapped.pn===pn
            } catch {}
          }
          if (verified) {
            number=lab.number
            if (m.timestamp>=lab.authorized_at && recent(m.timestamp))
              labRoute={jid:m.from,pn,inbound:true,verifiedAt:Date.now(),
                challengeVerified:!!challenge || !!(labRoute?.challengeVerified && labRoute.jid===m.from)}
          }
        }
        // No unrelated chat data leaves the browser connector.
        const requested = m.type === 'chat' && /^[1-9][0-9]{9,14}$/.test(number) && recent(m.timestamp) && commercialRequest(m.body)
        if (!watched.has(number) && !requested) return
        if (watched.has(number) && pn===number && recent(m.timestamp) && number!==owner)
          verifiedRoutes.set(number,{jid:m.from,at:Date.now()})
        let audio
        if (watched.has(number) && ['ptt','audio'].includes(m.type) && m.hasMedia && (!m.duration || m.duration <= 120)) {
          try {
            const media = await m.downloadMedia()
            if (media?.mimetype?.startsWith('audio/') && media.data?.length <= 4194304)
              audio = {mime:media.mimetype,data:media.data}
          } catch {}
        }
        const result = await deliverEvent('event', {
          ...(audio ? {audio} : {}),
          number,
          owner,
          id: m.id._serialized,
          at: m.timestamp,
          text:
            m.type === 'chat'
              ? m.body
              : '[Conteúdo não textual] ' + (m.body || ''),
        })
        if (result?.enrolled) {
          watched.add(number)
          if (pn===number && recent(m.timestamp) && number!==owner)
            verifiedRoutes.set(number,{jid:m.from,at:Date.now()})
        }
      })
      .catch(() => { /* One failed event must not invalidate the browser session. */ })
  })
  const server = http.createServer(async (req, res) => {
    function reply(code, obj = {}) {
      res.writeHead(code, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(obj))
    }
    if (req.headers.origin || req.headers.authorization !== 'Bearer ' + token)
      return reply(403)
    if (req.method === 'GET' && req.url === '/status')
      return reply(200, { state, owner, qr, ...(reason ? {reason} : {}) })
    if (req.method !== 'POST' || state !== 'ready') return reply(409)
    let data
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 4700000) return reply(413)
      }
      data = JSON.parse(raw)
      if (data.owner !== owner) return reply(409)
      if (
        req.url === '/watch' &&
        Array.isArray(data.numbers) &&
        data.numbers.every((n) => phone.test(n))
      ) {
        watched = new Set(data.numbers)
        for (const n of verifiedRoutes.keys()) if (!watched.has(n)) verifiedRoutes.delete(n)
        const nextLab = data.lab && watched.has(data.lab.number) &&
          Number.isInteger(data.lab.authorized_at) &&
          (!data.lab.challenge || /^LEADFLOW TESTE [A-F0-9]{12}$/.test(data.lab.challenge))
          ? data.lab : null
        if (!nextLab || nextLab.number!==lab?.number || nextLab.authorized_at!==lab?.authorized_at ||
            (nextLab.challenge && nextLab.challenge!==lab?.challenge)) labRoute=null
        lab=nextLab
        draft = data.draft || null
        return reply(200)
      }
    } catch {
      return reply(400)
    }
    if (req.url === '/render-preview') {
      if (rendering || !watched.has(data.number) || !Number.isSafeInteger(data.job) || data.job<1 ||
          typeof data.html!=='string' || data.html.length>1500000) return reply(409)
      rendering=true
      let page
      try {
        page=await client.pupBrowser.newPage()
        await page.setJavaScriptEnabled(false)
        await page.setOfflineMode(true)
        await page.setRequestInterception(true)
        page.on('request',request=>request.url().startsWith('data:image/jpeg;base64,') ? request.continue() : request.abort())
        const metrics=[], shots=[]
        for (const width of [1080,390]) {
          await page.setViewport({width,height:780,deviceScaleFactor:1})
          await page.setContent(data.html,{waitUntil:'load',timeout:6000})
          metrics.push(await page.evaluate(()=>{
            const root=document.documentElement
            const parse=c=>{
              const n=(c.match(/[\d.]+/g)||[]).map(Number)
              return n.length>=3?[n[0],n[1],n[2],n.length>=4?n[3]:1]:[0,0,0,0]
            }
            const luminance=c=>{
              const rgb=c.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
              return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]
            }
            const background=el=>{
              if(!el) return [255,255,255,1]
              const own=parse(getComputedStyle(el).backgroundColor)
              if(own[3]>=1) return own
              const parent=background(el.parentElement)
              return own.slice(0,3).map((n,i)=>n*own[3]+parent[i]*(1-own[3])).concat(1)
            }
            const ratio=el=>{
              const a=luminance(parse(getComputedStyle(el).color)), b=luminance(background(el))
              return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
            }
            const cta=document.querySelector('.cta'), heading=document.querySelector('h1')
            const visible=el=>!!el&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>=24
            return {width:innerWidth,height:root.scrollHeight,overflow:root.scrollWidth>innerWidth+1,
              h1:document.querySelectorAll('h1').length,
              broken_images:[...document.images].filter(i=>!i.complete||!i.naturalWidth||!i.alt).length,
              broken_anchors:[...document.querySelectorAll('a[href^="#"]')].filter(a=>!document.getElementById(a.getAttribute('href').slice(1))).length,
              cta:visible(cta),contrast:!!heading&&!!cta&&[...document.querySelectorAll("h1,h2,h3,p,a,figcaption,header strong,footer strong")].filter(e=>e.textContent.trim()).every(e=>ratio(e)>=4.5)}
          }))
          if(metrics.at(-1).height>6500) return reply(422)
          shots.push(await page.screenshot({type:'jpeg',quality:86,fullPage:true,encoding:'base64'}))
        }
        if(shots.some(x=>x.length>2500000)) return reply(422)
        await page.close(); page=null; rendering=false
        return reply(200,{desktop:shots[0],mobile:shots[1],metrics})
      } catch { return reply(422) }
      finally { if(page) await page.close().catch(()=>{}); rendering=false }
    }
    if (
      req.url !== '/send' ||
      data.preview || data.audio ||
      busy ||
      !watched.has(data.number) ||
      typeof data.text !== 'string' ||
      !data.text.trim()
    )
      return reply(409)
    busy = true
    try {
      let destination
      if (lab?.number===data.number) {
        if (!safeLabPhone(data.number)) return reply(422,{unreachable:true,reason:'identity_mismatch'})
        const resolved=await labDestination(data.number)
        if (!resolved.jid) return reply(422,{unreachable:true,reason:resolved.reason})
        destination=resolved.jid
      } else {
        const resolved=await exactDestination(data.number)
        if (!resolved.jid) return reply(422,{unreachable:true,reason:resolved.reason})
        destination=resolved.jid
      }
      let media
      let image_sha256=''
      if (data.approved_image) {
        const { MessageMedia } = require('whatsapp-web.js')
        if(typeof data.approved_image!=='string'||data.approved_image.length>2500000||
           !/^[A-Za-z0-9+/]+={0,2}$/.test(data.approved_image)) return reply(409)
        const bytes=Buffer.from(data.approved_image,'base64')
        if(bytes.length<1000||bytes.subarray(0,3).toString('hex')!=='ffd8ff'||bytes.subarray(-2).toString('hex')!=='ffd9') return reply(409)
        image_sha256=crypto.createHash('sha256').update(bytes).digest('hex')
        media = new MessageMedia('image/jpeg',data.approved_image,'previa.jpg')
      }
      const ok = await callback('permit', {
        owner,
        number: data.number,
        job: data.job,
        image_sha256, text:data.text,
      })
      if (!ok.allowed || state !== 'ready') return reply(409)
      const sent = await client.sendMessage(destination, media || data.text, {
        ...(media ? {caption:data.text} : {}),
        sendSeen: false,
      })
      if (!sent?.id?._serialized) throw Error()
      reply(200, { id: sent.id._serialized })
    } catch {
      // Delivery is uncertain. Python records it and pauses this conversation.
      reply(502)
    } finally {
      busy = false
    }
  })
  return { server, halt }
}
module.exports = connector
if (require.main === module) {
  const input = require('node:readline').createInterface({
    input: process.stdin,
  })
  input.once('line', (line) => {
    const cfg = JSON.parse(line)
    const { Client, LocalAuth } = require('whatsapp-web.js')
    const executablePath = [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA,
    ]
      .filter(Boolean)
      .flatMap((root) =>
        [
          'Microsoft/Edge/Application/msedge.exe',
          'Google/Chrome/Application/chrome.exe',
        ].map((p) => path.join(root, p)),
      )
      .concat(['/usr/bin/chromium', '/usr/bin/google-chrome'])
      .find((p) => fs.existsSync(p))
    const client = new Client({
      authStrategy: new LocalAuth({ dataPath: cfg.dir }),
      puppeteer: { headless: true, executablePath },
      webVersionCache: { type: 'none' },
    })
    const { server, halt } = connector(
      client,
      cfg.token,
      async (route, data) => {
        const r = await fetch(
          'http://127.0.0.1:' +
            cfg.callback +
            '/api/v1/whatsapp/local/' +
            route,
          {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(data.audio ? 65000 : 8000),
            headers: {
              Authorization: 'Bearer ' + cfg.token,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(data),
          },
        )
        if (!r.ok) throw Error()
        return r.json()
      },
    )
    input.once('close', async () => {
      halt()
      server.close()
      setTimeout(() => process.exit(1), 4000).unref()
      try {
        await client.destroy()
      } finally {
        process.exit(0)
      }
    })
    server.listen(0, '127.0.0.1', () => {
      process.stdout.write(String(server.address().port) + '\n')
      client.initialize().catch(error => halt(/already running|profile.*use|SingletonLock/i.test(String(error?.message||'')) ? 'browser_busy' : /EACCES|EPERM|access is denied|permission denied/i.test(String(error?.message||'')) ? 'session_access' : /browser.*not found|could not find chrome|executable.*not found/i.test(String(error?.message||'')) ? 'browser_missing' : 'startup'))
    })
  })
}
