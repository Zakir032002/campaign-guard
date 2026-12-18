import test from 'node:test'
import assert from 'node:assert/strict'
import {budget} from '../src/budget.ts'
import {sweep,reconcile,AccessDenied,Refused} from '../src/evidence.ts'
import {scope,world,exercise,reader,send,enroll,NOW,WIN} from '../lab/scenario.ts'
const reasons=(r,id='M1')=>r.details.find(m=>m.id===id).reasons
const edit=fn=>exercise(undefined,fn)
function passes(fn){
  const s=scope(),b=budget()
  try{
    const read=reader(world(),NOW+1)
    const first=sweep(s,'first',NOW+1,read,b)
    return fn(s,first,b)
  }finally{b.close()}
}
test('baseline separates the three targets, three preserved and two manual rows',()=>{
  const r=exercise()
  assert.equal(r.requests,48)
  assert.deepEqual(r.verified,['M1','M2','M3'])
  assert.deepEqual(r.protectedUnchanged,['M4','M5','M6'])
  assert.deepEqual(r.reviewUnchanged,['M7','M8'])
  assert.equal(r.scopedEvidence,'COMPLETE')
  assert.equal(r.needsAttention,true)
})
test('no pages and no readback cannot establish success after a 204',()=>{
  const r=reconcile(scope(),[])
  assert.equal(r.verified.length,0)
  assert.equal(r.unresolved.length,3)
})
test('one sweep is insufficient and repeating it is rejected',()=>passes((s,p)=>{
  assert.equal(reconcile(s,[p]).verified.length,0)
  assert.throws(()=>reconcile(s,[p,p]),/MIXED_EVIDENCE/)
}))
test('wrong run cannot reuse prior evidence',()=>passes((s,p)=>{
  assert.throws(()=>reconcile({...s,run:'newrun'},[p]),/MIXED_EVIDENCE/)
}))
test('scope labels must partition the baseline',()=>{
  const s=scope()
  s.manual.push('M1')
  assert.throws(()=>reconcile(s,[]),/BAD_SCOPE/)
})
test('empty denominator has its own state',()=>{
  const s=scope()
  s.manual.push(...s.targets);s.targets=[]
  assert.equal(reconcile(s,[]).scopedEvidence,'NO_TARGETS')
})
test('pre-effect observations cannot be attached to this run',()=>passes((s,p,b)=>{
  assert.throws(()=>sweep(s,'late',NOW,reader(world(),NOW),b),/BAD_SWEEP/)
}))
for(const state of ['completed','active','unknown']){
  test('lead state '+state+' cannot establish a stop',()=>{
    const r=exercise(w=>{w.members[0].state=state})
    assert.deepEqual(r.unresolved,['M1'])
  })
}
test('missing membership and changed contact are never quiet success',()=>{
  const removed=exercise(w=>{w.members.shift()})
  assert.ok(reasons(removed).includes('MISSING_OR_MISMATCHED'))
  const moved=exercise(w=>{w.members[0].contactId='C2'})
  assert.deepEqual(moved.unreviewed,['A/P1/C2/M1'])
  assert.deepEqual(moved.unresolved,['M1'])
})
test('campaign-wide stop prevents attribution to a selective action',()=>{
  const r=exercise(w=>{w.campaigns[0].status='stopped'})
  assert.ok(reasons(r).includes('INVENTORY_UNCERTAIN'))
})
for(const bucket of ['scheduled','approval_required']){
  test(bucket+' blocks C1 in P1 only, even if it disappears on the second pass',()=>{
    const r=exercise((w,i)=>{if(i===1)w.sends.push(send(bucket))})
    assert.deepEqual(r.pending,['M1'])
    assert.deepEqual(r.verified,['M2','M3'])
    assert.ok(reasons(r).includes(bucket.toUpperCase()))
  })
}
test('same owner, same contact, different campaign does not block a target',()=>{
  const r=exercise(w=>w.sends.push({...send('scheduled'),campaignId:'O1'}))
  assert.equal(r.verified.length,3)
})
test('a pending queue item blocks all reviewed siblings without double counting the late record',()=>{
  const s=scope()
  s.members.push({...s.members[0],id:'M10'});s.targets.push('M10')
  const r=exercise(w=>{
    w.members.push({...w.members[0],id:'M10'})
    w.sends.push(send('approval_required',null,'S2'),send())
  },undefined,s)
  assert.deepEqual(r.pending,['M1','M10'])
  assert.equal(r.lateSentRecords.length,1)
})
test('visible late event on only the first pass survives a later clean observation',()=>{
  const r=exercise((w,i)=>{if(i===1)w.sends.push(send())})
  assert.deepEqual(r.lateSentRecords,['A/P1/S1'])
  assert.equal(r.verified.length,3)
  assert.ok(r.needsAttention)
})
test('before win, boundary time, unknown time and unrelated history are distinct',()=>{
  const r=exercise(w=>w.sends.push(send('sent',WIN-1),send('sent',WIN,'S2'),
    send('sent',null,'S3'),{...send(),id:'S4',contactId:'C4'}))
  assert.deepEqual(r.lateSentRecords,[])
  assert.deepEqual(r.uncertainSentTime,['A/P1/S2','A/P1/S3'])
  assert.equal(r.scopedEvidence,'HELD')
})
test('conflicting send history is held and never erases a late event',()=>{
  const r=exercise((w,i)=>w.sends.push(send('sent',i===1?WIN+1:WIN-1)))
  assert.deepEqual(r.lateSentRecords,['A/P1/S1'])
  assert.ok(r.gaps.includes('CONFLICTING_HISTORY/A/P1/S1'))
})
test('future sent timestamp invalidates the page',()=>{
  const r=exercise(w=>w.sends.push(send('sent',NOW+90000)))
  assert.deepEqual(r.unresolved,['M1'])
})
test('new enrollment discovered on second scan stays outside the original denominator',()=>{
  const r=exercise((w,i)=>{if(i===2)enroll(w)})
  assert.equal(r.expected,3)
  assert.equal(r.verified.length,3)
  assert.deepEqual(r.unreviewed,['A/P1/C2/M9'])
  assert.equal(r.requests,49)
  assert.equal(r.scopedEvidence,'HELD')
})
test('unexpected sibling invalidates the matching pair',()=>{
  const r=exercise(w=>enroll(w,'C1'))
  assert.deepEqual(r.unresolved,['M1'])
  assert.ok(reasons(r).includes('PAIR_DRIFT'))
})
test('fresh inventory discovers a new campaign including its enrollment',()=>{
  const r=exercise((w,i)=>{
    if(i===2){w.campaigns.push({id:'P3',owner:'B',status:'active'})
      w.members.push({...w.members[1],id:'M9',campaignId:'P3',state:'active'})}
  })
  assert.deepEqual(r.newCampaigns,['B/P3'])
  assert.deepEqual(r.unreviewed,['B/P3/C1/M9'])
  assert.equal(r.scopedEvidence,'HELD')
})
test('preserved or manual control drift is separate from target success',()=>{
  const r=exercise(w=>{w.members[3].state='stopped';w.members[6].state='stopped'})
  assert.equal(r.verified.length,3)
  assert.ok(reasons(r,'M4').includes('CONTROL_CHANGED'))
  assert.ok(reasons(r,'M7').includes('CONTROL_CHANGED'))
  assert.equal(r.scopedEvidence,'HELD')
})
test('access loss halts the affected owner, keeps both missing targets and allows A',()=>{
  let calls=0
  const r=edit(p=>{if(p.owner==='B'){calls++;throw new AccessDenied()}})
  assert.equal(calls,1)
  assert.equal(r.requests,29)
  assert.deepEqual(r.verified,['M1'])
  assert.deepEqual(r.unresolved,['M2','M3'])
})
test('429 on a page pauses later reads in the same pool',()=>{
  let calls=0
  const r=edit(p=>{if(p.owner==='A'){calls++;throw new Refused('20')}})
  assert.equal(calls,1)
  assert.deepEqual(r.verified,['M2','M3'])
  assert.ok(r.gaps.some(x=>x.endsWith('COOLDOWN')))
})
test('bad page count on the second page invalidates even a row already observed',()=>{
  const r=edit(p=>{if(p.bucket==='leads'&&p.campaign==='P2'&&p.page===2)p.total++})
  assert.deepEqual(r.unresolved,['M2','M3'])
  assert.ok(r.gaps.some(x=>x.endsWith('BAD_PAGINATION')))
})
test('duplicate across pages invalidates campaign evidence',()=>{
  const r=edit(p=>{if(p.campaign==='P2'&&p.page===2)p.items[0].id='M2'})
  assert.deepEqual(r.unresolved,['M2','M3'])
})
test('failed last page never drops a previously observed late event',()=>{
  const r=exercise(w=>w.sends.push(send(),send('sent',WIN-1,'S2'),send('sent',WIN-2,'S3')),
    p=>{if(p.bucket==='sent'&&p.page===2)throw Error('TIMEOUT')})
  assert.deepEqual(r.lateSentRecords,['A/P1/S1'])
  assert.deepEqual(r.unresolved,['M1'])
})
for(const change of [{asOf:NOW},{workspace:'other'},{owner:'B'},{round:'fake'},{page:99},{bucket:'scheduled'}]){
  test('invalid '+Object.keys(change)[0]+' cannot satisfy a sent read',()=>{
    const r=edit(p=>{if(p.campaign==='P1'&&p.bucket==='sent')Object.assign(p,change)})
    assert.deepEqual(r.unresolved,['M1'])
  })
}
test('limited budget leaves visible gaps and never invokes a denied page',()=>{
  const b=budget(),s=scope()
  try{
    for(let i=0;i<29;i++)b.reserve({attempt:String(i),surface:'campaign',owner:'A'},NOW)
    const read=reader(world(),NOW+1)
    let calls=0
    const p=sweep(s,'low',NOW+1,q=>{if(q.owner==='A')calls++;return read(q)},b)
    assert.equal(calls,1)
    assert.equal(p.gaps.get('A/P1/leads'),'MINUTE')
  }finally{b.close()}
})
test('sensitive response fields and raw errors stay out of output',()=>{
  const r=edit(p=>{
    if(p.campaign==='X1')throw Error('SENSITIVE_CANARY')
    for(const row of p.items)row.body='SENSITIVE_CANARY'
  })
  assert.ok(!JSON.stringify(r).includes('SENSITIVE_CANARY'))
})
