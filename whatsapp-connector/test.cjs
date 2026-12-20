const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter, once } = require('node:events')
const connector = require('./index.cjs')
const owner = '5513900000000',
  number = '5513900000001'
async function setup(t, allowed = true) {
  const client = new EventEmitter(),
    events = [],
    sent = []
  client.info = { wid: { user: owner } }
  client.getNumberId = async (n) => ({ _serialized: n + '@c.us' })
  client.sendMessage = async (...args) => {
    sent.push(args)
    return { id: { _serialized: 'abc' } }
  }
  const { server } = connector(client, 'secret', async (route, data) => {
    events.push({ route, data })
    return { allowed }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  async function call(route, body, token = 'secret') {
    return fetch('http://127.0.0.1:' + server.address().port + '/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
  }
  return { call, client, events, sent }
}
test('QR is private and cleared on ready or disconnect', async (t) => {
  const { call, client } = await setup(t)
  assert.equal((await call('status', undefined, 'bad')).status, 403)
  client.emit('qr', 'test')
  for (let i = 0; i < 50; i++) {
    if ((await (await call('status')).json()).state === 'qr') break
    await new Promise((r) => setTimeout(r, 10))
  }
  assert.match((await (await call('status')).json()).qr, /^data:image\/png/)
  client.emit('ready')
  assert.deepEqual(await (await call('status')).json(), {
    state: 'ready',
    qr: '',
    owner,
  })
  client.emit('disconnected')
  assert.equal((await (await call('status')).json()).state, 'error')
})
test('watch list excludes groups, personal chats and echoes', async (t) => {
  const { call, client, events, sent } = await setup(t)
  client.emit('ready')
  const job = { owner, number, text: 'teste', job: 1 }
  assert.equal((await call('send', job)).status, 409)
  await call('watch', { owner, numbers: [number] })
  assert.equal((await (await call('send', job)).json()).id, 'abc')
  assert.equal(sent.length, 1)
  for (const from of [number + '@g.us', owner + '@c.us', number + '@c.us']) {
    client.emit('message', {
      from,
      type: 'chat',
      body: 'oi',
      timestamp: 10,
      id: { _serialized: 'inc' },
    })
  }
  client.emit('message', { from: number + '@c.us', fromMe: true })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(
    events.map((e) => e.route),
    ['permit', 'event'],
  )
  assert.equal(events[1].data.text, 'oi')
})
test('pause at final authorization prevents dispatch', async (t) => {
  const { call, client, sent } = await setup(t, false)
  client.emit('ready')
  await call('watch', { owner, numbers: [number] })
  assert.equal(
    (await call('send', { owner, number, text: 'teste', job: 2 })).status,
    409,
  )
  assert.equal(sent.length, 0)
})
test('only explicit site request passes before enrollment', async t=>{
  const {client,events}=await setup(t)
  client.emit('ready')
  const msg={from:number+'@c.us',type:'chat',timestamp:Math.floor(Date.now()/1000),id:{_serialized:'msg'}}
  client.emit('message',{...msg,body:'Conversa privada'})
  client.emit('message',{...msg,body:'Quero receber pelo WhatsApp a proposta de site do Gabriel por R$ 99'})
  await new Promise(r=>setImmediate(r))
  assert.equal(events.length,1)
  assert.equal(events[0].route,'event')
})

test('renders offline JPEG and sends only to the selected mock chat', {skip: !process.env.CHROMIUM}, async t => {
  const {client,call,sent,events} = await setup(t)
  const browser = await require('puppeteer').launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox']})
  t.after(()=>browser.close())
  client.pupBrowser=browser
  client.emit('ready')
  await call('watch',{owner,numbers:[number]})
  const preview=process.env.LF_PREVIEW_HTML ? require('fs').readFileSync(process.env.LF_PREVIEW_HTML,'utf8') : '<meta name="viewport" content="width=device-width,initial-scale=1"><h1>Loja A</h1><a class="cta" style="display:block;height:40px;color:#000" href="#contato">Contato</a><div id="contato">Serviços</div>'
  assert.equal((await call('send',{owner,number,job:8,text:'Não aprovado',preview})).status,409)
  const render=await call('render-preview',{owner,number,job:8,html:preview})
  assert.equal(render.status,200)
  const shot=await render.json()
  assert.equal(shot.metrics.length,2)
  assert.equal(shot.metrics[0].width,1080)
  assert.equal(shot.metrics[1].width,390)
  assert.ok(shot.metrics.every(m=>m.cta&&!m.overflow&&m.contrast&&m.broken_images===0&&m.broken_anchors===0))
  if(process.env.LF_PREVIEW_OUT) require("fs").writeFileSync(process.env.LF_PREVIEW_OUT.replace(/\.jpg$/,"-mobile.jpg"),Buffer.from(shot.mobile,"base64"))
  assert.equal(sent.length,0)
  const result=await call('send',{owner,number,job:8,text:'Prévia privada',approved_image:shot.desktop})
  assert.equal(result.status,200)
  assert.equal(events[0].route,'permit')
  assert.equal(sent.length,1)
  assert.equal(sent[0][0],number+'@c.us')
  assert.equal(sent[0][1].mimetype,'image/jpeg')
  assert.equal(sent[0][2].caption,'Prévia privada')
  assert.ok(sent[0][1].data.startsWith('/9j/'))
  if(process.env.LF_PREVIEW_OUT) require('fs').writeFileSync(process.env.LF_PREVIEW_OUT,Buffer.from(sent[0][1].data,'base64'))
})

test('manual web greeting matched once by recipient and digest without sending',async t=>{
  const {client,call,events,sent}=await setup(t)
  client.emit('ready')
  const digest=require('node:crypto').createHash('sha256').update('Olá!').digest('hex')
  await call('watch',{owner,numbers:[],draft:{number,digest}})
  const msg={fromMe:true,to:number+'@c.us',type:'chat',body:'Olá!',timestamp:123,id:{_serialized:'manual'}}
  client.emit('message_create',{...msg,body:'privado'})
  client.emit('message_create',{...msg,to:owner+'@c.us'})
  client.emit('message_create',msg)
  await new Promise(r=>setImmediate(r))
  assert.deepEqual(events,[{route:'web-receipt',data:{owner,number,digest,id:'manual',at:123}}])
  assert.equal(sent.length,0)
})

test('transient browser state recovers without losing linked account', async t=>{
  const {client, call,sent}=await setup(t)
  client.emit('ready')
  await call('watch',{owner,numbers:[number]})
  client.emit('change_state','OPENING')
  assert.equal((await (await call('status')).json()).state,'reconnecting')
  assert.equal((await call('send',{owner,number,text:'teste',job:1})).status,409)
  client.emit('change_state','CONNECTED')
  assert.equal((await (await call('status')).json()).state,'ready')
  assert.equal((await call('send',{owner,number,text:'teste',job:1})).status,200)
  assert.equal(sent.length,1)
  client.emit('change_state','UNPAIRED')
  assert.equal((await (await call('status')).json()).reason,'authentication')
})

test('unreachable recipient does not disconnect other conversations', async t=>{
  const {client,call,sent}=await setup(t)
  client.emit('ready')
  await call('watch',{owner,numbers:[number]})
  client.getNumberId=async()=>null
  assert.equal((await call('send',{owner,number,text:'teste',job:1})).status,422)
  assert.equal((await (await call('status')).json()).state,'ready')
  assert.equal(sent.length,0)
})

test('voice input limited to watched chats and voice output is disabled',async t=>{
  const {client,call,events,sent}=await setup(t)
  client.emit('ready')
  await call('watch',{owner,numbers:[number]})
  let downloaded=0
  const media={mimetype:'audio/ogg; codecs=opus',data:'AAAA'}
  const msg={type:'ptt',hasMedia:true,duration:10,timestamp:123,id:{_serialized:'vo1'},downloadMedia:async()=>{downloaded++;return media}}
  client.emit('message',{...msg,from:owner+'@c.us'})
  client.emit('message',{...msg,from:number+'@c.us'})
  await new Promise(r=>setImmediate(r))
  assert.equal(downloaded,1)
  assert.deepEqual(events[0].data.audio,{mime:media.mimetype,data:media.data})
  const response=await call('send',{owner,number,job:9,text:'Olá!',audio:{mime:'audio/wav',data:'AAAA'}})
  assert.equal(response.status,409)
  assert.equal(sent.length,0)
  const text=await call('send',{owner,number,job:9,text:'Olá!'})
  assert.equal(text.status,200)
  assert.equal(events[1].route,'permit')
  assert.equal(sent[0][1],'Olá!')
})

test('own-number lab accepts service-confirmed Brazilian legacy ID and maps incoming response', async t=>{
  const {client,call,sent,events}=await setup(t)
  const target='5513987654321', legacy='551387654321', now=Math.floor(Date.now()/1000)
  client.emit('ready')
  await call('watch',{owner,numbers:[target],lab:{number:target,authorized_at:now}})
  client.getNumberId=async n=>{assert.equal(n,target);return {_serialized:legacy+'@c.us'}}
  assert.equal((await call('send',{owner,number:target,job:1,text:'Olá teste'})).status,200)
  assert.equal(sent[0][0],legacy+'@c.us')
  client.emit('message',{from:legacy+'@c.us',type:'chat',body:'Quanto custa?',timestamp:now,id:{_serialized:'reply'}})
  await new Promise(r=>setImmediate(r))
  assert.equal(events[1].data.number,target)
})

test('legacy aliases are blocked for commercial recipients, unrelated IDs and collisions', async t=>{
  const {client,call,sent}=await setup(t)
  const target='5513987654321', legacy='551387654321', now=Math.floor(Date.now()/1000)
  client.emit('ready')
  client.getNumberId=async()=>({_serialized:legacy+'@c.us'})
  await call('watch',{owner,numbers:[target]})
  assert.equal((await call('send',{owner,number:target,job:1,text:'teste'})).status,422)
  await call('watch',{owner,numbers:[target,legacy],lab:{number:target,authorized_at:now}})
  assert.equal((await call('send',{owner,number:target,job:1,text:'teste'})).status,422)
  await call('watch',{owner,numbers:[target],lab:{number:target,authorized_at:now}})
  client.getNumberId=async()=>({_serialized:'5511912345678@c.us'})
  const result=await call('send',{owner,number:target,job:1,text:'teste'})
  assert.equal(result.status,422)
  assert.equal((await result.json()).reason,'identity_mismatch')
  assert.equal(sent.length,0)
})

test('lab accepts LID only when WhatsApp maps it to the enrolled phone', async t=>{
  const {client,call,sent,events}=await setup(t)
  const target='5513987654321', now=Math.floor(Date.now()/1000), lid='123456789012345@lid'
  client.emit('ready')
  await call('watch',{owner,numbers:[target],lab:{number:target,authorized_at:now}})
  client.getNumberId=async()=>({_serialized:lid})
  client.getContactLidAndPhone=async()=>[{lid,pn:target+'@c.us'}]
  assert.equal((await call('send',{owner,number:target,job:1,text:'teste'})).status,200)
  assert.equal(sent[0][0],lid)
  client.emit('message',{from:lid,type:'chat',body:'Quanto custa?',timestamp:now,id:{_serialized:'lid-reply'}})
  await new Promise(r=>setImmediate(r))
  assert.equal(events[1].data.number,target)
  client.getContactLidAndPhone=async()=>[{lid,pn:'5511912345678@c.us'}]
  assert.equal((await call('send',{owner,number:target,job:2,text:'teste'})).status,422)
})

test('inbound lab challenge proves own number even when direct lookup is unavailable', async t=>{
  const {client,call,sent,events}=await setup(t)
  const target='5513987654321', legacy='551387654321', now=Math.floor(Date.now()/1000)
  const challenge='LEADFLOW TESTE 123456789ABC'
  client.emit('ready')
  await call('watch',{owner,numbers:[target],lab:{number:target,authorized_at:now,challenge}})
  client.getNumberId=async()=>null
  const msg={type:'chat',timestamp:now+180,id:{_serialized:'proof'}}
  client.emit('message',{...msg,from:legacy+'@c.us',body:'oi'})
  client.emit('message',{...msg,from:'5511912345678@c.us',body:challenge})
  await new Promise(r=>setImmediate(r))
  assert.equal(events.length,0)
  client.emit('message',{...msg,from:legacy+'@c.us',body:challenge})
  await new Promise(r=>setImmediate(r))
  assert.equal(events.length,1)
  assert.equal(events[0].data.number,target)
  await call('watch',{owner,numbers:[target],lab:{number:target,authorized_at:now,challenge:null}})
  client.getNumberId=async()=>({_serialized:'5511912345678@c.us'})
  assert.equal((await call('send',{owner,number:target,job:1,text:'teste'})).status,200)
  assert.equal(sent[0][0],legacy+'@c.us')
})

test('lab returns precise failed lookup diagnostics without sending', async t=>{
  const {client,call,sent}=await setup(t)
  const target='5513987654321', now=Math.floor(Date.now()/1000)
  client.emit('ready')
  await call('watch',{owner,numbers:[target],lab:{number:target,authorized_at:now}})
  client.getNumberId=async()=>null
  let response=await call('send',{owner,number:target,job:1,text:'teste'})
  assert.equal(response.status,422)
  assert.equal((await response.json()).reason,'not_registered')
  client.getNumberId=async()=>{throw Error('failed')}
  response=await call('send',{owner,number:target,job:2,text:'teste'})
  assert.equal(response.status,422)
  assert.equal((await response.json()).reason,'lookup_failed')
  assert.equal(sent.length,0)
})

test('commercial exact mapped LID and real recent incoming route recover lookup',async t=>{
  const {client,call,sent,events}=await setup(t)
  client.emit('ready')
  await call('watch',{owner,numbers:[number]})
  const job={owner,number,job:123,text:'teste'}
  client.getNumberId=async()=>({_serialized:'12345678901234@lid'})
  client.getContactLidAndPhone=async()=>[{pn:number+'@c.us'}]
  assert.equal((await call('send',job)).status,200)
  assert.equal(sent[0][0],'12345678901234@lid')
  client.getNumberId=async()=>{throw Error('lookup')}
  assert.equal((await (await call('send',job)).json()).reason,'lookup_failed')
  assert.equal(sent.length,1)
  client.emit('message',{from:number+'@c.us',type:'chat',body:'Olá',timestamp:Math.floor(Date.now()/1000),id:{_serialized:'incoming'}})
  await new Promise(r=>setImmediate(r))
  assert.equal((await call('send',job)).status,200)
  assert.equal(sent[1][0],number+'@c.us')
  client.getNumberId=async()=>({_serialized:'12345678901234@lid'})
  client.getContactLidAndPhone=async()=>[{pn:'5513999999999@c.us'}]
  assert.equal((await (await call('send',job)).json()).reason,'identity_mismatch')
  assert.equal(sent.length,2)
  assert.equal(events.filter(e=>e.route==='permit').length,2)
})

test('fresh explicit site inquiries enter without prior watch; unrelated chats do not', async t=>{
  const {client,events}=await setup(t)
  client.emit('ready')
  const at=Math.floor(Date.now()/1000)
  for (const [id,body] of [['hello','Oi, boa noite'],['support','Preciso recuperar a senha do site'],['reject','Não quero um site'],['ask','Quanto custa criar um site?'],['want','Olá, gostaria de um orçamento de site']]){
    client.emit('message',{from:'5511988888888@c.us',fromMe:false,type:'chat',body,timestamp:at,id:{_serialized:id}})
  }
  for(let i=0;i<50&&events.length<2;i++) await new Promise(r=>setTimeout(r,20))
  assert.deepEqual(events.map(e=>e.data.id),['ask','want'])
})
