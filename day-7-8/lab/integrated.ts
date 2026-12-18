import {join} from 'node:path'
import {connect,atomic} from '../../day-5-6/src/sql.ts'
import {openProject,initProject,labReview,START,capture} from '../../day-5-6/lab/project.ts'
import {budget} from '../src/budget.ts'
import {requestGate,routes} from '../src/request-gate.ts'
import type {Operation,Permit} from '../src/request-gate.ts'
import {pilot as defaultPilot} from '../../day-3-4/src/samples.ts'
import type {PageQuery} from '../src/scan-store.ts'
import type {Row} from '../src/evidence.ts'
import {scans} from '../src/scan-store.ts'
import {runFor} from '../../day-5-6/src/execution.ts'
import type {Job} from '../../day-5-6/src/operations.ts'
import type {Fault} from '../../day-5-6/lab/fake-fuse.ts'
import type {Hint} from '../src/scheduler.ts'
import type {Worker} from '../src/worker-adapter.ts'

export const WIN=START-60_000
export const actors={A:'FUSE-USER-A',B:'FUSE-USER-B'}
export const time=()=>({at:START})
type Clock=ReturnType<typeof time>
type FaultInjector=(operation:Operation,owner:string,job:Job|null)=>Fault|undefined
export type PageFault=(q:PageQuery)=>{status:number,headers?:unknown,body?:unknown}|null

export async function initialize(dir:string,clock:Clock,sample=capture(),config=defaultPilot,targets=['M1','M2','M3']){
  const project=await initProject(dir,()=>clock.at,sample,config)
  try{await labReview(project,targets)}
  finally{project.close()}
  return openLab(dir,clock,sample,config)
}

export function openLab(dir:string,clock:Clock,sample=capture(),config=defaultPilot){
  const project=openProject(dir,()=>clock.at,sample,config)
  const run=runFor(project.parent)
  const plan=project.queue.plan(run)
  if(!plan){project.close();throw Error('NO_LAB_APPROVAL')}
  const b=budget(join(dir,'quota.sqlite')), scan=scans(join(dir,'scan.sqlite'))
  const wire=connect(join(dir,'transport.sqlite'))
  atomic(wire,()=>wire.exec(`
    CREATE TABLE IF NOT EXISTS wire(n INTEGER PRIMARY KEY,permit TEXT, owner TEXT,operation TEXT,at INTEGER,reference TEXT);
    CREATE TABLE IF NOT EXISTS lab_events(id TEXT,owner TEXT,campaign TEXT,contact TEXT,bucket TEXT,sent_at INTEGER,due INTEGER,
      PRIMARY KEY(owner,campaign,id,bucket));
    CREATE TABLE IF NOT EXISTS lab_campaigns(id TEXT PRIMARY KEY,owner TEXT);
  `))
  const gate=requestGate(b,()=>clock.at,'lab',run,actors)
  function spy(p:Permit,owner:string,operation:Operation,reference:string){
    wire.prepare('INSERT INTO wire(permit,owner,operation,at,reference) VALUES(?,?,?,?,?)')
      .run(p?.attempt??null,owner,operation,clock.at,reference)
  }
  function makeWorker(hints:Hint[]=[],fault:FaultInjector=()=>undefined,policy:Worker['policy']='deadline'):Worker{
    return {execution:project,gate,hints,policy,transport(operation,owner,permit,job){
      spy(permit,owner,operation,job.id)
      const choice=fault(operation,owner,job)
      if(operation==='STOP')return project.transport.send(owner,job.id,project.transport.make(job),choice)
      if(choice==='429')return {status:429,headers:{'Retry-After':'6'}}
      const body=project.db.readOwner(owner,clock.at)
      return {status:body.status,body}
    }}
  }
  function pageTransport(q:PageQuery,p:Permit,fault:PageFault=()=>null) {
    spy(p,q.owner,q.bucket,[q.round,q.campaign,q.page].join('/'))
    const failure=fault(q)
    if(failure)return failure
    const captured=project.db.readOwner(q.owner,clock.at)
    if(captured.status!==200||!captured.members||!captured.campaigns)return {status:captured.status}
    const newCampaigns=wire.prepare('SELECT id FROM lab_campaigns WHERE owner=? ORDER BY id')
      .all(q.owner).map(x=>String(x.id))
    const inventory=[...new Set([...captured.campaigns,...newCampaigns])].sort()
    const enrollment=captured.members.filter(m=>m.campaignId===q.campaign)
    if(q.bucket!=='inventory'&&!inventory.includes(q.campaign))return {status:404}
    const events=wire.prepare('SELECT * FROM lab_events WHERE owner=? AND campaign=? AND bucket=? ORDER BY id')
      .all(q.owner,q.campaign,q.bucket).map(x=>({id:String(x.id),contactId:String(x.contact),status:q.bucket,
        campaignId:q.campaign,sentAt:x.sent_at as number|null}))
    let items:Row[]
    if(q.bucket==='inventory')items=inventory.map(id=>({id,status:'active'}))
    else if(q.bucket==='leads')items=enrollment.map(m=>({id:m.id,contactId:m.contactId,campaignId:q.campaign,status:m.state}))
    else{
      const pending=enrollment.filter(m=>q.bucket==='scheduled'?m.scheduled:q.bucket==='approval_required'?m.approvalRequired:m.late)
      items=[...events,...pending.map(m=>({id:'Q-'+m.id,status:q.bucket,contactId:m.contactId,
        campaignId:q.campaign,sentAt:q.bucket==='sent'?WIN+1:null}))]
    }
    items.sort((a,b)=>a.id.localeCompare(b.id))
    const pageSize=q.limit
    return {status:200,body:{...q,asOf:clock.at,pageSize,total:items.length,
      totalPages:Math.max(1,Math.ceil(items.length/pageSize)),items:items.slice((q.page-1)*pageSize,q.page*pageSize)}}
  }
  function addEvent(id:string,owner:string,campaign:string,contact:string,bucket:'sent'|'scheduled'|'approval_required',
    sentAt:number|null=null,due:number|null=null) {
    wire.prepare('INSERT INTO lab_events VALUES(?,?,?,?,?,?,?)').run(id,owner,campaign,contact,bucket,sentAt,due)
  }
  function removeEvents(){
    wire.prepare('DELETE FROM lab_events').run()
  }
  function hints():Hint[]{
    // Existing sanitized fixture scheduling hints, not an unmetered provider read.
    return wire.prepare("SELECT * FROM lab_events WHERE bucket IN ('scheduled','approval_required') ORDER BY id").all().map(r=>({
      run,owner:String(r.owner),contact:String(r.contact),campaign:String(r.campaign),
      observed:clock.at,due:r.due as number|null,status:r.bucket as Hint['status']
    }))
  }
  function identity(owner:string,p:Permit){
    spy(p,owner,'identity','auth-restore')
    const credential=project.db.readOwner(owner,clock.at)
    return {status:credential.status,body:credential.status===200?{principal:actors[owner as 'A'|'B']}:null}
  }
  const actual=()=>wire.prepare('SELECT permit,owner,operation,at,reference FROM wire ORDER BY n').all()
  async function preload(n:number,owner:'A'|'B',label:string){
    for(let i=0;i<n;i++){
      const operation='campaign_details'
      const permit=gate.reserve(owner,operation,['pre-existing-traffic',label,i])
      await gate.issue(owner,permit,p=>{
        spy(p,owner,operation,'prior')
        return {status:200}
      })
    }
  }
  return {dir,clock,project,run,plan,b,scan,gate,makeWorker,pageTransport,hints,preload,actual,
    addEvent,removeEvents,identity,
    newCampaign:(id:string,owner:string)=>wire.prepare('INSERT INTO lab_campaigns VALUES(?,?)').run(id,owner),
    close(){wire.close();scan.close();b.close();project.close()}}
}

export function audit(lab:ReturnType<typeof openLab>){
  const ledger=lab.b.snapshot(),actual=lab.actual()
  const permits=new Map(ledger.permits.map(x=>[x.id,x]))
  const seen=new Set()
  for(const request of actual){
    const p=permits.get(request.permit)
    const scope=typeof p?.scope==='string'?JSON.parse(p.scope):null
    const task=scope?.task
    const linked=Array.isArray(task)&&(
      ['PREFLIGHT','STOP','RECOVERY','VALIDATION'].includes(String(request.operation))?task[0]===request.reference:
      request.operation==='campaign_details'?task[0]==='pre-existing-traffic':
      request.operation==='identity'?task[0]==='restore':
      [task[0],task[1],task[3]].join('/')===request.reference)
    if(!p||p.started===null||scope?.operation!==request.operation||scope.run!==lab.run||
      p.pool!==JSON.stringify([actors[request.owner as 'A'|'B'],routes[request.operation as Operation]])||seen.has(request.permit)||
      !linked)
      throw Error('TRANSPORT_WITHOUT_MATCHING_PERMIT')
    seen.add(request.permit)
  }
  const byOperation:Record<string,number>={}
  const byOwner:Record<string,number>={}
  for(const r of actual){
    const group=[r.owner,r.operation].join('/')
    byOperation[group]=(byOperation[group]??0)+1
    const owner=String(r.owner)
    byOwner[owner]=(byOwner[owner]??0)+1
  }
  return {requests:actual.length,byOperation,byOwner,permits:ledger.permits.length,
    unusedPermits:ledger.permits.filter(p=>!seen.has(p.id)).length,ledger,actual}
}
