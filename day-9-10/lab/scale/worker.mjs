import { DatabaseSync } from 'node:sqlite'
import { partition } from './plan.mjs'
import { classify } from './scenario.mjs'

export function open(path) {
  const db=new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
  CREATE TABLE IF NOT EXISTS events(k TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS work(k TEXT PRIMARY KEY, owner TEXT, person TEXT, ids TEXT, due INTEGER, state TEXT);
  CREATE TABLE IF NOT EXISTS mock(row TEXT PRIMARY KEY, owner TEXT, person TEXT, campaign TEXT, status TEXT, late INTEGER);
  CREATE TABLE IF NOT EXISTS log(n INTEGER PRIMARY KEY, detail TEXT);
  CREATE TABLE IF NOT EXISTS inventory(campaign TEXT PRIMARY KEY, owner TEXT);
  CREATE TABLE IF NOT EXISTS calls(n INTEGER PRIMARY KEY, owner TEXT, atSec INTEGER, kind TEXT);`)
  return db
}
function atomic(db,fn){
  db.exec('BEGIN IMMEDIATE')
  try {const v=fn(); db.exec('COMMIT'); return v}
  catch(e){db.exec('ROLLBACK');throw e}
}
export function log(db,s){db.prepare('INSERT INTO log(detail) VALUES(?)').run(s)}
export function create(db,x){
  atomic(db,()=>{
    for(const c of x.campaigns) db.prepare('INSERT INTO inventory VALUES(?,?)').run(c.id,c.owner)
    for(const m of x.members) db.prepare('INSERT INTO mock VALUES(?,?,?,?,?,?)').run(m.row,m.owner,m.contact,m.campaign,m.state,0)
  })
}
// The fixture models one opportunity revision. The team has pre-approved the
// specific acquisition campaigns. Real adapters must recheck CRM and policy.
export function enqueue(db,x){
  const d=x.deal
  if(d.workspace!=='lab'||!d.opportunity||!d.account||!Number.isSafeInteger(d.revision)) throw Error('Invalid event')
  if(d.won!==true) return 0
  return atomic(db,()=>{
    const eventKey=JSON.stringify([d.workspace,d.opportunity,d.revision])
    const inserted=db.prepare('INSERT OR IGNORE INTO events VALUES (?,?)').run(eventKey,JSON.stringify(d))
    if(!inserted.changes) {
      if(db.prepare('SELECT data FROM events WHERE k=?').get(eventKey).data!==JSON.stringify(d)) throw Error('Conflicting event')
      return 0
    }
    const plan=partition(classify(x).targets)
    for(const a of plan) {
      const key=JSON.stringify([eventKey,a.owner,a.contact,a.ids])
      db.prepare("INSERT INTO work VALUES(?,?,?,?,?,'pending')").run(key,a.owner,a.contact,JSON.stringify(a.ids),a.due)
    }
    log(db,'Deal revision recorded with '+plan.length+' owner-specific stop requests.')
    return plan.length
  })
}

// Local stand-in for the provider. Validate all IDs before any mutation.
// A separate transaction for effects leaves a real crash gap before the receipt.
export function fakeStop(db,owner,person,ids){
  if(ids.length<1||ids.length>50||new Set(ids).size!==ids.length) return 422
  if(ids.some(id=>db.prepare('SELECT owner FROM inventory WHERE campaign=?').get(id)?.owner!==owner)) return 404
  const matches=ids.flatMap(id=>db.prepare('SELECT * FROM mock WHERE campaign=? AND person=? AND owner=?').all(id,person,owner))
  if(matches.length===0) return 404
  atomic(db,()=>{
    for(const row of matches) if(row.status==='active') db.prepare("UPDATE mock SET status='stopped' WHERE row=?").run(row.row)
  })
  return 204
}

export function takeSlot(db,owner,atSec,kind='stop') {
  // Fixed 60-second windows anchored on the first counted request, per owner.
  // This local ledger excludes any activity by other clients.
  const calls=db.prepare('SELECT atSec FROM calls WHERE owner=? ORDER BY n').all(owner)
  let start=-Infinity, count=0, day=-Infinity, total=0
  for(const {atSec:t} of calls) {
    if(t>=start+60){start=t;count=0}
    if(t>=day+86400){day=t;total=0}
    count++;total++
  }
  if(atSec>=start+60) count=0
  if(atSec>=day+86400) total=0
  if(count>=30||total>=1000) return false
  db.prepare('INSERT INTO calls(owner,atSec,kind) VALUES(?,?,?)').run(owner,atSec,kind)
  return true
}
function set(db,row,state) { db.prepare('UPDATE work SET state=? WHERE k=?').run(state,row.k) }
function status(db,job,ids) {
  // A deterministic fake of the readback for the targeted rows only.
  return ids.every(id=>db.prepare('SELECT status FROM mock WHERE campaign=? AND person=? AND owner=?').get(id,job.person,job.owner)?.status==='stopped')
}

export function work(db,{unavailable=[],crash=false,atSec=0,blind=[],stale=false}={}){
  const jobs=db.prepare("SELECT * FROM work WHERE state!='verified' ORDER BY due,owner,k").all()
  for(const job of jobs){
    const ids=JSON.parse(job.ids)
    if(job.state==='checking'||job.state==='needs-review') continue
    if(unavailable.includes(job.owner)) {set(db,job,'access'); continue}
    if(stale) {set(db,job,'stale'); continue}
    {
      if(!takeSlot(db,job.owner,atSec)) {set(db,job,'quota'); continue}
      set(db,job,'checking')
      const result=fakeStop(db,job.owner,job.person,ids)
      if(result!==204){set(db,job,'needs-review'); continue}
      if(crash) process.exit(86)
    }
  }
  // Use the scarce campaign budget on due stops ahead of routine verification.
  for(const job of db.prepare("SELECT * FROM work WHERE state='checking' ORDER BY due,owner,k").all()){
    if(unavailable.includes(job.owner)||stale) continue
    const ids=JSON.parse(job.ids)
    // Recheck uncertain writes before allowing any retry. In the lab each
    // membership lookup counts as one owner-scoped leads request.
    if(blind.includes(job.owner)) continue
    if(!ids.every(()=>takeSlot(db,job.owner,atSec,'readback'))) continue
    if(status(db,job,ids)) set(db,job,'verified')
    else set(db,job,'needs-review')
  }
}
export function snapshot(db,x,label,story) {
  const tasks=db.prepare('SELECT * FROM work').all()
  const actual=new Map(db.prepare('SELECT * FROM mock').all().map(r=>[r.row,r]))
  const select=classify(x)
  const list=x.members.map(m=>{
    const type=select.targets.includes(m)?'target':select.review.includes(m)?'review':'preserved'
    const task=tasks.find(t=>t.owner===m.owner&&t.person===m.contact&&JSON.parse(t.ids).includes(m.campaign))
    const reason=x.campaigns.find(c=>c.id===m.campaign).purpose
    const purpose=m.account===null?'Ambiguous identity':m.account!==x.deal.account?'Other account':reason
    return {...m,type,purpose,decision:type==='target'?(task?.state??'preview'):type,late:Boolean(actual.get(m.row).late)}
  })
  const targets=list.filter(m=>m.type==='target')
  const verified=targets.filter(m=>m.decision==='verified').length
  return {label,story,list,verified,unresolved:targets.length-verified,late:list.filter(m=>m.late).length,
    preserved:list.filter(m=>m.type==='preserved').length,review:select.review.length,
    wrong:list.filter(m=>m.type!=='target'&&actual.get(m.row).status!=='active').length,
    calls:db.prepare('SELECT kind,COUNT(*) AS n FROM calls GROUP BY kind').all()}
}
