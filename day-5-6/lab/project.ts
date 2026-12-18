import { join } from 'node:path'
import { chmodSync,existsSync } from 'node:fs'
import { Ledger } from '../../day-3-4/src/ledger.ts'
import { baseline,change,clock,pilot } from '../../day-3-4/src/samples.ts'
import { FixtureReader } from '../../day-3-4/src/source.ts'
import { processSignal } from '../../day-3-4/src/orchestrate.ts'
import type { ParentSource } from '../src/parent.ts'
import { approve } from '../src/review.ts'
import { outbox } from '../src/outbox.ts'
import { fakeFuse } from './fake-fuse.ts'
import { mockTransport } from './transport.ts'

export const START=clock()
export const LAB_REVIEWER='LAB_REVIEWER'
export const capture=baseline
export function openProject(dir:string,clockFn=clock,sample=capture(),config=pilot){
  const ledger=new Ledger(join(dir,'parent.sqlite'))
  const queue=outbox(join(dir,'outbox.sqlite'))
  const db=fakeFuse(join(dir,'provider.sqlite'))
  for(const file of ['parent.sqlite','outbox.sqlite','provider.sqlite'])chmodSync(join(dir,file),0o600)
  const reader=new FixtureReader(config,sample)
  const parent:ParentSource={ledger,clock:clockFn,pilot:config,signal:sample.signal,reader}
  const members=sample.scope.owners.flatMap(o=>o.pages.flatMap(p=>p.members))
  const transport=mockTransport(db,members,clockFn)
  return {dir,parent,queue,db,transport,provider:transport.port,close(){db.close();queue.close();ledger.close()}}
}

export async function initProject(dir:string,clockFn=clock,sample=capture(),config=pilot){
  if(['parent.sqlite','outbox.sqlite','provider.sqlite'].some(f=>existsSync(join(dir,f))))throw Error('SESSION_ALREADY_EXISTS')
  const r=openProject(dir,clockFn,sample,config)
  try{
    const result=await processSignal({...r.parent,deliveryId:r.parent.signal.deliveryId,day2Decision:'UNKNOWN'})
    if(result.status!=='CURRENT'||!result.preview)throw Error('NO_CURRENT_PREVIEW')
    r.db.seed({owners:sample.scope.owners.map(o=>({id:o.owner})),
      members:sample.scope.owners.flatMap(o=>o.pages.flatMap(p=>p.members)),campaigns:sample.scope.campaigns})
    return r
  }catch(e){r.close();throw e}
}

export function labReview(r:ReturnType<typeof openProject>,members:string[],ref='R-1'){
  const p=r.parent.ledger.view(r.parent.signal,r.parent.clock())
  return approve(r.parent,r.queue,LAB_REVIEWER,{action:'SIMULATED_STOP',reference:ref,digest:p?.fingerprint,members})
}

export async function reopenDeal(r:ReturnType<typeof openProject>){
  const cap=change(8,'E8',true,false)
  const reader=new FixtureReader(r.parent.pilot,cap)
  return processSignal({...r.parent,deliveryId:'E8',reader,day2Decision:'UNKNOWN'})
}
