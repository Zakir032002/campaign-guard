import {atomic,connect} from '../../day-5-6/src/sql.ts'
import {fromOpportunity} from '../../day-3-4/src/salesforce.ts'
import {RequestDeferred} from '../../day-5-6/src/execution.ts'
import {ident} from './evidence.ts'
import type {Bucket,Page,Query,Row,Scope,Sweep} from './evidence.ts'
import type {Permit,Reply,RequestGate} from './request-gate.ts'

const buckets=['leads','scheduled','approval_required','sent'] as const
const nat=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const alias=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s)
const maxPages=100
const scanLease=5000
const ROW_STATES=['active','stopped','completed','removed']
export type PageQuery=Query & {limit:number}
export type PageTransport=(q:PageQuery,permit:Permit)=>Reply|Promise<Reply>

export function sanitize(raw:unknown,q:PageQuery,started:number,finished:number):Page {
  const p=raw as Page
  if(!p||typeof p!=='object'||!Object.entries(q).every(([k,v])=>p[k as keyof Query]===v)||
      !nat(p.asOf)||p.asOf<started||p.asOf>finished)throw Error('STALE_OR_WRONG_SCOPE')
  if(!nat(p.total)||!nat(p.pageSize)||p.pageSize!==q.limit||p.pageSize<1||p.pageSize>100||!nat(p.totalPages)||
      p.totalPages!==Math.max(1,Math.ceil(p.total/p.pageSize))||p.totalPages>maxPages||
      q.page>p.totalPages||!Array.isArray(p.items)||p.items.length!==Math.min(p.pageSize,p.total-(q.page-1)*p.pageSize))
    throw Error('BAD_PAGINATION')
  const items:Row[]=[]
  const seen=new Set<string>()
  for(const raw of p.items){
    if(!raw||!alias(raw.id)||!alias(raw.status)||seen.has(raw.id))throw Error('BAD_ROW_OR_DUPLICATE')
    seen.add(raw.id)
    if(q.bucket==='inventory'){
      if(!ROW_STATES.includes(raw.status))throw Error('BAD_ROW_OR_DUPLICATE')
      items.push({id:raw.id,status:raw.status})
      continue
    }
    if(!alias(raw.contactId)||raw.campaignId!==q.campaign)throw Error('BAD_ROW_OR_DUPLICATE')
    if(q.bucket==='leads'){
      if(!ROW_STATES.includes(raw.status))throw Error('BAD_ROW_OR_DUPLICATE')
      items.push({id:raw.id,status:raw.status,contactId:raw.contactId,campaignId:q.campaign})
      continue
    }
    if(raw.status!==q.bucket)throw Error('BAD_ROW_OR_DUPLICATE')
    let sentAt:unknown=raw.sentAt??null
    if(q.bucket==='sent'&&typeof sentAt==='string'){
      try{
        // Use the parent's strict canonical Salesforce timestamp normalization.
        sentAt=Date.parse(fromOpportunity({orgId:'LAB',opportunityId:'OP',accountId:null,
          revision:1,won:false,modstamp:sentAt}).modstamp)
      }catch{throw Error('BAD_ROW_OR_DUPLICATE')}
    }
    if((q.bucket!=='sent'&&sentAt!==null)||(sentAt!==null&&(!nat(sentAt)||sentAt>p.asOf)))
      throw Error('BAD_ROW_OR_DUPLICATE')
    items.push({id:raw.id,status:raw.status,contactId:raw.contactId,campaignId:q.campaign,sentAt:sentAt as number|null})
  }
  return {...q,asOf:p.asOf,total:p.total,pageSize:p.pageSize,totalPages:p.totalPages,items}
}

type Group={owner:string,campaign:string,bucket:Bucket,page:number,generation:number,version:number}
type Stored={owner:string,campaign:string,bucket:Bucket,page:number,generation:number,shape:string|null,
  version:number,status:string,reason:string|null,ready:number,lease:number}

export function scans(path:string){
  const db=connect(path)
  atomic(db,()=>db.exec(`
    CREATE TABLE IF NOT EXISTS sweeps(id TEXT PRIMARY KEY,scope TEXT NOT NULL,begin_ms INTEGER NOT NULL,limit_ms INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS scan_groups(
      round TEXT REFERENCES sweeps(id),owner TEXT,campaign TEXT,bucket TEXT,
      page INTEGER NOT NULL DEFAULT 1,generation INTEGER NOT NULL DEFAULT 1,version INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'OPEN',shape TEXT,reason TEXT,ready INTEGER NOT NULL DEFAULT 0,lease INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(round,owner,campaign,bucket));
    CREATE TABLE IF NOT EXISTS pages(round TEXT,owner TEXT,campaign TEXT,bucket TEXT,generation INTEGER,page INTEGER,
      start_ms INTEGER NOT NULL,finish_ms INTEGER NOT NULL,body TEXT NOT NULL,
      PRIMARY KEY(round,owner,campaign,bucket,generation,page));
    CREATE TABLE IF NOT EXISTS scan_events(n INTEGER PRIMARY KEY,round TEXT,owner TEXT,campaign TEXT,bucket TEXT,at INTEGER,reason TEXT);
  `))
  const group=(round:string,o:string,c:string,b:Bucket)=>db.prepare(
    'INSERT OR IGNORE INTO scan_groups(round,owner,campaign,bucket) VALUES(?,?,?,?)').run(round,o,c,b)
  const qargs=(round:string,g:Group)=>[round,g.owner,g.campaign,g.bucket] as const
  const event=(round:string,g:Group,at:number,reason:string)=>db.prepare(
    'INSERT INTO scan_events(round,owner,campaign,bucket,at,reason) VALUES(?,?,?,?,?,?)').run(...qargs(round,g),at,reason)

  function begin(s:Scope,round:string,at:number,horizon:number){
    if(!alias(round)||!nat(at)||at<=s.fence||!nat(horizon)||horizon<at)throw Error('INVALID_SWEEP_WINDOW')
    atomic(db,()=>{
      const previous=db.prepare('SELECT scope,begin_ms,limit_ms FROM sweeps WHERE id=?').get(round)
      if(previous){
        if(previous.scope!==JSON.stringify(s)||previous.begin_ms!==at||previous.limit_ms!==horizon)
          throw Error('MIXED_EVIDENCE')
        return
      }
      db.prepare('INSERT INTO sweeps VALUES(?,?,?,?)').run(round,JSON.stringify(s),at,horizon)
      for(const owner of s.owners)group(round,owner,'','inventory')
    })
  }

  function expand(s:Scope,round:string,owner:string){
    const ids=new Set(s.members.filter(m=>m.owner===owner).map(m=>m.campaignId))
    for(const row of db.prepare(`SELECT body FROM pages WHERE round=? AND owner=? AND bucket='inventory'`).all(round,owner)){
      for(const item of (JSON.parse(String(row.body)) as Page).items)ids.add(item.id)
    }
    for(const campaign of [...ids].sort()){
      for(const bucket of buckets)group(round,owner,campaign,bucket)
    }
  }

  function take(s:Scope,round:string,clock:()=>number){
    return atomic(db,()=>{
      const at=clock()
      const rec=db.prepare('SELECT scope,begin_ms,limit_ms FROM sweeps WHERE id=?').get(round)
      if(!rec||rec.scope!==JSON.stringify(s))throw Error('MIXED_EVIDENCE')
      if(at>Number(rec.limit_ms)||at<Number(rec.begin_ms))return null
      const candidates=db.prepare(`SELECT * FROM scan_groups WHERE round=? AND status='OPEN' AND ready<=? AND lease<=?
        ORDER BY (bucket='inventory') DESC,owner,campaign,bucket`).all(round,at,at) as unknown as Stored[]
      const affected=new Set(s.members.filter(x=>s.targets.includes(x.id)).map(x=>ident(x.owner,x.campaignId)))
      candidates.sort((a,b)=>Number(b.bucket==='inventory')-Number(a.bucket==='inventory')||
        Number(affected.has(ident(b.owner,b.campaign)))-Number(affected.has(ident(a.owner,a.campaign))))
      const selected=candidates[0]
      if(!selected)return null
      db.prepare('UPDATE scan_groups SET version=version+1,lease=? WHERE round=? AND owner=? AND campaign=? AND bucket=?')
        .run(at+scanLease,...qargs(round,selected))
      return {...selected,version:selected.version+1}
    })
  }

  function owns(round:string,g:Group,at:number) {
    return !!db.prepare(`SELECT 1 FROM scan_groups WHERE round=? AND owner=? AND campaign=? AND bucket=?
      AND status='OPEN' AND page=? AND generation=? AND version=? AND lease>?`)
      .get(...qargs(round,g),g.page,g.generation,g.version,at)
  }

  function commit(s:Scope,round:string,g:Stored,clock:()=>number,result:Page|string,requested:number,due=0) {
    atomic(db,()=>{
      const at=clock()
      if(!owns(round,g,at))return
      const deadline=db.prepare('SELECT limit_ms FROM sweeps WHERE id=?').get(round)?.limit_ms
      if(at>Number(deadline))return
      const args=qargs(round,g)
      const defer=(reason:string,next:number)=>{
        event(round,g,at,reason)
        db.prepare(`UPDATE scan_groups SET ready=?,lease=0,reason=? WHERE round=? AND owner=? AND campaign=? AND bucket=?`)
          .run(next,reason,...args)
      }
      const gap=(reason:string)=>{
        event(round,g,at,reason)
        db.prepare(`UPDATE scan_groups SET status='GAP',lease=0,reason=? WHERE round=? AND owner=? AND campaign=? AND bucket=?`)
          .run(reason,...args)
        if(g.bucket==='inventory')expand(s,round,g.owner)
      }
      const restart=(reason:string)=>{
        event(round,g,at,reason)
        if(g.generation>=2){gap(reason);return}
        db.prepare(`UPDATE scan_groups SET generation=generation+1,page=1,shape=NULL,lease=0,reason=NULL
          WHERE round=? AND owner=? AND campaign=? AND bucket=?`).run(...args)
      }
      if(typeof result==='string'){
        if(due>at){defer(result,due);return}
        if(['BAD_PAGINATION','BAD_ROW_OR_DUPLICATE','STALE_OR_WRONG_SCOPE'].includes(result))restart(result)
        else gap(result)
        return
      }
      const shape=JSON.stringify([result.pageSize,result.total,result.totalPages])
      if(g.shape&&g.shape!==shape){restart('BAD_PAGINATION');return}
      const priorIds=new Set(db.prepare(`SELECT body FROM pages WHERE round=? AND owner=? AND campaign=? AND bucket=? AND generation=?`)
        .all(...args,g.generation).flatMap(x=>(JSON.parse(String(x.body)) as Page).items.map(i=>i.id)))
      if(result.items.some(i=>priorIds.has(i.id))){restart('BAD_ROW_OR_DUPLICATE');return}
      db.prepare('INSERT INTO pages VALUES(?,?,?,?,?,?,?,?,?)').run(...args,g.generation,g.page,requested,at,JSON.stringify(result))
      const done=g.page===result.totalPages
      db.prepare(`UPDATE scan_groups SET page=page+1,shape=?,status=?,lease=0,ready=0,reason=NULL
        WHERE round=? AND owner=? AND campaign=? AND bucket=?`).run(shape,done?'DONE':'OPEN',...args)
      if(done&&g.bucket==='inventory')expand(s,round,g.owner)
    })
  }

  async function step(s:Scope,round:string,clock:()=>number,gate:RequestGate,transport:PageTransport,
    urgent:(owner:string,campaign:string)=>boolean=()=>false){
    const g=take(s,round,clock)
    if(!g)return false
    const {owner,campaign,bucket,page}=g, q={workspace:s.workspace,run:s.run,round,owner,campaign,bucket,page,limit:2}
    const started=clock()
    const guard=(at:number)=>owns(round,g,at)
    let result:Page|string, due=0
    try{
      const p=gate.reserve(owner,bucket,[round,campaign,g.generation,page,g.version],!urgent(owner,campaign),guard)
      const r=await gate.issue(owner,p,permit=>transport(q,permit),guard)
      if(r.status===429){
        result='RATE_LIMITED'
        due=r.pause
      } else if(r.status===401||r.status===403)result='AUTH_REQUIRED'
      else if(r.status===200)result=sanitize(r.body,q,started,clock())
      else result='UNREADABLE'
    }catch(e){
      if(e instanceof RequestDeferred){
        result=e.message
        if(result!=='AUTH_REQUIRED'&&result!=='NO_AUTHORITY')due=e.until
      }else{
        const reason=e instanceof Error?e.message:''
        result=['BAD_PAGINATION','BAD_ROW_OR_DUPLICATE','STALE_OR_WRONG_SCOPE'].includes(reason)?reason:'UNREADABLE'
      }
    }
    commit(s,round,g,clock,result,started,due)
    return true
  }

  function read(s:Scope,round:string):Sweep & {finish:number|null,history:unknown[],pages:unknown[],firstSeen:Record<string,number>} {
    const meta=db.prepare('SELECT * FROM sweeps WHERE id=?').get(round)
    if(!meta||meta.scope!==JSON.stringify(s))throw Error('MIXED_EVIDENCE')
    const groups=db.prepare('SELECT * FROM scan_groups WHERE round=? ORDER BY owner,campaign,bucket').all(round) as unknown as Stored[]
    const stored=db.prepare('SELECT * FROM pages WHERE round=? ORDER BY owner,campaign,bucket,generation,page').all(round)
    const history=db.prepare('SELECT owner,campaign,bucket,at,reason FROM scan_events WHERE round=? ORDER BY n').all(round)
    const rows=new Map<string,Row[]>(),gaps=new Map<string,string>()
    for(const g of groups){
      const key=ident(g.owner,g.campaign,g.bucket)
      const peers=stored.filter(p=>p.owner===g.owner&&p.campaign===g.campaign&&p.bucket===g.bucket)
      const active=peers.filter(p=>p.generation===g.generation)
      const items=active.flatMap(p=>(JSON.parse(String(p.body)) as Page).items)
      // A restarted group never erases positive risk or proves complete coverage.
      // Retain previously seen queue/sent rows and discoveries by complete row identity.
      if(g.generation>1){
        const old=peers.filter(p=>p.generation!==g.generation).flatMap(p=>(JSON.parse(String(p.body)) as Page).items)
        const seen=new Set(items.map(x=>JSON.stringify(x)))
        for(const row of old)if(!seen.has(JSON.stringify(row))){
          items.push(row);seen.add(JSON.stringify(row))
        }
        gaps.set(key,'RESTARTED_AFTER_DRIFT')
      }
      if(peers.length)rows.set(key,items)
      if(g.status!=='DONE')gaps.set(key,g.reason??'INCOMPLETE_SCAN')
    }
    const firstSeen:Record<string,number>={}
    for(const storedPage of stored){
      const p=JSON.parse(String(storedPage.body)) as Page
      if(p.bucket!=='leads')continue
      for(const row of p.items){
        const key=ident(p.owner,p.campaign,row.contactId!,row.id)
        firstSeen[key]=Math.min(firstSeen[key]??Infinity,p.asOf)
      }
    }
    const finish=stored.length?Math.max(...stored.map(p=>Number(p.finish_ms))):null
    return {round,start:Number(meta.begin_ms),scope:JSON.stringify(s),rows,gaps,requests:stored.length,finish,history,firstSeen,
      pages:stored.map(({body,...meta})=>({...meta,asOf:(JSON.parse(String(body)) as Page).asOf}))}
  }

  function nextAt(round:string){
    const result=db.prepare(`SELECT min(max(ready,lease)) AS due FROM scan_groups WHERE round=? AND status='OPEN'`).get(round)
    return result?.due===null||result?.due===undefined?Infinity:Number(result.due)
  }
  // Export verified, sanitized scan records for the read-only operator adapter.
  function packet(s:Scope,round:string) {
    const sweep=db.prepare('SELECT scope,begin_ms,limit_ms FROM sweeps WHERE id=?').get(round)
    if(!sweep||sweep.scope!==JSON.stringify(s))throw Error('MIXED_EVIDENCE')
    const groups=db.prepare(`SELECT owner,campaign,bucket,generation,page AS next,status,reason
      FROM scan_groups WHERE round=? ORDER BY owner,campaign,bucket`).all(round)
    const pages=db.prepare(`SELECT generation,start_ms,finish_ms,body FROM pages
      WHERE round=? ORDER BY owner,campaign,bucket,generation,page`).all(round)
      .map(p=>({generation:Number(p.generation),started:Number(p.start_ms),finished:Number(p.finish_ms),
        page:JSON.parse(String(p.body)) as Page}))
    const history=db.prepare('SELECT owner,campaign,bucket,at,reason FROM scan_events WHERE round=? ORDER BY n').all(round)
    return {round,opened:Number(sweep.begin_ms),horizon:Number(sweep.limit_ms),groups,pages,history}
  }
  return {begin,step,read,nextAt,packet,close:()=>db.close()}
}
