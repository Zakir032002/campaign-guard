// Test the public contract from outside the implementation. Do not weaken these tests.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {lab,fixture,unknown} from '../lab/fake-fuse.mjs'
import {runScenario,decide} from '../src/guard.ts'
const same=(arr,ids)=>{assert.ok(Array.isArray(arr));assert.deepEqual([...arr].sort(),[...ids].sort())}
const fields=['proposed','verified','unresolved','protected','review','late','gaps','unintended','reasons']
async function execute(input=fixture(),options={}){
  const provider=lab(input,options)
  const prev=structuredClone(input)
  const r=await runScenario(input,provider.port)
  assert.deepEqual(input,prev,'did not expect input mutation')
  for(const k of fields){
    assert.ok(Array.isArray(r[k]),k)
    assert.equal(new Set(r[k]).size,r[k].length,k+' duplicated')
    for(const item of r[k])assert.ok(typeof item==='string'&&item.trim().length>0)
  }
  if(['PARTIAL','UNSAFE','BLOCKED'].includes(r.status))assert.ok(r.reasons.length>0)
  if(['VERIFIED_SCOPE','PARTIAL','UNSAFE'].includes(r.status))same(r.proposed,[...r.verified,...r.unresolved])
  return {r,calls:provider.trace(),writes:provider.trace().filter(c=>c.op==='stop'),truth:provider.truth()}
}
test('01 healthy win, exact targets and both protected and uncertain controls',async()=>{
  const {r,truth}=await execute()
  assert.equal(r.status,'VERIFIED_SCOPE')
  same(r.verified,['M1','M2','M3']);same(r.protected,['M4','M5','M6']);same(r.review,['M7','M8'])
  for(const key of ['gaps','late','unintended','unresolved'])same(r[key],[])
  same(truth.filter(m=>m.state==='stopped').map(m=>m.id),r.verified)
})
test('02 direct plan covers both confirmed contacts for each authorized owner',async()=>{
  const {writes}=await execute()
  same(writes.map(q=>[q.owner,q.contactId,...q.campaignIds].join('/')),['A/C1/P1','A/C2/P1','B/C1/P2','B/C2/P2'])
  assert.equal(writes.filter(q=>q.code==='CONTACT_NOT_IN_CAMPAIGN').length,1)
})
test('03 offline B cannot block A or disappear from coverage',async()=>{
  const {r,writes}=await execute(fixture(),{offline:['B']})
  assert.equal(r.status,'PARTIAL');same(r.verified,['M1']);same(r.gaps,['B']);same(r.unresolved,['M2','M3'])
  assert.ok(writes.every(q=>q.owner==='A'))
})
test('04 preview lists candidates without simulated writes',async()=>{
  const {r,writes}=await execute({...fixture(),mode:'preview'})
  assert.equal(r.status,'PREVIEW');same(r.proposed,['M1','M2','M3']);same(r.verified,[]);assert.equal(writes.length,0)
})
test('05 a deal that was already won or is no longer won does nothing',async()=>{
  for(const change of [{won:false},{previousWon:true},{previousWon:true,won:false}]){
    const x=fixture();Object.assign(x.event,change)
    const {r,calls}=await execute(x);assert.equal(r.status,'NOOP');assert.equal(calls.length,0)
  }
})
test('06 malformed or foreign input fails closed before touching port',async()=>{
  for(const f of [x=>x.mode='live',x=>x.event.won='true',x=>x.event.workspaceId='elsewhere',
    x=>x.event.accountId='',x=>x.event.revision=-1,x=>x.policy.push({...x.policy[0],owner:'B'}),
    x=>x.contacts.push({...x.contacts[0],accountId:'OTHER'}),x=>x.baseline[0].owner='B']){
    const x=fixture();f(x);const {r,calls}=await execute(x)
    assert.equal(r.status,'BLOCKED');assert.equal(calls.length,0)
  }
})
test('07 newly enrolled approved contact is found without a baseline match',async()=>{
  const m={...fixture().baseline[0],id:'M9',contactId:'C2'}
  const {r}=await execute(fixture(),{additional:[m]})
  same(r.verified,['M1','M2','M3','M9']);assert.equal(r.status,'VERIFIED_SCOPE')
})
test('08 one approval still pending blocks verification of that member',async()=>{
  const {r}=await execute(fixture(),{pending:['M3']})
  assert.equal(r.status,'PARTIAL');same(r.unresolved,['M3']);same(r.verified,['M1','M2'])
})
test('09 an unreadable owner cannot be verified by a successful stop response',async()=>{
  const {r}=await execute(fixture(),{blind:['A']})
  same(r.gaps,['A']);same(r.unresolved,['M1']);same(r.verified,['M2','M3'])
})
test('10 incomplete pagination fails closed for that owner',async()=>{
  const {r}=await execute(fixture(),{partial:['B']})
  same(r.gaps,['B']);same(r.unresolved,['M2','M3']);assert.equal(r.status,'PARTIAL')
})
test('11 a missing membership is not proof of a completed stop',async()=>{
  const {r}=await execute(fixture(),{omit:['M1']})
  same(r.unresolved,['M1']);assert.equal(r.status,'PARTIAL')
})
test('12 later stop does not erase an earlier dispatch',async()=>{
  const {r}=await execute(fixture(),{late:['M2']})
  same(r.verified,['M1','M2','M3']);same(r.late,['Q-M2']);assert.equal(r.status,'PARTIAL')
})
test('13 an unintended non-target change takes priority over other failures',async()=>{
  const {r}=await execute(fixture(),{harm:['M4','M7'],late:['M2']})
  same(r.unintended,['M4','M7']);assert.equal(r.status,'UNSAFE')
})
test('14 a campaign removed after inventory lookup is never counted as a no-match',async()=>{
  const {r,writes}=await execute(fixture(),{removed:['P2']})
  assert.ok(writes.some(q=>q.code==='CAMPAIGN_NOT_FOUND'))
  same(r.unresolved,['M2','M3']);same(r.gaps,['B']);assert.equal(r.status,'PARTIAL')
})
test('15 51 approved campaigns split into 50 and 1 per confirmed contact',async()=>{
  const x=fixture()
  for(let n=0;n<50;n++)x.policy.push({...x.policy[0],id:'EX'+String(n).padStart(2,'0')})
  const {writes}=await execute(x)
  for(const id of ['C1','C2']){
    const a=writes.filter(q=>q.owner==='A'&&q.contactId===id)
    same(a.map(q=>q.campaignIds.length),[50,1])
    same(a.flatMap(q=>q.campaignIds),x.policy.filter(c=>c.owner==='A'&&c.approved).map(c=>c.id))
  }
})
test('16 stale approved inventory creates an explicit gap',async()=>{
  const x=fixture()
  const {r,writes}=await execute(x,{inventory:x.policy.filter(p=>p.id!=='P1')})
  same(r.gaps,['A']);same(r.unresolved,['M1']);assert.ok(writes.every(q=>!q.campaignIds.includes('P1')))
})
test('17 a protected campaign cannot be included by setting approved alone',async()=>{
  const x=fixture();x.policy[2].approved=true
  const {writes,r}=await execute(x)
  assert.ok(writes.every(q=>!q.campaignIds.includes('O1')));same(r.protected,['M4','M5','M6'])
})
test('18 output survives reordering and changed synthetic identifiers',async()=>{
  const x=fixture();x.baseline.reverse();x.policy.reverse();x.owners.reverse()
  for(const row of x.baseline)row.id='ALT'+row.id
  const {r}=await execute(x);same(r.verified,['ALTM1','ALTM2','ALTM3'])
})
test('19 input without confirmed account contacts never generates a stop',async()=>{
  const x=fixture();x.event.accountId='EMPTY'
  const {writes,r}=await execute(x)
  assert.equal(writes.length,0);assert.equal(r.status,'BLOCKED')
})
test('20 missing protected evidence is a coverage gap',async()=>{
  const {r}=await execute(fixture(),{omit:['M4']});same(r.gaps,['A']);assert.equal(r.status,'PARTIAL')
})
// These invented objects exercise logic only. They are never native evidence.
function evidence(){
  const t={ref:'lab-run-1',valid:true,effect:'PASS',reporting:'PASS'}
  return {source:'AUTHORIZED_NATIVE',isolated:true,reviewed:true,healthy:t,outage:{...t,ref:'lab-run-2',nativeLossProven:true}}
}
test('21 unknown and simulated evidence cannot promote the feature',()=>{
  assert.equal(decide(unknown()),'UNKNOWN')
  const e=evidence();e.source='SIMULATED';e.healthy.effect='FAIL'
  assert.equal(decide(e),'UNKNOWN')
})
test('22 only a complete native success qualifies for STOP',()=>{
  assert.equal(decide(evidence()),'STOP')
  for(const f of [e=>e.reviewed=false,e=>e.isolated=false,e=>e.outage.nativeLossProven=false,
    e=>e.healthy.ref=null,e=>e.outage.ref=e.healthy.ref,e=>e.outage.valid=false,
    e=>e.healthy.reporting='UNKNOWN',e=>e.healthy.effect='ERROR',e=>e.healthy.valid='true']){
    const e=evidence();f(e);assert.equal(decide(e),'UNKNOWN')
  }
})
test('23 a demonstrated execution gap takes priority',()=>{
  const e=evidence();e.outage.effect='FAIL';e.healthy.reporting='FAIL';assert.equal(decide(e),'BUILD')
})
test('24 reporting-only failure narrows the project',()=>{
  const e=evidence();e.outage.reporting='FAIL';assert.equal(decide(e),'NARROW')
})
