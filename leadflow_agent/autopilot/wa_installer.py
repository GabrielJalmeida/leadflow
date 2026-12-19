"""Connection agent. Only Meta receives credentials. The model sees diagnostic flags."""
import json
import hmac
import re
import secrets
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from ..config import Settings
from ..http import JsonHttpClient
from ..local_installation import InstallationError
from .wa_connection import WhatsAppConfig, graph, verify_number, lock, signals
from .wa_tunnel import tunnel


class Credentials(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True)
    token: SecretStr = SecretStr('')
    version: str = Field(default='v27.0',pattern=r'^v[0-9]{1,3}\.[0-9]{1,2}$')
    waba: str = Field(default='',pattern=r'^[0-9]{0,32}$')


class Selection(Credentials):
    phone: str = Field(pattern=r'^[0-9]{1,32}$')
    secret: SecretStr = SecretStr('')
    verification: SecretStr = SecretStr("")
    previous: str = Field(pattern=r'^[0-9]{0,32}$')


class Route(BaseModel):
    model_config = ConfigDict(extra='forbid')
    phone: str = Field(pattern=r'^[0-9]{1,32}$')
    waba: str = Field(pattern=r'^[0-9]{1,32}$')
    url: str = Field(max_length=180)
    confirmed: Literal[True]


def fetch(config, resource, **kwargs):
    try:
        return graph(config,resource,**kwargs)
    except InstallationError as exc:
        raise HTTPException(409,str(exc)) from None


def rows(data):
    return [r for r in (data.get('data') or []) if isinstance(r,dict) and re.fullmatch('[0-9]{1,32}',str(r.get('id','')))]


def phones(config, account):
    if not account:
        raise HTTPException(409,'Informe a identificação da conta de mensagens.')
    return rows(fetch(config,f'{account}/phone_numbers?fields=id,display_phone_number,verified_name&limit=100'))


def discover(body):
    config = WhatsAppConfig.load()
    token = body.token.get_secret_value().strip()
    if token:
        if len(token)>8192 or not token.isascii() or not token.isprintable() or ' ' in token:
            raise HTTPException(422,'Confira o token de acesso.')
        config = WhatsAppConfig(version=body.version,token=token)
    elif not config.configured:
        raise HTTPException(409,'Gere o token de acesso no aplicativo da Meta.')
    accounts = [body.waba] if body.waba else []
    partial = False
    if not accounts:
        businesses = rows(fetch(config,'me/businesses?fields=id&limit=5'))
        for business in businesses[:5]:
            try:
                owned = rows(fetch(config,f"{business['id']}/owned_whatsapp_business_accounts?fields=id&limit=10"))
                accounts.extend(str(a['id']) for a in owned)
            except HTTPException:
                partial = True
    options = []
    for account in list(dict.fromkeys(accounts))[:8]:
        try:
            for r in phones(config, account):
                options.append(dict(phone=str(r['id']),waba=account,number=str(r.get('display_phone_number') or '')[:48],
                                    name=str(r.get('verified_name') or '')[:90]))
        except HTTPException:
            if body.waba:
                raise
            partial = True
    if not options:
        raise HTTPException(409,'Nenhum número disponível nesta consulta. Tente o ID da conta de mensagens. O WhatsApp do celular precisa estar habilitado para coexistência ou use o número de teste.')
    return dict(options=options,partial=partial or len(accounts)>8)


def check_selection(config,waba):
    if not any(str(p['id'])==config.phone_id for p in phones(config,waba)):
        raise HTTPException(409,'O número não pertence à conta selecionada.')
    try:
        verify_number(config)
    except InstallationError as exc:
        raise HTTPException(409,str(exc)) from None


def prepare(body,replace):
    previous=WhatsAppConfig.load()
    if previous.phone_id!=body.previous:
        raise HTTPException(409,'A conexão mudou. Atualize a tela.')
    token=body.token.get_secret_value().strip()
    secret=body.secret.get_secret_value().strip()
    config=previous
    if token or secret or previous.phone_id!=body.phone:
        config=WhatsAppConfig(body.phone,body.version,token,secret,body.verification.get_secret_value() or secrets.token_urlsafe(32))
    if not config.configured or len(config.verify)>128 or len(config.secret)>512 or len(config.token)>8192:
        raise HTTPException(422,'Informe o token de acesso e a chave secreta do mesmo app.')
    proof=hmac.digest(config.secret.encode(),config.token.encode(),'sha256').hex()
    if fetch(config,config.phone_id+'?fields=id&appsecret_proof='+proof).get('id')!=config.phone_id:
        raise HTTPException(409,'Confira a chave secreta do aplicativo.')
    check_selection(config,body.waba)
    with lock:
        if previous!=WhatsAppConfig.load():
            raise HTTPException(409,'A conexão foi alterada. Recomece a verificação.')
        if config!=previous:
            replace(config)
        config.record('checked')
    return config


def route(body):
    config=WhatsAppConfig.load()
    if not config.configured or config.phone_id!=body.phone:
        raise HTTPException(409,'Confirme novamente o número da integração.')
    check_selection(config,body.waba)
    state=tunnel.status()
    if (not state['running'] or state['url']!=body.url or
            not re.fullmatch(r'https://[a-z0-9-]+\.trycloudflare\.com/webhooks/whatsapp',body.url)):
        raise HTTPException(409,'O túnel mudou ou parou. Reabra a conexão.')
    # The challenge runs concurrently. Never hold the credentials lock during the Graph POST.
    with lock:
        if WhatsAppConfig.load()!=config:
            raise HTTPException(409,'A configuração mudou.')
        for key in ('challenge','incoming','subscribed'):
            signals.pop(key,None)
    result=fetch(config,body.waba+'/subscribed_apps',payload={
        'override_callback_uri':body.url,'verify_token':config.verify})
    if result.get('success') is not True or config!=WhatsAppConfig.load() or tunnel.status()['url']!=body.url:
        raise HTTPException(409,'Inscrição sem confirmação. Confira a Meta antes de repetir.')
    config.record('subscribed')
    return {'subscribed':True}


class Problem(BaseModel):
    issue: Literal['existing','discovery','number','tunnel','subscription','waiting']


def diagnose(body):
    settings=Settings.load()
    config=WhatsAppConfig.load()
    state=tunnel.status()
    with lock:
        flags={key:bool(signals.get(key)) for key in ('checked','challenge','subscribed','incoming')}
    flags.update(issue=body.issue,configured=config.configured,installed=state['installed'],running=state['running'])
    choices={
        'existing':['coexist'], 'discovery':['account','permission'], 'number':['permission','account'],
        'tunnel':['install'] if not state['installed'] else ['restart'],
        'subscription':['callback','permission'], 'waiting':['inbox'] if flags['incoming'] else ['callback','test']
    }[body.issue]
    model=settings.gemini_model
    if not settings.gemini_api_key or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}',model):
        return dict(action=choices[0],ai=False)
    try:
        response=JsonHttpClient(timeout=12).post_json(
            f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
            headers={'x-goog-api-key':settings.gemini_api_key},payload={
            'contents':[{'role':'user','parts':[{'text':'Diagnose WhatsApp Cloud API setup. Choose the best next action. account means use explicit WABA ID, permission means review token permissions, callback means check webhook registration, test means wait for an inbound message. '+json.dumps(flags)}]}],
            'generationConfig':{'temperature':0,'responseMimeType':'application/json','responseSchema':{'type':'STRING','enum':choices}}})
        action=json.loads(response['candidates'][0]['content']['parts'][0]['text'])
        if action in choices:
            return dict(action=action,ai=True)
    except Exception:
        pass
    return dict(action=choices[0],ai=False)
