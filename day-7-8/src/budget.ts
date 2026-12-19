import {DatabaseSync} from 'node:sqlite'

// The reference can run as a separate package. This store never shares the outbox transaction.
function atomic<T>(db:DatabaseSync,work:()=>T):T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result=work()
    db.exec('COMMIT')
    return result
  } catch(e) {
    if(db.isTransaction)db.exec('ROLLBACK')
    throw e
  }
}

export const limits = {campaign:[30,1000], contacts:[120,10000], identity:[120,10000]} as const
const periods=[60_000,86_400_000]
export type Surface=keyof typeof limits
export type Request={owner:string,surface:Surface,attempt:string,background?:boolean,scope?:{workspace:string,run:string,operation:string,task?:readonly (string|number)[]}}
export type Headers={limit?:unknown,remaining?:unknown,reset?:unknown,retryAfter?:unknown}
type Window={used:number,end:number,cap:number|null,capEnd:number}
type StartWindow={used:number,end:number}
type Pool={seen:number,windows:Window[],pause:number,headerVersion?:number,starts?:StartWindow[]}
const empty=():Window=>({used:0,end:0,cap:null,capEnd:0})
const integer=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0
const seconds=(s:unknown)=>typeof s==='string'&&/^\d+$/.test(s)&&integer(Number(s))?Number(s):null
function validTime(n:number){if(!integer(n)||n>8.64e15-86_400_000)throw Error('BAD_CLOCK')}
type Clock=number|(()=>number)
function key(r:Request){
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(r.owner)||typeof r.owner!=='string'||!Object.hasOwn(limits,r.surface)
    ||typeof r.attempt!=='string'||!r.attempt||r.attempt.length>200)throw Error('BAD_REQUEST')
  return JSON.stringify([r.owner,r.surface])
}
function refresh(pool:Pool,now:number){
  if(now<pool.seen)throw Error('CLOCK_ROLLBACK')
  pool.seen=now
  for(const w of pool.windows){
    if(now>=w.end){w.used=0;w.end=0}
    if(now>=w.capEnd){w.cap=null;w.capEnd=0}
  }
}
// Local reservation ledger. A refusal, lost reply or abandoned permit can waste a slot.
// No refund on an uncertain request. One file for all workers on the same machine.
export function budget(filename=':memory:'){
  const db=new DatabaseSync(filename)
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
    atomic(db,()=>{
    db.exec(`
      CREATE TABLE IF NOT EXISTS pools (id TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS permits (id TEXT PRIMARY KEY, pool TEXT NOT NULL, replied INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS blocks (n INTEGER PRIMARY KEY, pool TEXT, attempt TEXT, at INTEGER, reason TEXT, until_ms INTEGER);
      CREATE TABLE IF NOT EXISTS access_blocks(id TEXT PRIMARY KEY);
      CREATE INDEX IF NOT EXISTS permit_pool ON permits(pool);
    `)
    const names=new Set(db.prepare('PRAGMA table_info(permits)').all().map(x=>x.name))
    for(const [col,type] of [['at','INTEGER'],['scope','TEXT'],['started','INTEGER'],['reply_at','INTEGER'],
      ['status','INTEGER'],['reply','TEXT'],['header_version','INTEGER']] as const)if(!names.has(col))db.exec('ALTER TABLE permits ADD COLUMN '+col+' '+type)
    })
  }catch(e){db.close();throw e}
  const load=db.prepare('SELECT value FROM pools WHERE id=?')
  const store=db.prepare('INSERT OR REPLACE INTO pools VALUES(?,?)')
  const issued=db.prepare('SELECT pool,replied FROM permits WHERE id=?')
  const recentStarts=db.prepare('SELECT count(*) AS used, min(started) AS first FROM permits WHERE pool=? AND started>?')
  function lock<T>(r:Request,when:Clock,fn:(p:Pool,id:string,now:number)=>T):T{
    const id=key(r)
    return atomic(db,()=>{
      const now=typeof when==='function'?when():when
      validTime(now)
      const row=load.get(id)
      const p:Pool=row?JSON.parse(String(row.value)):{seen:0,windows:[empty(),empty()],pause:0}
      refresh(p,now)
      const result=fn(p,id,now)
      store.run(id,JSON.stringify(p))
      return result
    })
  }
  function reserve(r:Request,when:Clock,allowed?:(now:number)=>boolean){
    return lock(r,when,(p,id,now)=>{
      const block=(reason:string,until:number|null)=>{
        if(r.scope)db.prepare('INSERT INTO blocks(pool,attempt,at,reason,until_ms) VALUES(?,?,?,?,?)')
          .run(id,r.attempt,now,reason,until)
        return {ok:false,reason,until}
      }
      if(allowed&&!allowed(now))return block('NO_AUTHORITY',null)
      if(issued.get(r.attempt))return {ok:false,reason:'ALREADY_RESERVED',until:null}
      const pad=r.background?2:0
      const waits=[p.pause]
      const reasons:string[]=p.pause>now?['COOLDOWN']:[]
      p.windows.forEach((w,i)=>{
        if(limits[r.surface][i]-w.used<=pad){waits.push(w.end);reasons.push(i?'DAY':'MINUTE')}
        if(w.cap!==null&&w.cap<=pad){waits.push(w.capEnd);reasons.push(i?'DAY_HEADER':'MINUTE_HEADER')}
      })
      if(reasons.length)return block(reasons.join('+'),Math.max(...waits))
      for(const [i,w] of p.windows.entries()){
        if(!w.used)w.end=now+periods[i]
        w.used++
        if(w.cap!==null)w.cap--
      }
      db.prepare('INSERT INTO permits(id,pool,replied,at,scope,header_version) VALUES(?,?,0,?,?,?)')
         .run(r.attempt,id,now,r.scope?JSON.stringify(r.scope):null,p.headerVersion??0)
      return {ok:true,reason:'GRANTED',until:null}
    })
  }
  // Input is the normalized, case-insensitive header projection, values still strings.
  function observe(r:Request,when:Clock,status:number,h:Headers={}){
    return lock(r,when,(p,id,now)=>{
      const ticket=issued.get(r.attempt)
      if(!ticket||ticket.pool!==id)throw Error('WRONG_PERMIT')
      if(ticket.replied)return 'DUPLICATE_REPLY'
      if(!integer(status)||status<100||status>599)throw Error('BAD_STATUS')
      const reply=(label:string)=>{
        db.prepare('UPDATE permits SET replied=1,reply_at=?,status=?,reply=? WHERE id=?').run(now,status,label,r.attempt)
        return label
      }
      if(status===429){
        const delay=seconds(h.retryAfter)||5
        p.pause=Math.max(p.pause,Math.min(8.64e15,now+delay*1000))
      }
      if([h.limit,h.remaining,h.reset].every(x=>x===undefined))return reply('NO_HEADERS')
      const size=seconds(h.limit), left=seconds(h.remaining), reset=seconds(h.reset)
      const i=limits[r.surface].findIndex(n=>n===size)
      if(i===-1||left===null||left>Number(size)||reset===null||reset>periods[i]/1000){
        p.pause=Math.max(p.pause,r.scope&&size!==null&&i===-1?8.64e15:now+5000)
        return reply(r.scope&&size!==null&&i===-1?'UNKNOWN_PLAN':'BAD_HEADERS')
      }
      // A response describes ONE binding window. No response increases capacity.
      const w=p.windows[i]
      // Keep possible concurrent requests charged for one full binding period.
      // A delayed reply may describe the window at dispatch, so anchor to that
      // request rather than the time we received its headers.
      const reservedAfter=r.scope?Number(db.prepare(`SELECT count(*) AS n FROM permits
        WHERE pool=? AND id<>? AND (rowid>(SELECT rowid FROM permits WHERE id=?) OR replied=0)
          AND COALESCE(started,at)>(SELECT COALESCE(started,at) FROM permits WHERE id=?)-?`)
        .get(id,r.attempt,r.attempt,r.attempt,periods[i])?.n):0
      p.headerVersion=(p.headerVersion??0)+1
      w.cap=Math.min(w.cap??Infinity,Math.max(0,left-reservedAfter))
      w.capEnd=Math.max(w.capEnd,now+Math.max(1,reset)*1000)
      return reply(i?'DAY_HEADER':'MINUTE_HEADER')
    })
  }
  function start(r:Request,when:Clock,allowed?:(now:number)=>boolean){
    return lock(r,when,(p,id,now)=>{
      if(allowed&&!allowed(now))return {ok:false,reason:'NO_AUTHORITY',until:null}
      if(p.pause>now)return {ok:false,reason:'COOLDOWN',until:p.pause}
      const reserved=db.prepare('SELECT header_version,scope,at FROM permits WHERE id=? AND pool=? AND started IS NULL AND replied=0').get(r.attempt,id)
      if(!reserved||reserved.scope!==(r.scope?JSON.stringify(r.scope):null))
        return {ok:false,reason:'INVALID_PERMIT',until:null}
      if(r.scope&&Number(reserved.header_version??0)!==(p.headerVersion??0))
        return {ok:false,reason:'STALE_HEADER_PERMIT',until:Math.max(now+1,...p.windows.map(w=>w.cap!==null&&w.cap===0?w.capEnd:0))}
      // refresh() may already have opened a different minute or day. Refuse
      // old reservations even when a fresh permit has just reset the counters.
      if(typeof reserved.at!=='number'||p.windows.some((w,i)=>!w.end||Number(reserved.at)<w.end-periods[i]))
        return {ok:false,reason:'STALE_WINDOW_PERMIT',until:now+1}
      // Reservations can precede transport. Meter first-use windows at the
      // actual start as well, under the same SQLite write lock.
      const starts=p.starts??=periods.map(period=>{
        // Older pools already recorded individual starts. Charge a conservative
        // window from those entries the first time the new counter is used.
        const recent=recentStarts.get(id,now-period)
        return {used:Number(recent?.used??0),end:typeof recent?.first==='number'?recent.first+period:0}
      })
      const pad=r.background?2:0
      for(const [i,w] of starts.entries()){
        if(now>=w.end)continue
        if(limits[r.surface][i]-w.used<=pad)
          return {ok:false,reason:i?'DAY':'MINUTE',until:w.end}
      }
      const changed=db.prepare('UPDATE permits SET started=? WHERE id=? AND pool=? AND started IS NULL AND replied=0')
        .run(now,r.attempt,id).changes
      if(changed===1)p.starts=starts.map((w,i)=>now>=w.end?
        {used:1,end:now+periods[i]}:{used:w.used+1,end:w.end})
      return {ok:changed===1,reason:changed===1?'STARTED':'INVALID_PERMIT',until:null}
    })
  }
  function pause(r:Request,when:Clock) {
    return lock(r,when,p=>p.pause)
  }
  function snapshot(){
    return {pools:db.prepare('SELECT id,value FROM pools ORDER BY id').all().map(r=>{
      const p=JSON.parse(String(r.value)) as Pool
      const surface=(JSON.parse(String(r.id)) as [string,Surface])[1]
      return {pool:r.id,...p,remaining:p.windows.map((w,i)=>Math.max(0,Math.min(limits[surface][i]-w.used,w.cap??Infinity)))}
    }),permits:db.prepare('SELECT id,pool,at,scope,started,reply_at,status,reply FROM permits ORDER BY rowid').all(),
    blocks:db.prepare('SELECT pool,attempt,at,reason,until_ms FROM blocks ORDER BY n').all()}
  }
  const accessKey=(workspace:string,principal:string)=>JSON.stringify([workspace,principal])
  const blocked=(workspace:string,principal:string)=>!!db.prepare('SELECT 1 FROM access_blocks WHERE id=?')
    .get(accessKey(workspace,principal))
  const blockAccess=(workspace:string,principal:string)=>db.prepare('INSERT OR IGNORE INTO access_blocks VALUES(?)')
    .run(accessKey(workspace,principal))
  const restoreAccess=(workspace:string,principal:string)=>db.prepare('DELETE FROM access_blocks WHERE id=?')
    .run(accessKey(workspace,principal))
  return {reserve,observe,start,pause,snapshot,blocked,blockAccess,restoreAccess,close:()=>db.close()}
}
export type Budget=ReturnType<typeof budget>
