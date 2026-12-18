import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {directory,dispose} from './files.ts'
import {capture,initProject,openProject,labReview,START,reopenDeal} from './project.ts'
import {drainApproved,restoreApproved,workApproved} from '../src/execution.ts'
import {executionReport} from '../src/execution-report.ts'
import {fixtureScore} from './audit.ts'
import {LEASE} from '../src/outbox.ts'

export const child=fileURLToPath(new URL('./project-child.ts',import.meta.url))
const captureReport=(r:ReturnType<typeof openProject>,p:Awaited<ReturnType<typeof labReview>>['plan'])=>
  ({observed:executionReport(p,r.queue,r.parent.clock()),fixtureAudit:fixtureScore(r.db)})

export async function projectCrash(kind:'CLAIM'|'MARK'|'EFFECT'){
  const dir=directory(),expected={CLAIM:84,MARK:85,EFFECT:86}[kind]
  try{
    const r=await initProject(dir)
    const p=await labReview(r,['M1','M2','M3'])
    r.close()
    const exit=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning',child,dir,kind],
      {encoding:'utf8',timeout:10_000}).status
    if(exit!==expected)throw Error('PROJECT_CRASH_NOT_REACHED')
    let now=START
    const recovery=openProject(dir,()=>now)
    try{
      const before=captureReport(recovery,p.plan)
      now+=LEASE+1
      await drainApproved(recovery)
      return {exit,before,after:captureReport(recovery,p.plan),
        firstBatchRequests:recovery.db.calls().filter(c=>c.job===p.plan.jobs[0].id).length,
        firstBatchTrail:recovery.queue.history().filter(a=>a.id===p.plan.jobs[0].id).map(x=>x.action)}
    }finally{recovery.close()}
  }finally{dispose(dir)}
}

export async function scenario(kind:string){
  const dir=directory()
  try{
    let now=START
    const sample=capture()
    const m1=sample.scope.owners[0].pages[0].members.find(m=>m.id==='M1')!
    if(kind==='veto'){sample.scope.owners[0].pages[0].members.push({...m1,id:'M9'});sample.scope.exceptions.push('M9')}
    const r=await initProject(dir,()=>now,sample)
    try{
      const {plan}=await labReview(r,kind==='veto'?['M2','M3']:['M1','M2','M3'])
      const job=plan.jobs[0]
      if(kind==='missingOwner'||kind==='restoredOwner')r.db.access('B',false)
      if(kind==='pairDrift')r.db.add({...m1,id:'M9'})
      if(kind==='newPair')r.db.add({...m1,id:'M9',contactId:'C2'})
      if(kind==='late')r.db.late('M2')
      if(kind==='reopen')await reopenDeal(r)
      const faults={'lost':'AFTER_EFFECT','beforeEffect':'500','pendingApproval':'APPROVAL_PENDING',
        'noMatch':'NO_MATCH','invalidCampaign':'REMOVED','unauthorized':'403','invalidRequest':'422','rateLimited':'429'} as const
      const fault=faults[kind as keyof typeof faults]
      if(fault)await workApproved({...r,provider:{...r.provider,
        attempt:j=>r.transport.send(j.owner,j.id,r.transport.make(j),fault)}})
      if(kind==='inFlightPairRace'){
        await workApproved({...r,provider:{...r.provider,attempt:j=>{
          r.db.add({...m1,id:'M9'})
          return r.provider.attempt(j)
        }}})
      }
      if(kind==='unreadable'){
        await workApproved({...r,provider:{...r.provider,attempt:j=>{
          const reply=r.provider.attempt(j);r.db.access(j.owner,true,false);return reply
        }}})
      }
      now+=1000
      await drainApproved(r)
      const initial=captureReport(r,plan)
      if(kind==='restoredOwner'){
        r.db.access('B',true)
        await drainApproved(r)
        const withoutRelease=captureReport(r,plan)
        for(const j of plan.jobs.filter(j=>j.owner==='B'))await restoreApproved(r,j.id)
        await drainApproved(r)
        return {initial,withoutRelease,final:captureReport(r,plan)}
      }
      if(kind==='unreadable'){
        r.db.access('A',true)
        r.queue.requestRecovery(job,now,'RECHECK')
        await drainApproved(r)
        return {initial,final:captureReport(r,plan)}
      }
      if(kind==='rateLimited'){
        now=START+6000
        await drainApproved(r)
        return {initial,final:captureReport(r,plan)}
      }
      return initial
    }finally{r.close()}
  }finally{dispose(dir)}
}

export async function rollback(){
  const dir=directory()
  try{
    const {approve}=await import('../src/review.ts')
    const r=await initProject(dir)
    try{
      const p=r.parent.ledger.view(r.parent.signal,START)!
      let error='ROLLBACK_NOT_REACHED'
      try{await approve(r.parent,r.queue,'LAB_REVIEWER',
        {action:'SIMULATED_STOP',reference:'R-1',digest:p.fingerprint,members:['M1','M2','M3']},true)
      }catch(e){if(e instanceof Error&&e.message==='INJECTED_ROLLBACK')error=e.message}
      if(error==='ROLLBACK_NOT_REACHED')throw Error(error)
    }finally{r.close()}
    const b=openProject(dir)
    try{
      const before={intents:b.queue.intents(),audit:b.queue.history().length,...fixtureScore(b.db)}
      const accepted=await labReview(b,['M1','M2','M3'])
      return {before,after:captureReport(b,accepted.plan)}
    }finally{b.close()}
  }finally{dispose(dir)}
}
