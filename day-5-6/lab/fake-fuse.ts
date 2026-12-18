// Isolated provider database with its own commit boundary.
// Every request is counted. The fake does NOT deduplicate by client job ID.
import {connect,atomic} from '../src/sql.ts'
import type {BaselineRow,Job} from '../src/operations.ts'
type Member=BaselineRow & {state:'active'|'completed'|'stopped'}
type Seed={owners:{id:string}[],campaigns:{id:string,owner:string}[],members:Member[]}

export type Fault='401'|'403'|'422'|'429'|'500'|'AFTER_EFFECT'|'REMOVED'|'NO_MATCH'|'PENDING'|'APPROVAL_PENDING'
export type Reply={status:number,code?:string,retryMs?:number}
function belongs(job:Job,m:Member){
  return m.owner===job.owner&&m.contactId===job.contact&&job.pairs.some(p=>p.campaign===m.campaignId)
}
const same=(a:string[],b:string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort())
export function fakeFuse(path:string){
  const db=connect(path)
  db.exec(`
    CREATE TABLE IF NOT EXISTS actors(owner TEXT PRIMARY KEY,actor TEXT,available INTEGER,readable INTEGER);
    CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY,owner TEXT);
    CREATE TABLE IF NOT EXISTS members(
      id TEXT PRIMARY KEY,owner TEXT,campaignId TEXT,contactId TEXT,state TEXT,pending INTEGER,late INTEGER);
    CREATE TABLE IF NOT EXISTS calls(seq INTEGER PRIMARY KEY,job TEXT,owner TEXT,status INTEGER,effects INTEGER);
  `)
  atomic(db,()=>{
    if(!db.prepare('PRAGMA table_info(members)').all().some(c=>c.name==='approval'))
      db.exec('ALTER TABLE members ADD COLUMN approval INTEGER NOT NULL DEFAULT 0')
  })
  type Observed=Member & {pending:number,late:number,approval:number}
  function add(m:Member){
    db.prepare('INSERT INTO members(id,owner,campaignId,contactId,state,pending,late,approval) VALUES(?,?,?,?,?,?,0,?)').run(m.id,m.owner,m.campaignId,m.contactId,m.state,m.state==='active'&&m.id!=='M3'?1:0,m.state==='active'&&m.id==='M3'?1:0)
  }
  function seed(s:Seed){
    atomic(db,()=>{
      for(const o of s.owners)db.prepare('INSERT INTO actors VALUES(?,?,1,1)').run(o.id,o.id)
      for(const c of s.campaigns)db.prepare('INSERT INTO campaigns VALUES(?,?)').run(c.id,c.owner)
      for(const m of s.members)add(m)
    })
  }
  const rows=()=>db.prepare('SELECT * FROM members ORDER BY id').all() as unknown as Observed[]
  function gate(j:Job){
    const actor=db.prepare('SELECT * FROM actors WHERE owner=?').get(j.owner)
    if(!actor?.available||actor.actor!==j.owner)return 'OWNER_UNAVAILABLE'
    if(!actor.readable)return 'INCOMPLETE_READ'
    for(const p of j.pairs){
      if(db.prepare('SELECT owner FROM campaigns WHERE id=?').get(p.campaign)?.owner!==j.owner)return 'CAMPAIGN_DRIFT'
      const active=rows().filter(r=>belongs(j,r)&&r.campaignId===p.campaign&&r.state==='active')
      if(!same(active.map(m=>m.id),p.members))return 'PAIR_DRIFT'
    }
    return null
  }
  function stop(j:Job,fault?:Fault):Reply {
    return atomic(db,()=>{
      const reply=(status:number,code?:string,effects=0):Reply=>{
        db.prepare('INSERT INTO calls(job,owner,status,effects) VALUES(?,?,?,?)').run(j.id,j.owner,status,effects)
        return {status,code,...(status===429?{retryMs:6000}:{})}
      }
      const actor=db.prepare('SELECT * FROM actors WHERE owner=?').get(j.owner)
      if(!actor?.available||actor.actor!==j.owner)return reply(403,'UNAUTHORIZED')
      const ids=j.pairs.map(p=>p.campaign)
      if(!ids.length||ids.length>50||new Set(ids).size!==ids.length)return reply(422,'VALIDATION_FAILED')
      if(fault==='REMOVED'||ids.some(id=>db.prepare('SELECT owner FROM campaigns WHERE id=?').get(id)?.owner!==j.owner))
        return reply(404,'CAMPAIGN_NOT_FOUND')
      if(fault&&['401','403','422','429','500'].includes(fault))return reply(Number(fault),'INJECTED')
      const hits=rows().filter(r=>belongs(j,r))
      if(fault==='NO_MATCH'||!hits.length)return reply(404,'CONTACT_NOT_IN_CAMPAIGN')
      let n=0
      for(const m of hits)if(m.state==='active'){
        db.prepare("UPDATE members SET state='stopped',pending=?,approval=? WHERE id=?").run(fault==='PENDING'?1:0,fault==='APPROVAL_PENDING'?1:0,m.id)
        n++
      }
      return reply(204,undefined,n)
    })
  }
  function inspect(j:Job){
    const actor=db.prepare('SELECT * FROM actors WHERE owner=?').get(j.owner)
    if(!actor?.available||!actor.readable||actor.actor!==j.owner)return 'UNREADABLE'
    if(j.pairs.some(p=>db.prepare('SELECT owner FROM campaigns WHERE id=?').get(p.campaign)?.owner!==j.owner))return 'SCOPE_CHANGED'
    const observed=rows()
    for(const p of j.pairs){
      const hit=observed.filter(m=>belongs(j,m)&&m.campaignId===p.campaign)
      if(hit.some(m=>m.state==='active'&&!p.members.includes(m.id)))return 'SCOPE_CHANGED'
      for(const id of p.members) {
        const m=hit.find(m=>m.id===id)
        if(!m)return 'MISSING_ROW'
        if(m.state!=='stopped')return 'ACTIVE_OR_UNKNOWN'
        if(m.pending||m.approval)return 'PENDING_STEP'
      }
    }
    return 'OBSERVED_STOPPED'
  }
  function readOwner(owner:string,at:number){
    const actor=db.prepare('SELECT * FROM actors WHERE owner=?').get(owner)
    if(!actor?.available||actor.actor!==owner)return {status:403}
    if(!actor.readable)return {status:503}
    return {status:200,owner,actor:owner,at,inventoryComplete:true,membershipComplete:true,queueComplete:true,
      queueAt:at,campaigns:db.prepare('SELECT id FROM campaigns WHERE owner=? ORDER BY id').all(owner).map(c=>String(c.id)),
      members:db.prepare('SELECT * FROM members WHERE owner=? ORDER BY id').all(owner).map(v=>{
        const m=v as unknown as Observed
        return {id:m.id,owner:m.owner,campaignId:m.campaignId,contactId:m.contactId,state:m.state,
          scheduled:!!m.pending,approvalRequired:!!m.approval,late:!!m.late}
      })}
  }
  return {seed,gate,stop,inspect,readOwner,rows,add,
    calls:()=>db.prepare('SELECT * FROM calls ORDER BY seq').all(),
    setActor:(owner:string,actor:string)=>db.prepare('UPDATE actors SET actor=? WHERE owner=?').run(actor,owner),
    access:(owner:string,available:boolean,readable=true)=>db.prepare('UPDATE actors SET available=?, readable=? WHERE owner=?').run(+available,+readable,owner),
    transfer:(campaign:string,owner:string)=>db.prepare('UPDATE campaigns SET owner=? WHERE id=?').run(owner,campaign),
    remove:(id:string)=>db.prepare('DELETE FROM members WHERE id=?').run(id),
    late:(id:string)=>db.prepare('UPDATE members SET late=1 WHERE id=?').run(id),
    close:()=>db.close()}
}
export type LocalProvider=ReturnType<typeof fakeFuse>
