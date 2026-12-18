import { createHash } from 'node:crypto'
import { exact } from '../../src/evidence-format.ts'
import { demand,labAlias,serializeStop } from './operations.ts'
import type { Job } from './operations.ts'

// There is no URL, credential, HTTP client or network transport in this interface.
export type Provider = {
  read(owner:string):unknown|Promise<unknown>,
  attempt(job:Job):unknown|Promise<unknown>
}

const hex = (s:unknown):s is string => typeof s==='string' && /^[0-9a-fA-F]{24}$/.test(s)

export function wireIds(aliasList:readonly string[],kind:'contact'|'campaign') {
  const forward=new Map<string,string>(), reverse=new Map<string,string>()
  for(const alias of aliasList){
    demand(labAlias(alias),'INVALID_TEST_ALIAS')
    const id=createHash('sha256').update(JSON.stringify(['mock-v1',kind,alias])).digest('hex').slice(0,24)
    demand(!reverse.has(id)||reverse.get(id)===alias,'MOCK_ID_COLLISION')
    forward.set(alias,id);reverse.set(id,alias)
  }
  return {forward,reverse}
}

export function wireRequest(contact:string,campaigns:string[]){
  return {...serializeStop(contact,campaigns),contentType:'application/json'}
}

export function decodeRequest(raw:unknown){
  demand(exact(raw,['method','path','body','contentType']) && raw.method==='POST' &&
    raw.contentType==='application/json' && typeof raw.path==='string' &&
    exact(raw.body,['campaignIds']) && Array.isArray(raw.body.campaignIds) &&
    [...raw.body.campaignIds].every(hex),'INVALID_WIRE_REQUEST')
  const contact=/^\/business\/campaigns\/contacts\/([a-fA-F0-9]{24})\/stop$/.exec(raw.path)?.[1]
  demand(hex(contact),'INVALID_WIRE_PATH')
  return {contact:contact.toLowerCase(),campaigns:serializeStop(contact,raw.body.campaignIds).body.campaignIds}
}

export const FALLBACK_MS=5000
function retryDelay(header:unknown,now:number){
  if(typeof header!=='string'||header.length>40)return FALLBACK_MS
  if(/^\d+$/.test(header)){
    const seconds=Number(header)
    return Math.min(Number.MAX_SAFE_INTEGER-now, Math.max(1,seconds*1000))
  }
  const at=Date.parse(header)
  if(Number.isFinite(at)&&new Date(at).toUTCString()===header)return Math.max(1,at-now)
  return FALLBACK_MS
}

export type Outcome={
  state:'ACCEPTED'|'THROTTLED'|'REFUSED'|'UNCERTAIN',code:string,correlation:string|null,delay:number
}

export function parseReply(raw:unknown,now:number):Outcome{
  const uncertain:Outcome={state:'UNCERTAIN',code:'AMBIGUOUS_RESPONSE',correlation:null,delay:1000}
  if(!exact(raw,['status','headers','body'])||!Number.isInteger(raw.status)||
    !raw.headers||typeof raw.headers!=='object'||Array.isArray(raw.headers))return uncertain
  const headers=raw.headers as Record<string,unknown>
  const alias=headers['x-lab-correlation']
  const correlation=typeof alias==='string' && /^REQ-[0-9]{1,9}$/.test(alias)?alias:null
  const response=(state:Outcome['state'],code:string,delay=0):Outcome=>({state,code,delay,correlation})
  if(raw.status===204)return raw.body===null?response('ACCEPTED','ACCEPTED'):uncertain
  const body=raw.body
  const code=exact(body,['code'])&&typeof body.code==='string'?body.code:null
  if(raw.status===429)return code==='RATE_LIMITED'?
    response('THROTTLED','RATE_LIMITED',retryDelay(headers['retry-after'],now)):uncertain
  if(raw.status===401||raw.status===403)return response('REFUSED','AUTH_REQUIRED')
  if(raw.status===422)return response('REFUSED','INVALID_REQUEST')
  if(raw.status===404)return response('REFUSED',code==='CONTACT_NOT_IN_CAMPAIGN'?'NO_MATCH':
    code==='CAMPAIGN_NOT_FOUND'?'INVALID_CAMPAIGN':'UNKNOWN_404')
  return response('UNCERTAIN','AMBIGUOUS_RESPONSE',1000)
}
