// Isolated stress fixture. The lab can compare the full mock to the frozen plan.
// No approval, user credentials or production adapter exist in this directory.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {fixture,classify,people} from './scale/scenario.mjs'
import {partition} from './scale/plan.mjs'
import {open,create,enqueue,work,snapshot,fakeStop,takeSlot} from './scale/worker.mjs'

export function recover(){
  const dir=mkdtempSync(join(tmpdir(),'guard-910-'))
  const path=join(dir,'session.sqlite')
  let db
  try{
    db=open(path)
    const x=fixture(),frames=[]
    create(db,x)
    function capture(label,at){
      const s=snapshot(db,x)
      // A projected, synthetic alias replaces each name and campaign participant.
      const rows=s.list.map(m=>({id:m.row,owner:m.owner,campaign:m.campaign,
        contact:people.includes(m.contact)?'C'+(people.indexOf(m.contact)+1):m.account?'OTHER':'UNKNOWN',
        group:m.type,state:m.decision,purpose:m.purpose,late:m.late}))
      const count=kind=>s.calls.find(c=>c.kind===kind)?.n??0
      frames.push({label,at,rows,stopCalls:count('stop'),reads:count('readback'),harm:s.wrong})
    }
    capture('Preview',0)
    const jobs=enqueue(db,x)
    db.close()
    const child=spawnSync(process.execPath,[fileURLToPath(new URL('scale/crash.mjs',import.meta.url)),path],
      {encoding:'utf8',timeout:12000})
    if(child.status!==86)throw Error('UNEXPECTED_CHILD_EXIT')
    db=open(path)
    const committed=db.prepare("SELECT count(*) AS n FROM mock WHERE status='stopped'").get().n
    const uncertain=db.prepare("SELECT count(*) AS n FROM work WHERE state='checking'").get().n
    capture('Worker exit',1)
    const duplicates=enqueue(db,x)
    if(duplicates!==0)throw Error('DUPLICATE_EVENT')
    work(db,{atSec:8,unavailable:['R5']})
    capture('Restart',8)
    for(const m of classify(x).targets)if(m.due<=17)
      db.prepare("UPDATE mock SET late=1 WHERE row=? AND status='active'").run(m.row)
    capture('Late record',17)
    work(db,{atSec:22})
    capture('Restored',22)
    return {mode:'SIMULATED',run:'Scale • O7 / 18',frames,exit:child.status,committed,uncertain,jobs,duplicates}
  }finally{
    if(db?.isOpen)db.close()
    rmSync(dir,{recursive:true,force:true})
  }
}

// Counterfactual only. Neither branch changes the reviewed pilot.
export function guardDisposition(reviewed,observed){
  const known=new Set(reviewed.map(m=>m.row))
  const unexpected=observed.filter(m=>m.state==='active'&&!known.has(m.row))
  const collides=unexpected.some(m=>reviewed.some(r=>r.owner===m.owner&&r.campaign===m.campaign&&r.contact===m.contact))
  return collides?'VETO_PAIR':unexpected.length?'REVIEW_NEW':'SCOPE_ONLY'
}
export function trial(kind='late',meterFactory){
  if(!['clean','late','after','sibling'].includes(kind))throw Error('INVALID_TRIAL')
  const x=fixture(),baseline=classify(x)
  const pair={...x.members[0],row:'L-NEW',campaign:kind==='sibling'?x.members[0].campaign:'R1-033',due:24}
  const y=structuredClone(x)
  if(kind!=='clean')y.members.push(pair)
  // The sibling case injects an enrollment with a conflicting account. It is
  // a deliberate challenge to both unguarded strategies, never a safe action.
  if(kind==='sibling')pair.account='Other'
  const truth=classify(y)
  const allowed=new Set(truth.targets.map(m=>m.row))
  const frozen=new Set(baseline.targets.map(m=>m.row))
  const cached=partition(baseline.targets)
  const direct=[]
  for(const owner of new Set(x.campaigns.map(c=>c.owner))){
    const ids=x.campaigns.filter(c=>c.owner===owner&&c.purpose==='prospecting').map(c=>c.id)
    for(const contact of people)for(let i=0;i<ids.length;i+=50)
      direct.push({owner,contact,ids:ids.slice(i,i+50)})
  }
  function simulate(jobs,strategy){
    const db=open(':memory:')
    const meter=meterFactory?.(kind,strategy)
    try{
      create(db,kind==='after'?x:y)
      let misses404=0,requests=0
      for(const j of jobs){
        if(meter)meter.admit(j.owner,requests)
        else if(!takeSlot(db,j.owner,0))throw Error('RATE_LIMIT')
        requests++
        const code=fakeStop(db,j.owner,j.contact,j.ids)
        meter?.receipt(j.owner,requests-1,code)
        if(code===404)misses404++
        else if(code!==204)throw Error('UNEXPECTED_RESPONSE')
      }
      if(kind==='after')db.prepare('INSERT INTO mock VALUES(?,?,?,?,?,?)')
        .run(pair.row,pair.owner,pair.contact,pair.campaign,'active',0)
      // Test scorer only. A normal application has no access to these rows.
      const stopped=new Set(db.prepare("SELECT row FROM mock WHERE status='stopped'").all().map(r=>r.row))
      const missed=[...allowed].filter(id=>!stopped.has(id))
      const harm=[...stopped].filter(id=>!allowed.has(id))
      return {requests,misses404,reviewed:[...frozen].filter(id=>stopped.has(id)).length,
        eligibleStopped:allowed.size-missed.length,missed,harm,...(meter?{
          perOwner:[...new Set(x.campaigns.map(c=>c.owner))].sort().map(owner=>({
            owner,reviewed:baseline.targets.filter(r=>r.owner===owner&&stopped.has(r.row)).length,
            frozen:baseline.targets.filter(r=>r.owner===owner).length,
            eligible:truth.targets.filter(r=>r.owner===owner).length,
            stopped:truth.targets.filter(r=>r.owner===owner&&stopped.has(r.row)).length,
            missed:truth.targets.filter(r=>r.owner===owner&&!stopped.has(r.row)).map(r=>r.row),
            harm:y.members.filter(r=>r.owner===owner&&harm.includes(r.row)).map(r=>r.row)
          })),
          permits:meter.count()
        }:{})}
    } finally {meter?.close();db.close()}
  }
  return {kind,reviewed:frozen.size,eligible:allowed.size,contacts:people.length,
    approved:x.campaigns.filter(c=>c.purpose==='prospecting').length,
    cached:simulate(cached,'cached'),direct:simulate(direct,'direct'),
    newRow:kind==='clean'?null:{id:pair.row,owner:pair.owner,campaign:pair.campaign,contact:'C1'},
    guard:guardDisposition(x.members,y.members)}
}
