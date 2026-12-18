import {budget} from '../../day-7-8/src/budget.ts'
import {trial,recover} from './experiment.mjs'
import {stages} from '../src/model.ts'
import {projectCrash} from '../../day-5-6/lab/project-trace.ts'
import {directory,dispose} from '../../day-5-6/lab/files.ts'
import {START} from '../../day-5-6/lab/project.ts'
import {initialize,time,WIN,audit} from '../../day-7-8/lab/integrated.ts'
import {nextWork,runWorker} from '../../day-7-8/src/worker-adapter.ts'
import {freeze,evidence} from '../../day-7-8/src/integrated-evidence.ts'
import {walkSweep} from '../../day-7-8/lab/project-scenarios.ts'

// A fresh Day 7 budget for each counterfactual. Stops remain in the benchmark fake.
export function comparisons(){
  return ['late','clean','after','sibling'].map(kind=>trial(kind,(caseId:string,strategy:string)=>{
    const book=budget()
    const req=(owner:string,n:number)=>({owner:'SCALE-'+owner,surface:'campaign' as const,
      attempt:[caseId,strategy,owner,n].join('_'),
      scope:{workspace:'SCALE',run:caseId+'-'+strategy,operation:'STOP',task:[owner,n]}})
    return {
      admit(owner:string,n:number){
        if(!book.reserve(req(owner,n),START).ok||!book.start(req(owner,n),START).ok)throw Error('SCALE_QUOTA')
      },
      receipt(owner:string,n:number,code:number){book.observe(req(owner,n),START,code)},
      count:()=>book.snapshot().permits.length,
      close:()=>book.close()
    }
  }))
}

export async function recovery(){
  const replay=recover()
  const recoveryFrames=stages(replay.frames)
  const project=[]
  for(const step of ['MARK','EFFECT'] as const){
    const r=await projectCrash(step)
    project.push({exit:r.exit,phase:r.before.observed.jobs[0].phase,
      beforeVerified:r.before.observed.totals.verified,beforeEffects:r.before.fixtureAudit.effects,
      firstBatchAttempts:r.firstBatchRequests,totalAttempts:r.after.fixtureAudit.providerRequests,
      unresolved:r.after.observed.unresolved.map(u=>({member:u.member,reason:u.reason})),
      trace:r.firstBatchTrail})
  }
  return {...replay,frames:recoveryFrames,project}
}

export async function protection(late:boolean){
  const d=directory()
  try{
    const clock=time(),lab=await initialize(d,clock)
    try{
      const sibling={id:'M10',owner:'A',campaignId:'P1',contactId:'C1',state:'active'} as const
      let injected=false
      if(!late)lab.project.db.add(sibling)
      const worker=lab.makeWorker()
      const original=worker.transport
      worker.transport=(op,owner,p,j)=>{
        if(late&&!injected&&op==='STOP'&&owner==='A'){
          injected=true
          lab.project.db.add(sibling)
        }
        return original(op,owner,p,j)
      }
      await runWorker(worker,t=>clock.at=t,START+20_000)
      const s=freeze(lab.plan,['A','B'],WIN,START)
      const rounds=[]
      for(let i=1;i<=2;i++){
        clock.at+=5000
        const end=clock.at+120_000, id='r'+i
        lab.scan.begin(s,id,clock.at,end)
        await walkSweep(lab,s,id,worker,end)
        rounds.push(lab.scan.read(s,id))
      }
      const result=evidence(s,rounds,lab.plan,lab.project.queue)
      const stopped=rounds.some(p=>p.rows.get('A/P1/leads')?.some(r=>r.id==='M10'&&r.status==='stopped'))
      const a=audit(lab)
      return {injected:late?'AFTER_PREFLIGHT':'BEFORE_PREFLIGHT',owner:'A',campaign:'P1',member:'M10',
        stopRequests:a.byOperation['A/STOP']??0,stopped,discovered:result.unreviewed,unresolved:result.unresolved,
        state:lab.project.queue.states(lab.run).find(j=>j.owner==='A')?.reason,coverage:result.scopedEvidence}
    }finally{lab.close()}
  }finally{dispose(d)}
}
