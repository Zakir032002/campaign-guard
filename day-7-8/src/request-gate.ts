import {createHash} from 'node:crypto'
import {RequestDeferred} from '../../day-5-6/src/execution.ts'
import type {Budget,Headers,Request,Surface} from './budget.ts'

export const routes={PREFLIGHT:'campaign',STOP:'campaign',RECOVERY:'campaign',VALIDATION:'campaign',
  inventory:'campaign',leads:'campaign',scheduled:'campaign',approval_required:'campaign',sent:'campaign',
  campaign_details:'campaign',campaign_templates:'campaign',knowledge_hubs:'campaign',
  contact:'contacts',activity:'contacts',identity:'identity',reference:'identity'} as const satisfies Record<string,Surface>
export type Operation=keyof typeof routes
export type Reply={status:number,headers?:unknown,body?:unknown}
export type Permit=Request & {scope:NonNullable<Request['scope']>}
export const HOLD=8_640_000_000_000_000

export function headers(raw:unknown):Headers {
  const out:Headers={}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return out
  const keys={'ratelimit-limit':'limit','ratelimit-remaining':'remaining',
    'ratelimit-reset':'reset','retry-after':'retryAfter'} as const
  for(const [k,v] of Object.entries(raw)){
    const key=k.toLowerCase()
    if(Object.hasOwn(keys,key)){
      const dest=keys[key as keyof typeof keys]
      out[dest]=Object.hasOwn(out,dest)?null:typeof v==='string'&&v.length<=24&&/^\d+$/.test(v)?v:null
    }
  }
  return out
}

export function requestGate(budget:Budget, clock:()=>number, workspace:string,run:string,
  principals:Readonly<Record<string,string>>) {
  const principal=(owner:string)=>{
    const p=Object.hasOwn(principals,owner)?principals[owner]:null
    if(!p||!/^[A-Za-z0-9_-]{1,100}$/.test(p))throw Error('UNKNOWN_PRINCIPAL')
    return p
  }
  const isBlocked=(owner:string)=>budget.blocked(workspace,principal(owner))
  const check=(value:{ok:boolean,reason:string,until:number|null})=>{
    if(!value.ok)throw new RequestDeferred(value.until??HOLD,value.reason)
  }
  function reserve(owner:string,operation:Operation,parts:(string|number)[],background=false,guard?:(at:number)=>boolean,probe=false):Permit {
    if(!Object.hasOwn(routes,operation))throw Error('UNKNOWN_OPERATION')
    if(parts.some(value=>typeof value==='number'?!Number.isSafeInteger(value)||value<0:
      !/^[A-Za-z0-9_-]{0,100}$/.test(value)))throw Error('INVALID_ATTEMPT_SCOPE')
    const p=principal(owner)
    if(isBlocked(owner)&&!(probe&&operation==='identity'))throw new RequestDeferred(HOLD,'AUTH_REQUIRED')
    const permit={owner:p,surface:routes[operation],background,
      attempt:createHash('sha256').update(JSON.stringify([workspace,run,owner,operation,...parts])).digest('hex'),
      scope:{workspace,run,operation,task:[...parts]}}
    check(budget.reserve(permit,clock,guard))
    return permit
  }
  async function issue(owner:string,p:Permit,call:(permit:Permit)=>Reply|Promise<Reply>,guard?:(at:number)=>boolean,probe=false){
    if(p.owner!==principal(owner)||p.scope.run!==run||p.scope.workspace!==workspace||
      !Object.hasOwn(routes,p.scope.operation)||routes[p.scope.operation as Operation]!==p.surface)
      throw Error('WRONG_PERMIT')
    if(isBlocked(owner)&&!(probe&&p.scope.operation==='identity'))throw new RequestDeferred(HOLD,'AUTH_REQUIRED')
    check(budget.start(p,clock,guard))
    // A thrown response has no trusted receipt. Its permit remains charged.
    const raw=await call(p)
    const status=Number.isInteger(raw?.status)&&raw.status>=100&&raw.status<=599?raw.status:502
    const evidence=headers(raw?.headers)
    budget.observe(p,clock,status,evidence)
    if(status===401||status===403)budget.blockAccess(workspace,p.owner)
    return {status,evidence,body:raw?.body,pause:status===429?budget.pause(p,clock):0}
  }
  async function restore(owner:string,id:string,checkIdentity:(p:Permit)=>Reply|Promise<Reply>){
    if(!isBlocked(owner)||!/^[A-Za-z0-9_-]{1,40}$/.test(id))return false
    const p=reserve(owner,'identity',['restore',id],false,undefined,true)
    const result=await issue(owner,p,checkIdentity,undefined,true)
    const found=result.body as {principal?:unknown}
    if(result.status!==200||found?.principal!==principal(owner))return false
    budget.restoreAccess(workspace,principal(owner))
    return true
  }
  return {reserve,issue,isBlocked,restore}
}
export type RequestGate=ReturnType<typeof requestGate>
