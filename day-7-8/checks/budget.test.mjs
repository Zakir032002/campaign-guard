import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {budget} from '../src/budget.ts'
import {pick} from '../src/scheduler.ts'
import {task,NOW as N,isolation,comparison} from '../lab/scenario.ts'
const req=(id,owner='A',surface='campaign')=>({attempt:String(id),owner,surface})
const limit=(limit,remaining,reset)=>({limit:String(limit),remaining:String(remaining),reset:String(reset)})
function scenario(name,fn){
  test(name,()=>{
    const b=budget()
    try{fn(b)}finally{b.close()}
  })
}
function fill(b,n,start=N){
  for(let i=0;i<n;i++)assert.ok(b.reserve(req(i),start+60_000*Math.floor(i/30)).ok)
}
scenario('31st waits a full minute from first use',b=>{
  fill(b,30,N+113)
  assert.deepEqual(b.reserve(req(30),N+60112),{ok:false,reason:'MINUTE',until:N+60113})
  assert.ok(b.reserve(req(30),N+60113).ok)
})
scenario('daily ceiling survives 33 minute resets and midnight',b=>{
  fill(b,1000)
  assert.equal(b.reserve(req(1000),N+34*60000).reason,'DAY')
  assert.equal(b.reserve(req(1000),N+86400000-1).until,N+86400000)
  assert.ok(b.reserve(req(1000),N+86400000).ok)
})
scenario('two credentials and all campaign endpoints share headroom',b=>{
  for(let i=0;i<30;i++)assert.ok(b.reserve(req((i%2?'key1-read':'key2-write')+i),N).ok)
  assert.equal(b.reserve(req('key3-stop'),N).reason,'MINUTE')
})
scenario('other users, contacts and account reads progress',b=>{
  fill(b,30)
  for(const r of [req('b','B'),req('c','A','contacts'),req('me','A','identity')])assert.ok(b.reserve(r,N).ok)
})
scenario('invalid surfaces and principals fail closed',b=>{
  for(const r of [req('x','','campaign'),req('x','A','other')])assert.throws(()=>b.reserve(r,N),/BAD_REQUEST/)
})
scenario('background preserves two slots',b=>{
  fill(b,28)
  assert.equal(b.reserve({...req('bg'),background:true},N).until,N+60000)
  assert.ok(b.reserve(req('stop'),N).ok)
  assert.ok(b.reserve(req('check'),N).ok)
})
scenario('denied attempts cannot start a fresh window or reuse a permit',b=>{
  assert.ok(b.reserve(req('same'),N).ok)
  assert.equal(b.reserve(req('same'),N+86400001).reason,'ALREADY_RESERVED')
  fill(b,30,N+86400010)
  assert.equal(b.reserve(req('x'),N+86400011).until,N+86460010)
})
scenario('both windows constrain the job when binding switches from 30 to 1000',b=>{
  b.reserve(req(1),N)
  b.observe(req(1),N,200,limit(30,1,32))
  b.reserve(req(2),N)
  b.observe(req(2),N,200,limit(1000,0,3600))
  assert.equal(b.reserve(req(3),N).reason,'MINUTE_HEADER+DAY_HEADER')
  assert.equal(b.reserve(req(3),N+33000).until,N+3600000)
  assert.ok(b.reserve(req(3),N+3600000).ok)
})
scenario('daily header cannot refill an exhausted minute',b=>{
  fill(b,2)
  b.observe(req(0),N,200,limit(30,0,23))
  b.observe(req(1),N,200,limit(1000,9,300))
  assert.equal(b.reserve(req(3),N+1).until,N+23000)
})
scenario('late high remaining cannot increase a known lower cap',b=>{
  fill(b,2)
  b.observe(req(1),N,200,limit(30,0,10))
  b.observe(req(0),N+100,200,limit(30,29,1))
  assert.equal(b.reserve(req(3),N+200).until,N+10000)
})
scenario('malformed quota headers trigger bounded delay',b=>{
  b.reserve(req(1),N)
  assert.equal(b.observe(req(1),N,200,limit(15,-1,5)),'BAD_HEADERS')
  assert.equal(b.reserve(req(2),N).until,N+5000)
})
test('429 pauses owner A, owner B progresses, A retry misses original deadline',()=>{
  const r=isolation()
  assert.equal(r.first,'A-C1-first')
  assert.equal(r.at1ms,'B-C1')
  assert.equal(r.at5999ms,null)
  assert.equal(r.at6000ms,'A-C1-retry')
  assert.equal(r.retryMissedDeadline,true)
  assert.ok(r.deferred.some(x=>x.reason==='COOLDOWN'))
})
scenario('malformed delay falls back to five seconds and duplicate reply is inert',b=>{
  for(const [i,v] of [undefined,'-1','NaN','1.7','0','6 seconds'].entries()){
    const time=N+i*6000
    b.reserve(req(i),time)
    b.observe(req(i),time,429,{retryAfter:v})
    assert.equal(b.observe(req(i),time,429,{retryAfter:'20'}),'DUPLICATE_REPLY')
    assert.equal(b.reserve(req('wait'),time).until,time+5000)
  }
})
scenario('shorter 429 cannot erase a longer cooldown or refund local slots',b=>{
  fill(b,30)
  b.observe(req(28),N,429,{retryAfter:'80'})
  b.observe(req(29),N,429,{retryAfter:'1'})
  assert.equal(b.reserve(req('next'),N).until,N+80000)
  assert.match(b.reserve(req('next'),N).reason,/MINUTE/)
})
scenario('500 creates no quota cooldown',b=>{
  b.reserve(req(1),N);b.observe(req(1),N,500)
  assert.ok(b.reserve(req('read'),N).ok)
})
scenario('reply cannot attach to a missing permit or another principal',b=>{
  b.reserve(req('one'),N)
  assert.throws(()=>b.observe(req('one','B'),N,429),/WRONG_PERMIT/)
  assert.throws(()=>b.observe(req('none'),N,429),/WRONG_PERMIT/)
  assert.ok(b.reserve(req('two','B'),N).ok)
})
scenario('clock rollback cannot replenish permits',b=>{
  b.reserve(req(1),N)
  assert.throws(()=>b.reserve(req(2),N-1),/CLOCK_ROLLBACK/)
  assert.throws(()=>b.reserve(req(2),Infinity),/BAD_CLOCK/)
})
test('same two slots and deadlines, different number of late admissions',()=>{
  const a=comparison('fifo'),b=comparison('deadline')
  assert.deepEqual(a.slots.map(x=>x.admittedMs),b.slots.map(x=>x.admittedMs))
  assert.deepEqual(a.slots.map(x=>x.afterDeadline),[false,true])
  assert.deepEqual(b.slots.map(x=>x.afterDeadline),[false,false])
})
scenario('background loses to an urgent stop',b=>{
  const bg=task('bg','A',0,{queued:N-50000,kind:'BACKGROUND'})
  assert.equal(pick([bg,task('urgent')],b,N).chosen.id,'urgent')
})
scenario('aged CHECK and unknown time outrank distant sends',b=>{
  const list=[task('late','A',30000),task('u','B',0,{due:null}),task('c','A',0,{queued:N-30000,kind:'CHECK',expires:N-1})]
  assert.equal(pick(list,b,N).chosen.kind,'CHECK')
  assert.equal(pick(list.slice(0,2),b,N).chosen.id,'u')
})
scenario('never admit held, invalid, not-yet-ready or expired work',b=>{
  const jobs=[{allowed:false},{due:NaN},{ready:N+1},{expires:N}].map((o,i)=>task('j'+i,'A',50,o))
  assert.equal(pick(jobs,b,N).chosen,null)
  fill(b,30)
})
scenario('deterministic tie and duplicate rejection',b=>{
  assert.equal(pick([task('z'),task('a')],b,N).chosen.id,'a')
  assert.throws(()=>pick([task('j'),task('j')],b,N),/BAD_QUEUE/)
})
function dbfile(t){
  const dir=mkdtempSync(join(tmpdir(),'g78-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return join(dir,'quota.sqlite')
}
test('closing and reopening preserves the permit and cooldown',t=>{
  const file=dbfile(t)
  let b=budget(file)
  b.reserve(req(1),N);b.observe(req(1),N,429,{retryAfter:'12'});b.close()
  b=budget(file)
  try{
    assert.equal(b.reserve(req(2),N+1).until,N+12000)
    assert.equal(b.reserve(req(1),N+12000).reason,'ALREADY_RESERVED')
  }finally{b.close()}
})
test('two child processes compete for one remaining permit',{timeout:10000},async t=>{
  const file=dbfile(t),b=budget(file)
  fill(b,29);b.close()
  const kids=['k1','k2'].map(id=>fork(new URL('../lab/claim.mjs',import.meta.url),[file,id,String(N)]))
  t.after(()=>{for(const k of kids)if(k.exitCode===null)k.kill()})
  const exits=kids.map(k=>once(k,'exit'))
  assert.deepEqual((await Promise.all(kids.map(k=>once(k,'message')))).map(r=>r[0]),['ready','ready'])
  const replies=kids.map(k=>once(k,'message'))
  kids.forEach(k=>k.send('start'))
  assert.deepEqual((await Promise.all(replies)).map(r=>r[0]).sort(),['denied','granted'])
  assert.deepEqual((await Promise.all(exits)).map(x=>x[0]),[0,0])
})
