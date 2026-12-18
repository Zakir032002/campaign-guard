import {join} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {openLedger} from '../compat/day4/ledger.ts'
import {DEMO_NOW} from '../compat/day4/model.ts'
import {prepare,reviewForLab} from '../src/plan.ts'
import type {Context,Plan} from '../src/plan.ts'
import {outbox} from '../src/outbox.ts'
import {fakeFuse} from './fake-fuse.ts'
export const NOW=Date.parse(DEMO_NOW)
export function context():Context{
  const file=(n:string)=>JSON.parse(readFileSync(new URL('../fixtures/'+n+'.json',import.meta.url),'utf8'))
  return {signal:file('signal'),current:file('current'),scope:file('scope')}
}
export {directory,dispose} from './files.ts'
function connect(dir:string){
  const db=openLedger(join(dir,'preview.sqlite'))
  const queue=outbox(join(dir,'outbox.sqlite'))
  const provider=fakeFuse(join(dir,'provider.sqlite'))
  return {dir,db,queue,provider,close:()=>{provider.close();queue.close();db.close()}}
}
export function create(dir:string,ctx=context(),enqueue=true){
  const base=connect(dir)
  try {
    base.db.ingest(ctx.signal,ctx.current)
    const review=reviewForLab(ctx,base.db,NOW)
    const plan=prepare(ctx,base.db,review,NOW)
    base.provider.seed(ctx.scope)
    writeFileSync(join(dir,'simulation.json'),JSON.stringify({ctx,plan}),{flag:'wx',mode:0o600})
    if(enqueue)base.queue.enqueue(plan,NOW)
    return {...base,ctx,plan,revoked:false}
  }catch(e){base.close();throw e}
}
export function reopen(dir:string){
  // Only touched by the test/demo harness in a private temporary directory.
  const {ctx,plan}=JSON.parse(readFileSync(join(dir,'simulation.json'),'utf8')) as {ctx:Context,plan:Plan}
  return {...connect(dir),ctx,plan,revoked:false}
}
