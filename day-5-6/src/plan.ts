// Deliberately restricted to a local fixture. A digest records content. It does not authenticate anybody.
import {digest,key,instant,PILOT,inPilot,validSignal} from '../compat/day4/model.ts'
import type {Signal,Current,Scope} from '../compat/day4/model.ts'
import {preview} from '../compat/day4/preview.ts'
import type {Ledger} from '../compat/day4/ledger.ts'

import {buildJobs,demand} from './operations.ts'
import type {Plan,Review} from './operations.ts'
export * from './operations.ts'

export type Context={signal:Signal,current:Current,scope:Scope}

export function reviewForLab(ctx:Context,db:Ledger,now:number,selected?:string[]):Review {
  const {signal,current,scope}=ctx
  demand(validSignal(signal)&&inPilot(signal,PILOT)&&signal.accountId==='ACME','WRONG_PILOT')
  const p=preview(db,signal,current,scope,new Date(now).toISOString())
  demand(p.status==='PREVIEW' && p.writeAllowed===false && p.source==='SIMULATED','NO_CURRENT_PREVIEW')
  const members=p.rows.filter(r=>r.decision==='STOP_CANDIDATE').map(r=>r.member).sort()
  return {kind:'LAB_REVIEW',fingerprint:p.digest,members:selected?[...selected].sort():members,expires:now+120_000}
}
export function prepare(ctx:Context,db:Ledger,review:Review,now:number):Plan {
  const {signal,current,scope}=ctx
  demand(validSignal(signal)&&inPilot(signal,PILOT)&&signal.accountId==='ACME','WRONG_PILOT')
  demand(Number.isSafeInteger(now)&&now>=0&&instant(scope.observedAt),'INVALID_CLOCK')
  const p=preview(db,signal,current,scope,new Date(now).toISOString())
  demand(p.status==='PREVIEW'&&p.source==='SIMULATED'&&p.writeAllowed===false,'NO_CURRENT_PREVIEW')
  demand(!p.gaps.length&&scope.owners.map(o=>o.id).sort().join(',')==='A,B','INCOMPLETE_ROSTER')
  demand(review?.kind==='LAB_REVIEW' && review.fingerprint===p.digest,'REVIEW_DRIFT')
  demand(Number.isSafeInteger(review.expires)&&review.expires>now&&review.expires<=now+120_000,'EXPIRED_REVIEW')
  const select=(label:string)=>p.rows.filter(r=>r.decision===label).map(r=>r.member).sort()
  const targets=select('STOP_CANDIDATE')
  demand(targets.length>0 && Array.isArray(review.members)&&
    JSON.stringify([...review.members].sort())===JSON.stringify(targets),'REVIEW_SET_MISMATCH')
  const run=digest(['win-v1',key(signal)])
  const normalized:Review={kind:'LAB_REVIEW',fingerprint:p.digest,members:targets,expires:review.expires}
  const binding=digest(['lab-plan-v1',run,p.digest,targets,review.expires])
  const jobs=buildJobs(run,binding,targets,scope.members)
  return {run,binding,review:normalized,jobs,targets,protected:select('PRESERVE'),manual:select('REVIEW'),
    observed:p.rows.map(r=>r.member).sort(),revision:signal.revision}
}
