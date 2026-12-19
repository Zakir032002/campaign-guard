import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {directory,dispose} from '../../day-5-6/lab/files.ts'
import {START,reopenDeal} from '../../day-5-6/lab/project.ts'
import {freeze,evidence} from '../src/integrated-evidence.ts'
import {nextWork,pending,runWorker} from '../src/worker-adapter.ts'
import type {Worker} from '../src/worker-adapter.ts'
import type {Scope} from '../src/evidence.ts'
import type {PageQuery} from '../src/scan-store.ts'
import {audit,initialize,openLab,time,WIN} from './integrated.ts'
import type {PageFault} from './integrated.ts'
type Lab=ReturnType<typeof openLab>

export async function walkSweep(lab:Lab,scope:Scope,round:string,worker:Worker,horizon:number,fault:PageFault=()=>null,max=400) {
  for(let i=0;i<max;i++){
    if(lab.clock.at>horizon)return
    // Yield after each page even when many campaigns are due.
    if(await nextWork(worker))continue
    const urgent=(owner:string,campaign:string)=>lab.project.queue.states(lab.run).some(j=>
      j.owner===owner&&j.phase==='CHECK'&&lab.plan.jobs.some(k=>k.id===j.id&&k.pairs.some(p=>p.campaign===campaign)))
    if(await lab.scan.step(scope,round,()=>lab.clock.at,lab.gate,(q,p)=>lab.pageTransport(q,p,fault),urgent))continue
    const next=Math.min(lab.scan.nextAt(round),
      ...pending(worker,lab.plan,lab.clock.at).filter(t=>t.ready>lab.clock.at).map(t=>t.ready))
    if(next>lab.clock.at&&next<=horizon){lab.clock.at=next;continue}
    return
  }
  if(max===400)throw Error('SCAN_WORK_BOUND')
}

export async function reconcileCase(kind:'healthy'|'lostAccess'|'pendingApproval'|'lostReceipt'|'newEnrollment'|
  'quotaExhaustion'|'controlDrift'|'sibling'|'newCampaign',options:{
    capture?:boolean,pendingLast?:boolean,latePages?:boolean,fault?:(q:PageQuery)=>ReturnType<PageFault>
  }={}){
  const dir=directory()
  try{
    const clock=time()
    const lab=await initialize(dir,clock)
    try{
      if(kind==='lostAccess')lab.project.db.access('B',false)
      if(kind==='quotaExhaustion'){
        clock.at-=40_000
        await lab.preload(25,'A','capacity')
        clock.at=START
      }
      let refused=false
      const worker=lab.makeWorker([], (op,owner)=>kind==='lostReceipt'&&op==='STOP'&&owner==='A'&&!refused?
        (refused=true,'AFTER_EFFECT'):undefined)
      await runWorker(worker,at=>clock.at=at,START+20_000)
      const s=freeze(lab.plan,lab.project.parent.pilot.expectedOwners.map(p=>p.owner),WIN,START)
      const rounds=[]
      const packets=[]
      for(let i=1;i<=2;i++){
        const name=options.capture?'operator-'+kind+'-'+i:'round-'+i
        clock.at=Math.max(clock.at+5000,START+i*5000)
        const horizon=kind==='quotaExhaustion'?clock.at+2500:clock.at+120_000
        if(i===1&&kind==='newEnrollment'){
          lab.addEvent('S1','A','P1','C1','sent',WIN+1000)
          if(options.latePages){
            lab.addEvent('S2','A','P1','C1','sent',WIN-2000)
            lab.addEvent('S3','A','P1','C1','sent',WIN-1000)
          }
        }
        if(i===2&&kind==='newEnrollment'){
          lab.removeEvents()
          lab.project.db.add({id:'M9',owner:'A',contactId:'C2',campaignId:'P1',state:'active'})
          lab.addEvent('S2','A','P1','C2','sent',WIN+2000)
        }
        if(i===1&&kind==='pendingApproval'){
          if(options.pendingLast){
            lab.addEvent('AA','A','P1','C4','approval_required')
            lab.addEvent('AB','A','P1','C2','approval_required')
          }
          lab.addEvent('Q-A1','A','P1','C1','approval_required')
        }
        if(i===2&&kind==='pendingApproval')lab.removeEvents()
        if(i===2&&kind==='controlDrift'){
          lab.project.db.remove('M4')
          lab.project.db.add({id:'M4',owner:'A',contactId:'C1',campaignId:'O1',state:'stopped'})
          lab.project.db.remove('M7')
        }
        if(i===2&&kind==='sibling')
          lab.project.db.add({id:'M9',owner:'A',contactId:'C1',campaignId:'P1',state:'active'})
        if(i===2&&kind==='newCampaign'){
          lab.newCampaign('NEW','A')
          // The operator demonstration follows a known contact into a newly
          // discovered campaign. Leave the original Day 8 replay unchanged.
          if(options.capture){
            lab.project.db.add({id:'M9',owner:'A',contactId:'C1',campaignId:'NEW',state:'active'})
            lab.addEvent('S9','A','NEW','C1','sent',WIN+1000)
          }
        }
        lab.scan.begin(s,name,clock.at,horizon)
        await walkSweep(lab,s,name,worker,horizon,options.fault)
        if(options.capture)packets.push(lab.scan.packet(s,name))
        rounds.push(lab.scan.read(s,name))
      }
      return {scope:s,reviewDigest:lab.plan.review.fingerprint,receivedAt:lab.plan.approval?.grantedAt,
        cutoff:clock.at,results:evidence(s,rounds,lab.plan,lab.project.queue),audit:audit(lab),
        jobs:lab.project.queue.states(lab.run),
        ...(options.capture?{capture:{schema:1,kind,source:'SIMULATED',signal:lab.project.parent.signal,
          preview:lab.project.parent.ledger.view(lab.project.parent.signal,START),
          plan:lab.plan,packets,attempts:lab.project.queue.attempts(lab.run)}}:{})}
    }finally{lab.close()}
  }finally{dispose(dir)}
}

export async function deadlineTrial(policy:'fifo'|'deadline'){
  const dir=directory()
  try{
    const clock=time(),lab=await initialize(dir,clock)
    try{
      clock.at-=40_000
      await lab.preload(29,'B','last-slot')
      clock.at=START
      // FIFO's first B job is C1. The positive hints put C2 ahead.
      lab.addEvent('H1','B','P2','C1','scheduled',null,START+50_000)
      lab.addEvent('H2','B','P2','C2','scheduled',null,START+5000)
      const worker=lab.makeWorker(lab.hints(),undefined,policy)
      const schedule=pending(worker,lab.plan,clock.at)
      await runWorker(worker,at=>clock.at=at,START+65_000)
      const requests=audit(lab)
      const timing=schedule.map(t=>{
        const start=requests.actual.find(r=>r.operation==='STOP'&&r.reference===t.id)?.at??null
        return {job:t.id,owner:t.owner,queued:t.queued,due:t.due,firstStopAt:start,
          missed:t.due===null?null:start===null?clock.at>=t.due:Number(start)>=t.due}
      })
      return {policy,start:START,cutoff:clock.at,oldestMs:Math.max(0,...timing.filter(t=>t.firstStopAt===null)
        .map(t=>clock.at-t.queued)),unknownDeadlines:timing.filter(t=>t.due===null).length,timing,requests}
    }finally{lab.close()}
  }finally{dispose(dir)}
}

export async function refusalTrial(reopen=false){
  const dir=directory()
  try{
    const clock=time(),lab=await initialize(dir,clock)
    try{
      lab.addEvent('H1','A','P1','C1','scheduled',null,START+5000)
      let refused=false
      const worker=lab.makeWorker(lab.hints(),(op,owner)=>op==='STOP'&&owner==='A'&&!refused?
        (refused=true,'429'):undefined)
      await nextWork(worker)
      clock.at=START+1
      await nextWork(worker)
      await nextWork(worker)
      if(reopen)await reopenDeal(lab.project)
      clock.at=START+5999
      await nextWork(worker)
      clock.at=START+6000
      await nextWork(worker)
      const trace=audit(lab)
      const stops=trace.actual.filter(r=>r.operation==='STOP'&&r.owner==='A')
      return {reopen,start:START,due:START+5000,resumed:stops[1]?.at??null,
        missed:stops[1]!==undefined&&Number(stops[1].at)>=START+5000,trace,
        jobs:lab.project.queue.states(lab.run)}
    }finally{lab.close()}
  }finally{dispose(dir)}
}

export async function restartTrials(){
  const child=fileURLToPath(new URL('./integrated-child.mjs',import.meta.url))
  const rows=[]
  for(const [kind,expected] of [['RESERVE',87],['MARK',85],['EFFECT',86]] as const){
    const dir=directory()
    try{
      const init=await initialize(dir,time())
      init.close()
      const args=['--disable-warning=ExperimentalWarning',child,dir]
      const exit=spawnSync(process.execPath,[...args,kind,String(START)],{timeout:12000}).status
      if(exit!==expected)throw Error('CRASH_POINT_NOT_REACHED')
      const before=openLab(dir,time())
      const phase=before.project.queue.states(before.run)[0].phase
      const beforeAudit=audit(before)
      before.close()
      const resumed=spawnSync(process.execPath,[...args,'RECOVER',String(START+5001)],{timeout:12000})
      if(resumed.status!==0)throw Error('RECOVERY_CHILD_FAILED')
      const after=openLab(dir,{at:START+5001})
      try{
        const trace=audit(after)
        rows.push({kind,exit,phase,finalPhase:after.project.queue.states(after.run)[0].phase,
          beforePermits:beforeAudit.permits,unusedPermits:trace.unusedPermits,
          recoveryReads:trace.actual.filter(r=>r.operation==='RECOVERY').length,
          stopRequests:trace.actual.filter(r=>r.operation==='STOP').length})
      }finally{after.close()}
    }finally{dispose(dir)}
  }
  return rows
}
