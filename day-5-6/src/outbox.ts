import type {Job,Plan} from './operations.ts'
import {atomic,connect} from './sql.ts'
import {demand,validJob,validatePlan} from './operations.ts'
export type Phase='READY'|'CLAIMED'|'CHECK'|'RETRY'|'HELD'|'VERIFIED'
export type Ticket={job:Job,epoch:number,mode:'DISPATCH'|'READ',attempts:number}
export type State={id:string,owner:string,phase:Phase,reason:string,attempts:number,until_ms:number,due:number,epoch:number}
export type MemberEvidence={member:string,state:string,reason:string,late:boolean}
export type Observation={at:number,reason:string,complete:boolean,members:MemberEvidence[],
  protectedObserved:string[],missingControls:string[],unplanned:string[],unplannedStopped:string[],unintended:string[],late:string[]}
type Moment=number|(()=>number)
const time=(value:Moment)=>typeof value==='function'?value():value
type ResponseNote={code:string,correlation:string|null}
export const LEASE=5_000
export const MAX_ATTEMPTS=2

export function outbox(path:string){
  const db=connect(path)
  try {
    atomic(db,()=>{
      db.exec(`
        CREATE TABLE IF NOT EXISTS intents(
          run TEXT PRIMARY KEY,binding TEXT NOT NULL,conflict INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS jobs(
          id TEXT PRIMARY KEY, run TEXT REFERENCES intents(run), owner TEXT NOT NULL,
          body TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('READY','CLAIMED','CHECK','RETRY','HELD','VERIFIED')),
          reason TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0,
          until_ms INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS audit(
          seq INTEGER PRIMARY KEY, id TEXT NOT NULL,at INTEGER NOT NULL,action TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS pauses(owner TEXT PRIMARY KEY, until_ms INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts(
          id TEXT REFERENCES jobs(id), number INTEGER, epoch INTEGER NOT NULL,
          marked_at INTEGER NOT NULL, replied_at INTEGER, response TEXT, correlation TEXT,
          PRIMARY KEY(id,number));
        CREATE TABLE IF NOT EXISTS observations(
          seq INTEGER PRIMARY KEY, id TEXT REFERENCES jobs(id), at INTEGER NOT NULL, body TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS job_scan ON jobs(run,phase,due,until_ms);
        CREATE INDEX IF NOT EXISTS observation_scan ON observations(id,seq);
      `)
      // Reference databases remain readable. Add columns without rewriting old rows.
      for(const [table,columns] of [
        ['intents',[['plan_json','TEXT'],['workspace','TEXT'],['org','TEXT'],
          ['expires','INTEGER'],['decision_state',"TEXT NOT NULL DEFAULT 'ACTIVE'"]]],
        ['audit',[['previous','TEXT'],['next','TEXT']]]
      ] as const){
        const names=new Set(db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name))
        for(const [name,type] of columns)if(!names.has(name))db.exec('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type)
      }
    })
  }catch(e){db.close();throw e}

  const namespace=(owner:string,workspace:unknown,org:unknown)=>
    typeof workspace==='string'&&typeof org==='string'?JSON.stringify([workspace,org,owner]):owner
  const intent=(run:string)=>db.prepare(
    'SELECT binding,plan_json,workspace,org,expires,decision_state,conflict FROM intents WHERE run=?').get(run)
  const note=(id:string,at:number,action:string,previous:string|null=null,next:string|null=null)=>
    db.prepare('INSERT INTO audit(id,at,action,previous,next) VALUES(?,?,?,?,?)').run(id,at,action,previous,next)

  function plan(run:string):Plan|null {
    const row=intent(run)
    if(typeof row?.plan_json!=='string')return null
    const value=JSON.parse(row.plan_json) as Plan
    validatePlan(value)
    demand(value.run===run&&value.binding===row.binding&&value.review.expires===row.expires&&
      value.approval?.workspace===row.workspace&&value.approval?.org===row.org,'TAMPERED_INTENT')
    return value
  }

  function fence(run:string,now:number,reason:string,owner?:string) {
    const where="run=? AND phase IN ('READY','CLAIMED','RETRY')"+(owner?' AND owner=?':'')
    const args=owner?[run,owner]:[run]
    const rows=db.prepare('SELECT id,phase FROM jobs WHERE '+where).all(...args)
    db.prepare("UPDATE jobs SET phase='HELD',reason=?,epoch=epoch+1,until_ms=0 WHERE "+where).run(reason,...args)
    for(const r of rows)note(String(r.id),now,reason,String(r.phase),'HELD')
  }

  function enqueue(p:Plan,when:Moment,failAfterFirst=false){
    return atomic(db,()=>{
      const now=time(when)
      if(p.approval)validatePlan(p)
      const old=intent(p.run)
      if(old){
        if(old.decision_state==='REVOKED')return 'REVOKED'
        if(old.binding===p.binding&&!old.conflict)return 'DUPLICATE'
        db.prepare("UPDATE intents SET conflict=1,decision_state='CONFLICT' WHERE run=?").run(p.run)
        fence(p.run,now,'PLAN_CONFLICT')
        note(p.run,now,'PLAN_CONFLICT');return 'CONFLICT'
      }
      demand(p.jobs.length>0,'EMPTY_PLAN')
      if(p.approval)demand(p.review.expires>now,'EXPIRED_REVIEW')
      db.prepare('INSERT INTO intents(run,binding,plan_json,workspace,org,expires) VALUES(?,?,?,?,?,?)').run(
        p.run,p.binding,p.approval?JSON.stringify(p):null,
        p.approval?.workspace??null,p.approval?.org??null,p.approval?p.review.expires:null)
      note(p.run,now,'ACCEPTED')
      for(const j of p.jobs){
        demand(j.run===p.run,'WRONG_STREAM')
        db.prepare("INSERT INTO jobs(id,run,owner,body,phase,reason) VALUES(?,?,?,?,'READY','APPROVED')")
          .run(j.id,j.run,j.owner,JSON.stringify(j))
        note(j.id,now,'READY',null,'READY')
        if(failAfterFirst)throw Error('INJECTED_ROLLBACK')
      }
      return 'QUEUED'
    })
  }

  function claim(run:string,when:Moment,jobId?:string):Ticket|null {
    return atomic(db,()=>{
      const now=time(when)
      const runState=intent(run)
      if(typeof runState?.expires==='number'&&runState.expires<=now)fence(run,now,'EXPIRED_REVIEW')
      const row=db.prepare(`SELECT j.* FROM jobs j JOIN intents i ON i.run=j.run
        WHERE j.run=? AND (? IS NULL OR j.id=?) AND j.phase IN ('READY','CLAIMED','RETRY','CHECK') AND j.until_ms<=? AND j.due<=?
        AND (j.phase='CHECK' OR i.conflict=0)
        AND NOT EXISTS (SELECT 1 FROM pauses p
          WHERE p.owner=CASE WHEN i.workspace IS NULL THEN j.owner ELSE json_array(i.workspace,i.org,j.owner) END
          AND p.until_ms>?)
        ORDER BY (j.phase='CHECK') DESC,j.rowid LIMIT 1`).get(run,jobId??null,jobId??null,now,now,now)
      if(!row)return null
      const job=JSON.parse(String(row.body)) as Job
      demand(job.id===row.id&&job.run===run&&job.owner===row.owner,'TAMPERED_OUTBOX')
      if(runState?.plan_json)demand(validJob(job,String(runState.binding))&&
        plan(run)?.jobs.some(j=>JSON.stringify(j)===JSON.stringify(job)),'TAMPERED_OUTBOX')
      const mode=row.phase==='CHECK'?'READ' as const:'DISPATCH' as const
      const phase=mode==='READ'?'CHECK':'CLAIMED'
      db.prepare("UPDATE jobs SET epoch=epoch+1,until_ms=?,phase=? WHERE id=?").run(now+LEASE,phase,job.id)
      note(job.id,now,mode==='READ'?'CLAIM_READ':'CLAIM_DISPATCH',String(row.phase),phase)
      return {job,mode,epoch:Number(row.epoch)+1,attempts:Number(row.attempts)}
    })
  }

  function change(t:Ticket,when:Moment,from:Phase,to:Phase,reason:string,due=0,begin=false,evidence?:Observation,response?:ResponseNote,checkedAt?:number):boolean{
    return atomic(db,()=>{
      const now=time(when)
      const runState=intent(t.job.run)
      if(!runState)return false
      const pause=namespace(t.job.owner,runState.workspace,runState.org)
      if(begin){
        if(checkedAt!==undefined&&(checkedAt>now||now-checkedAt>LEASE))return false
        if(runState.conflict||runState.decision_state!=='ACTIVE')return false
        if(typeof runState.expires==='number'&&runState.expires<=now){
          fence(t.job.run,now,'EXPIRED_REVIEW');return false
        }
        if(db.prepare('SELECT 1 FROM pauses WHERE owner=? AND until_ms>?').get(pause,now))return false
        if(runState.plan_json)demand(validJob(t.job,String(runState.binding)),'TAMPERED_OUTBOX')
      }
      const authRequired=reason==='AUTH_REQUIRED', throttled=reason==='RATE_LIMITED'
      if(to==='RETRY'&&(runState.conflict||typeof runState.expires==='number'&&due>=runState.expires)){
        to='HELD';reason=runState.conflict?'AUTHORIZATION_REVOKED':'EXPIRED_REVIEW'
      }
      const n=db.prepare(`UPDATE jobs SET phase=?,reason=?,due=?,until_ms=?,attempts=attempts+?
        WHERE id=? AND epoch=? AND phase=? AND until_ms>? AND body=?`).run(
          to,reason,due,begin?now+LEASE:0,begin?1:0,t.job.id,t.epoch,from,now,JSON.stringify(t.job))
      if(n.changes!==1)return false
      if(begin)db.prepare('INSERT INTO attempts(id,number,epoch,marked_at) VALUES(?,?,?,?)')
        .run(t.job.id,t.attempts+1,t.epoch,now)
      if(response){
        const reply=db.prepare(`UPDATE attempts SET replied_at=?,response=?,correlation=?
          WHERE id=? AND number=? AND epoch=? AND response IS NULL`).run(
          now,response.code,response.correlation,t.job.id,t.attempts+1,t.epoch)
        demand(reply.changes===1,'RESPONSE_ALREADY_RECORDED')
      }
      if(evidence)db.prepare('INSERT INTO observations(id,at,body) VALUES(?,?,?)')
        .run(t.job.id,evidence.at,JSON.stringify(evidence))
      if(authRequired)fence(t.job.run,now,'AUTH_REQUIRED',t.job.owner)
      if(throttled)db.prepare(`INSERT INTO pauses VALUES(?,?)
        ON CONFLICT(owner) DO UPDATE SET until_ms=max(until_ms,excluded.until_ms)`).run(pause,due)
      note(t.job.id,now,reason,from,to)
      return true
    })
  }

  function begin(t:Ticket,when:Moment,checkedAt?:number){
    if(t.mode!=='DISPATCH'||t.attempts>=MAX_ATTEMPTS)return false
    return change(t,when,'CLAIMED','CHECK','DISPATCH_INTENT',0,true,undefined,undefined,checkedAt)
  }
  function hold(t:Ticket,now:Moment,reason:string,evidence?:Observation){
    return change(t,now,'CLAIMED','HELD',reason,0,false,evidence)
  }
  function finish(t:Ticket,now:Moment,state:'VERIFIED'|'HELD'|'CHECK'|'RETRY',reason:string,due=0,evidence?:Observation,response?:ResponseNote){
    if(state==='RETRY')demand(t.mode==='DISPATCH'&&reason==='RATE_LIMITED'&&due>0,'UNSAFE_RETRY')
    if(state==='CHECK')demand(due>0,'CHECK_MUST_WAIT')
    return change(t,now,'CHECK',state,reason,due,false,evidence,response)
  }
  function invalidate(run:string,when:Moment,reason='REVOKED'){
    atomic(db,()=>{
      const now=time(when)
      const changed=db.prepare("UPDATE intents SET conflict=1,decision_state='REVOKED' WHERE run=? AND decision_state!='REVOKED'").run(run)
      if(changed.changes!==1)return
      fence(run,now,reason)
      note(run,now,reason)
    })
  }

  function requestRecovery(job:Job,when:Moment,mode:'RESTORE_ACCESS'|'RECHECK'){
    return atomic(db,()=>{
      const now=time(when)
      demand(mode==='RESTORE_ACCESS'||mode==='RECHECK','INVALID_RECOVERY_MODE')
      const read=mode==='RECHECK'
      const i=intent(job.run)
      if(!read&&(!i||i.conflict||typeof i.expires==='number'&&i.expires<=now))return false
      const where=read?
        "reason IN ('UNREADABLE','MISSING_ROW','ACTIVE_OR_UNKNOWN','PENDING_STEP','SCOPE_CHANGED','PARTIAL_READ','STALE_READ','IDENTITY_MISMATCH','MALFORMED_READ') AND attempts>0":
        "reason='OWNER_UNAVAILABLE' AND attempts=0"
      const n=db.prepare("UPDATE jobs SET phase=?,reason=?,epoch=epoch+1,due=0,until_ms=0 WHERE id=? AND body=? AND phase='HELD' AND "+where)
        .run(read?'CHECK':'READY',mode,job.id,JSON.stringify(job))
      if(n.changes!==1)return false
      note(job.id,now,mode,'HELD',read?'CHECK':'READY')
      return true
    })
  }

  // Called only after a separately authorized, metered identity check.
  function restoreUnsent(run:string,owner:string,when:Moment) {
    return atomic(db,()=>{
      const at=time(when), i=intent(run)
      const rows=db.prepare(`SELECT id,phase FROM jobs WHERE run=? AND owner=?
        AND (phase='CHECK' AND reason='AUTH_REQUIRED' OR
          (phase IN ('READY','HELD') AND attempts=0 AND reason IN ('AUTH_REQUIRED','OWNER_UNAVAILABLE') AND ?=1))`)
        .all(run,owner,i&&!i.conflict&&typeof i.expires==='number'&&i.expires>at?1:0)
      for(const row of rows){
        const phase=row.phase==='CHECK'?'CHECK':'READY'
        db.prepare("UPDATE jobs SET phase=?,reason='AUTH_RESTORED',due=0,until_ms=0,epoch=epoch+1 WHERE id=?")
          .run(phase,row.id)
        note(String(row.id),at,'AUTH_RESTORED',String(row.phase),phase)
      }
      return rows.length
    })
  }

  function receipt(t:Ticket,when:Moment,response:string,correlation:string|null){
    return atomic(db,()=>{
      const now=time(when)
      return Number(db.prepare(`UPDATE attempts SET replied_at=?,response=?,correlation=?
        WHERE id=? AND number=? AND epoch=? AND response IS NULL AND EXISTS(
        SELECT 1 FROM jobs WHERE id=? AND phase='CHECK' AND epoch=? AND until_ms>? AND body=?)`)
        .run(now,response,correlation,t.job.id,t.attempts+1,t.epoch,t.job.id,t.epoch,now,JSON.stringify(t.job)).changes)===1
    })
  }

  function dispatchAllowed(t:Ticket,now:number){
    return !!db.prepare(`SELECT 1 FROM jobs j JOIN intents i ON i.run=j.run
      WHERE j.id=? AND j.phase='CHECK' AND j.epoch=? AND j.until_ms>? AND j.body=?
      AND i.conflict=0 AND i.decision_state='ACTIVE' AND (i.expires IS NULL OR i.expires>?)
      AND NOT EXISTS(SELECT 1 FROM pauses p
        WHERE p.owner=CASE WHEN i.workspace IS NULL THEN j.owner ELSE json_array(i.workspace,i.org,j.owner) END
        AND p.until_ms>?)`).get(t.job.id,t.epoch,now,JSON.stringify(t.job),now,now)
  }

  function owns(t:Ticket,now:number) {
    const phase=t.mode==='READ'?'CHECK':'CLAIMED'
    return !!db.prepare(`SELECT 1 FROM jobs j JOIN intents i ON i.run=j.run
      WHERE j.id=? AND j.phase=? AND j.epoch=? AND j.until_ms>? AND j.body=?
      AND (?='CHECK' OR (i.conflict=0 AND i.decision_state='ACTIVE' AND (i.expires IS NULL OR i.expires>?)))`)
      .get(t.job.id,phase,t.epoch,now,JSON.stringify(t.job),phase,now)
  }
  function park(t:Ticket,when:Moment,due:number,reason:string){
    if(t.mode==='READ')return change(t,when,'CHECK','CHECK',reason,due)
    return change(t,when,'CLAIMED',t.attempts?'RETRY':'READY',reason,due)
  }

  const attempts=(run:string)=>db.prepare(`SELECT a.* FROM attempts a JOIN jobs j ON j.id=a.id
    WHERE j.run=? ORDER BY j.rowid,a.number`).all(run)
  const observations=(run:string)=>db.prepare(`SELECT o.id,o.body FROM observations o JOIN jobs j ON j.id=o.id
    WHERE j.run=? ORDER BY o.seq`).all(run).map(o=>({id:String(o.id),...JSON.parse(String(o.body)) as Observation}))

  return {enqueue,claim,begin,hold,finish,invalidate,requestRecovery,plan,receipt,dispatchAllowed,owns,park,restoreUnsent,attempts,observations,
    decision:(run:string)=>intent(run)?.decision_state??null,
    states:(run:string)=>db.prepare('SELECT id,owner,phase,reason,attempts,until_ms,due,epoch FROM jobs WHERE run=? ORDER BY rowid').all(run) as unknown as State[],
    history:()=>db.prepare('SELECT seq,id,at,action,previous,next FROM audit ORDER BY seq').all(),
    intents:()=>Number(db.prepare('SELECT count(*) AS n FROM intents').get()?.n),
    close:()=>db.close()}
}
export type Queue=ReturnType<typeof outbox>
