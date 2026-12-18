// Local single-pilot preview ledger. No remote side effects, retry worker or send queue.
import {DatabaseSync} from 'node:sqlite'
import {PILOT,alias,validSignal,checkSource,stream,key,fingerprint,inPilot} from './model.ts'
import type {Signal,Current,ScopeKey} from './model.ts'

type Row = {fingerprint:string, state:string, reason:string}
export function openLedger(path=':memory:', pilot:ScopeKey=PILOT) {
  const p=Object.freeze({...pilot})
  if(![p.orgId,p.workspaceId,p.opportunityId].every(alias))throw Error('INVALID_PILOT')
  const db=new DatabaseSync(path)
  db.exec(`PRAGMA busy_timeout=3000;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS events(
      k TEXT PRIMARY KEY, stream TEXT NOT NULL, rev INTEGER NOT NULL, fingerprint TEXT NOT NULL,
      state TEXT NOT NULL, reason TEXT NOT NULL, UNIQUE(stream,rev));
    CREATE TABLE IF NOT EXISTS previews(
      k TEXT PRIMARY KEY, stream TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('PENDING','HELD')));
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON previews(stream) WHERE status='PENDING';
    CREATE TABLE IF NOT EXISTS conflicts(k TEXT PRIMARY KEY, stream TEXT NOT NULL, rev INTEGER NOT NULL);
  `)
  function transaction<T>(f:()=>T):T {
    db.exec('BEGIN IMMEDIATE')
    try {const val=f();db.exec('COMMIT');return val}
    catch(err){db.exec('ROLLBACK');throw err}
  }
  const hold=(s:string)=>db.prepare("UPDATE previews SET status='HELD' WHERE stream=? AND status='PENDING'").run(s)
  const event=(k:string)=>db.prepare('SELECT fingerprint,state,reason FROM events WHERE k=?').get(k) as Row|undefined
  const pending=(k:string)=>!!db.prepare("SELECT k FROM previews WHERE k=? AND status='PENDING'").get(k)
  const count=(s:string)=>Number(db.prepare("SELECT count(*) AS n FROM previews WHERE stream=? AND status='PENDING'").get(s)?.n)
  function ingest(e:Signal,current:Current|null) {
    if(!validSignal(e)||!inPilot(e,p))return {status:'BLOCKED',reason:'INVALID_SIGNAL',pending:count(stream(p))}
    const k=key(e),s=stream(e),fp=fingerprint(e)
    return transaction(()=>{
      const result=(status:string,reason:string)=>({status,reason,pending:count(s)})
      const prior=event(k)
      if(prior) {
        if(prior.fingerprint!==fp) {
          // A conflicting revision invalidates this revision only. Later independent wins remain separate.
          db.prepare('INSERT OR IGNORE INTO conflicts VALUES (?,?,?)').run(k,s,e.revision)
          if(pending(k))hold(s)
          return result('BLOCKED','CONFLICT')
        }
        if(pending(k)) {
          const reason=checkSource(e,current)
          if(reason){hold(s);return result('HELD',reason)}
        }
        return result('DUPLICATE',pending(k)?'ALREADY_PENDING':'NO_REACTIVATION')
      }
      const high=Number(db.prepare('SELECT max(rev) AS rev FROM events WHERE stream=?').get(s)?.rev??0)
      if(e.revision<high)return result('STALE','OLDER_REVISION')
      hold(s)
      let state='NOOP',reason='NO_RISING_EDGE'
      if(!e.won)reason=e.previousWon?'REOPENED':'STILL_OPEN'
      else if(!e.previousWon) {
        const why=(!e.accountId || e.previousAccountId!==e.accountId)?'ACCOUNT_CHANGED':checkSource(e,current)
        if(why){state='HELD';reason=why}
        else {state='PENDING';reason='WIN_MATCHED'}
      }
      db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?)').run(k,s,e.revision,fp,state,reason)
      if(state==='PENDING')db.prepare("INSERT INTO previews VALUES(?,?,'PENDING')").run(k,s)
      return result(state,reason)
    })
  }
  function recheck(e:Signal,current:Current|null) {
    if(!validSignal(e)||!inPilot(e,p))return 'INVALID_SIGNAL'
    return transaction(()=>{
      const k=key(e)
      if(!pending(k)||event(k)?.fingerprint!==fingerprint(e))return 'NO_CURRENT_INTENT'
      const reason=checkSource(e,current)
      if(reason)hold(stream(e))
      return reason
    })
  }
  return {ingest,recheck,counts:()=>({
    events:Number(db.prepare('SELECT count(*) n FROM events WHERE stream=?').get(stream(p))?.n),
    pending:count(stream(p)),
    held:Number(db.prepare("SELECT count(*) n FROM previews WHERE stream=? AND status='HELD'").get(stream(p))?.n),
    conflicts:Number(db.prepare('SELECT count(*) n FROM conflicts WHERE stream=?').get(stream(p))?.n)
  }),close:()=>db.close()}
}
export type Ledger=ReturnType<typeof openLedger>
