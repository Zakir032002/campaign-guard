import {createHash} from 'node:crypto'
import {mkdir,lstat,open,writeFile,rename,unlink} from 'node:fs/promises'
import {constants,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {caseNames,demand,projectPilot} from './report-source.ts'
import {stages} from './model.ts'

export const base=fileURLToPath(new URL('../',import.meta.url))
export const handoff=join(base,'.local')
const sha=(text:string)=>createHash('sha256').update(text).digest('hex')
const json=(x:unknown)=>JSON.stringify(x,null,2)+'\n'
const int=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<10000
const alias=(v:unknown)=>typeof v==='string'&&/^[A-Z0-9_-]{1,48}$/.test(v)
const known=['late','clean','after','sibling']
const labels=['Preview','Worker exit','Restart','Late record','Restored']

function cuePlan(){
  const raw:unknown=JSON.parse(readFileSync(join(base,'demo','cues.json'),'utf8'))
  demand(Array.isArray(raw)&&raw.length===12,'BAD_CUE_PLAN')
  const positions=[[0,0],[0,1],[0,0],[0,2],[0,3],[1,0],[1,1],[1,2],[1,3],[1,4],[2,0],[2,1]]
  let prior=-1
  return raw.map((item,i)=>{
    demand(Array.isArray(item)&&item.length===5&&int(item[0])&&item[0]>prior&&item[0]<90&&
      (i!==0||item[0]===0)&&item[1]===positions[i][0]&&item[2]===positions[i][1]&&
      typeof item[3]==='string'&&/^[A-Za-z0-9 -]{1,64}$/.test(item[3]),'BAD_CUE_PLAN')
    prior=item[0]
    return [item[0],item[1],item[2],item[3]] as [number,number,number,string]
  })
}

async function directory(){
  try{await mkdir(handoff,{mode:0o700})}
  catch(e){if(!(e instanceof Error&&'code' in e&&e.code==='EEXIST'))throw e}
  demand((await lstat(handoff)).isDirectory(),'INVALID_HANDOFF_DIRECTORY')
}

async function save(name:string,data:string){
  const tmp=join(handoff,'.tmp-'+crypto.randomUUID())
  try{await writeFile(tmp,data,{flag:'wx',mode:0o600});await rename(tmp,join(handoff,name))}
  finally{await unlink(tmp).catch(()=>{})}
}

async function source(){
  const path=join(handoff,'capture.json')
  const copy=await lstat(path)
  demand(copy.isFile(),'INVALID_CAPTURE')
  const h=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const info=await h.stat(),limit=4*1024*1024
    demand(info.isFile()&&info.nlink===1&&info.size<=limit,'INVALID_CAPTURE')
    demand(Date.now()-info.mtimeMs<=86_400_000&&info.mtimeMs<=Date.now()+5000,'STALE_CAPTURE')
    const bytes=Buffer.alloc(limit+1)
    let offset=0
    while(offset<bytes.length){
      const {bytesRead}=await h.read(bytes,offset,bytes.length-offset,null)
      if(!bytesRead)break
      offset+=bytesRead
    }
    demand(offset<=limit,'INVALID_CAPTURE')
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset)))
  }finally{await h.close()}
}

type TrialBranch={requests:number,permits:number,misses404:number,reviewed:number,eligibleStopped:number,
  missed:string[],harm:string[],perOwner:{owner:string,frozen:number,reviewed:number,eligible:number,
    stopped:number,missed:string[],harm:string[]}[]}
function branch(b:TrialBranch,t:{reviewed:number,eligible:number}){
  const ids=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=100&&v.every(alias)&&new Set(v).size===v.length
  demand(b&&[b.requests,b.permits,b.misses404,b.reviewed,b.eligibleStopped].every(int)&&
    b.requests===b.permits&&b.misses404<=b.requests&&b.reviewed<=t.reviewed&&
    ids(b.missed)&&ids(b.harm)&&b.eligibleStopped+b.missed.length===t.eligible&&
    Array.isArray(b.perOwner)&&b.perOwner.length===5&&new Set(b.perOwner.map(x=>x.owner)).size===5,
    'BAD_SCALE_COUNTS')
  function add(field:'frozen'|'reviewed'|'eligible'|'stopped'){return b.perOwner.reduce((n,o)=>n+o[field],0)}
  demand(add('frozen')===t.reviewed&&add('reviewed')===b.reviewed&&add('eligible')===t.eligible&&
    add('stopped')===b.eligibleStopped&&
    JSON.stringify(b.perOwner.flatMap(o=>o.missed).sort())===JSON.stringify([...b.missed].sort())&&
    JSON.stringify(b.perOwner.flatMap(o=>o.harm).sort())===JSON.stringify([...b.harm].sort()), 'BAD_SCALE_TOTALS')
  const perOwner=b.perOwner.map(o=>{
    demand(/^R[1-5]$/.test(o.owner)&&[o.frozen,o.reviewed,o.eligible,o.stopped].every(int)&&
      o.reviewed<=o.frozen&&ids(o.missed)&&ids(o.harm)&&o.stopped+o.missed.length===o.eligible,'BAD_SCALE_OWNER')
    return {owner:o.owner,frozen:o.frozen,reviewed:o.reviewed,eligible:o.eligible,stopped:o.stopped,missed:o.missed,harm:o.harm}
  })
  return {requests:b.requests,permits:b.permits,misses404:b.misses404,reviewed:b.reviewed,
    eligibleStopped:b.eligibleStopped,missed:b.missed,harm:b.harm,perOwner}
}

function comparisons(raw:unknown){
  demand(Array.isArray(raw)&&raw.length===known.length,'BAD_SCALE_TRIALS')
  return raw.map((t,i)=>{
    demand(t?.kind===known[i]&&[t.reviewed,t.eligible,t.contacts,t.approved].every(int)&&
      ['SCOPE_ONLY','REVIEW_NEW','VETO_PAIR'].includes(t.guard),'BAD_SCALE_TRIAL')
    const newRow=t.newRow===null?null:{id:t.newRow?.id,owner:t.newRow?.owner,
      campaign:t.newRow?.campaign,contact:t.newRow?.contact}
    demand(newRow===null||Object.values(newRow).every(alias),'BAD_SCALE_ROW')
    return {kind:t.kind as string,reviewed:Number(t.reviewed),eligible:Number(t.eligible),contacts:Number(t.contacts),
      approved:Number(t.approved),guard:String(t.guard),newRow,cached:branch(t.cached,t),direct:branch(t.direct,t)}
  })
}

function recovery(raw:Awaited<ReturnType<typeof import('../lab/project-experiments.ts').recovery>>){
  demand(raw?.mode==='SIMULATED'&&[raw.exit,raw.committed,raw.uncertain,raw.jobs,raw.duplicates].every(int),
    'INVALID_RECOVERY')
  const frames=stages(raw.frames.map((f,i)=>{
    demand(f.label===labels[i]&&Array.isArray(f.rows)&&f.rows.length<=100,'BAD_FRAME_LABEL')
    return {label:labels[i],at:f.at,stopCalls:f.stopCalls,reads:f.reads,harm:f.harm,
      rows:f.rows.map(r=>{
        demand(['prospecting','onboarding','expansion','Other account','Ambiguous identity'].includes(r.purpose),
          'BAD_PURPOSE')
        return {id:r.id,owner:r.owner,campaign:r.campaign,contact:r.contact,group:r.group,state:r.state,purpose:r.purpose,late:r.late}
      })}
  }))
  for(let i=0;i<frames.length;i++){
    demand(JSON.stringify(frames[i].counts)===JSON.stringify(raw.frames[i].counts)&&
      JSON.stringify(frames[i].owners)===JSON.stringify(raw.frames[i].owners),'CONTRADICTORY_FRAME_TOTALS')
  }
  demand(Array.isArray(raw.project)&&raw.project.length===2,'MISSING_PROJECT_RECOVERY')
  const project=raw.project.map(v=>{
    demand([v.exit,v.beforeVerified,v.beforeEffects,v.totalAttempts,v.firstBatchAttempts].every(int)&&
      ['CLAIMED','CHECK'].includes(v.phase)&&Array.isArray(v.trace)&&v.trace.every(alias)&&
      Array.isArray(v.unresolved)&&v.unresolved.every(x=>alias(x.member)&&alias(x.reason)),'BAD_PROJECT_RECOVERY')
    return {exit:v.exit,phase:v.phase,beforeVerified:v.beforeVerified,beforeEffects:v.beforeEffects,
      totalAttempts:v.totalAttempts,firstBatchAttempts:v.firstBatchAttempts,trace:v.trace,
      unresolved:v.unresolved.map(x=>({member:x.member,reason:x.reason}))}
  })
  return {exit:raw.exit,committed:raw.committed,uncertain:raw.uncertain,jobs:raw.jobs,
    duplicates:raw.duplicates,frames,project}
}

function safety(raw:Awaited<ReturnType<typeof import('../lab/project-experiments.ts').protection>>[]){
  demand(Array.isArray(raw)&&raw.length===2,'MISSING_GUARD_EVIDENCE')
  return raw.map((x,i)=>{
    demand(x.injected===(i?'AFTER_PREFLIGHT':'BEFORE_PREFLIGHT')&&
      (i===1||x.stopRequests===0&&!x.stopped),'PROTECTION_VETO_FAILED')
    demand(['BEFORE_PREFLIGHT','AFTER_PREFLIGHT'].includes(x.injected)&&alias(x.member)&&alias(x.owner)&&alias(x.campaign)&&
      typeof x.stopped==='boolean'&&int(x.stopRequests)&&Array.isArray(x.discovered)&&
      x.discovered.every(r=>r.split('/').length===4&&r.split('/').every(alias))&&
      Array.isArray(x.unresolved)&&x.unresolved.every(alias)&&
      (alias(x.state)||x.state===undefined)&&['COMPLETE','HELD'].includes(x.coverage),'INVALID_GUARD_EVIDENCE')
    return {injected:x.injected,member:x.member,owner:x.owner,campaign:x.campaign,stopped:x.stopped,
      stopRequests:x.stopRequests,discovered:x.discovered,unresolved:x.unresolved,state:x.state??'UNOBSERVED',coverage:x.coverage}
  })
}

export function assemble(raw:unknown){
  const capture=raw as {schema:unknown,mode:unknown,pilots:unknown[],trials:unknown,
    recovery:Parameters<typeof recovery>[0],safety:Parameters<typeof safety>[0]}
  demand(capture?.schema===1&&capture.mode==='SIMULATED'&&Array.isArray(capture.pilots)&&
    capture.pilots.length===caseNames.length,'BAD_CAPTURE_SCHEMA')
  const pilot=capture.pilots.map((p,i)=>projectPilot(p,caseNames[i]))
  return {schema:2,state:'AVAILABLE' as const,source:'SIMULATED',native:'UNKNOWN',demand:'UNKNOWN',liveValidation:'UNTESTED',
    pilot,trials:comparisons(capture.trials),recovery:recovery(capture.recovery),guard:safety(capture.safety),
    cues:cuePlan(),clock:'UTC fixture timestamps',generatedThrough:Math.max(...pilot.map(p=>p.time.cutoff))}
}
export type Model=ReturnType<typeof assemble>

const safeCodes=new Set(['STALE_CAPTURE','INVALID_CAPTURE','INVALID_EVIDENCE','BAD_CAPTURE_SCHEMA',
  'WRONG_WORKSPACE_OR_REVISION','REVIEW_DRIFT','MISSING_OR_REUSED_SWEEP','STALE_OR_REUSED_SCAN','MISSING_FINAL_PAGE',
  'CONTRADICTORY_DAY8_TOTALS','CONTRADICTORY_DAY8_DETAILS','ERASED_LATE_HISTORY','PAGE_WITHOUT_MATCHING_RECEIPT'])

export async function collect(){
  await directory()
  // An interrupted collection leaves an explicit hold, never a valid old capture.
  const held={schema:2,state:'HELD',source:'UNAVAILABLE',reason:'COLLECTION_IN_PROGRESS'}
  await save('operator.html',html(held))
  await save('operator.json',json(held))
  await save('operator.sha256','HELD\n')
  await save('capture.json',json({schema:1,mode:'COLLECTING'}))
  await save('recording.json',json({status:'HELD',reason:'CAPTURE_REPLACED'}))
  const {reconcileCase}=await import('../../day-7-8/lab/project-scenarios.ts')
  const {comparisons,recovery,protection}=await import('../lab/project-experiments.ts')
  const pilots=await Promise.all(caseNames.map(async kind=>reconcileCase(kind,{capture:true,pendingLast:true})))
  const c={schema:1,mode:'SIMULATED',pilots,trials:comparisons(),recovery:await recovery(),
    safety:[await protection(false),await protection(true)]}
  assemble(c) // refuse to release a capture the consumer cannot independently reconcile
  await save('capture.json',json(c))
}

export function html(data:unknown){
  const encoded=JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
  const file=(name:string)=>readFileSync(join(base,'web',name),'utf8')
  return file('project.html').replace('/*STYLE*/',()=>file('styles.css')+'\n'+file('project.css'))
    .replace('/*REPORT*/',()=>encoded).replace('/*APP*/',()=>file('project.js'))
}

export async function publish(){
  await directory()
  const hold=(reason:string)=>({schema:2,state:'HELD' as const,source:'UNAVAILABLE',reason})
  let result:Model|ReturnType<typeof hold>=hold('REPORT_BUILD_INCOMPLETE')
  await save('operator.html',html(result))
  await save('operator.json',json(result))
  await save('operator.sha256','HELD\n')
  try{
    result=assemble(await source())
  }catch(e){
    const reason=e instanceof Error&&'code' in e&&e.code==='ENOENT'?'MISSING_CAPTURE':
      e instanceof Error&&safeCodes.has(e.message)?e.message:'INVALID_CAPTURE'
    result=hold(reason)
  }
  const document=html(result),body=json(result)
  const prior=join(handoff,'recording.json')
  try{
    const meta=await lstat(prior)
    if(meta.isFile()&&meta.size<=65536){
      const saved=JSON.parse(readFileSync(prior,'utf8'))
      if(saved.status==='CAPTURED'&&(result.state!=='AVAILABLE'||saved.operatorSha256!==sha(document)))
        await save('recording.json',json({status:'HELD',reason:'OPERATOR_EVIDENCE_CHANGED'}))
    }
  }catch(err){
    if(!(err instanceof Error&&'code' in err&&err.code==='ENOENT'))
      await save('recording.json',json({status:'HELD',reason:'UNREADABLE_RECORDING_MANIFEST'}))
  }
  await save('operator.json',body)
  await save('operator.html',document)
  await save('operator.sha256',sha(body)+'  operator.json\n'+sha(document)+'  operator.html\n')
  return result
}

export async function recordingInput(){
  const raw=await source()
  const model=assemble(raw)
  const document=html(model)
  demand(readFileSync(join(handoff,'operator.html'),'utf8')===document,'RECORDING_EVIDENCE_CHANGED')
  return {model,digest:sha(document)}
}
