import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample,wide} from './helpers.mjs'
import {NOW,context} from '../lab/runtime.ts'
import {prepare,serializeStop} from '../src/plan.ts'
import {workOne,drain} from '../src/worker.ts'
import {report} from '../src/report.ts'

test('01 observed scope gives three owner-specific requests and excludes five controls',t=>{
 const r=sample(t)
 assert.deepEqual(r.plan.jobs.map(j=>[j.owner,j.contact,...j.pairs.map(p=>p.campaign)]),
   [['A','C1','P1'],['B','C1','P2'],['B','C2','P2']])
 assert.equal(r.provider.calls().length,0)
 drain(r,NOW)
 const p=report(r)
 assert.equal(p.status,'VERIFIED_SCOPE');assert.deepEqual(p.verified,['M1','M2','M3'])
 assert.deepEqual(p.protected,['M4','M5','M6']);assert.deepEqual(p.manualReview,['M7','M8'])
 assert.deepEqual(r.provider.rows().filter(m=>m.state==='active').map(m=>m.id),['M4','M5','M6','M7','M8'])
})
test('02 preview fingerprint, partial list or expired decision alone cannot release work',t=>{
 const {ctx,db,plan}=sample(t)
 for(const review of [null,{...plan.review,kind:'PREVIEW'},{...plan.review,fingerprint:'x'},
    {...plan.review,members:['M1']},{...plan.review,members:['M1','M2','M3','M4']},
    {...plan.review,expires:NOW}])assert.throws(()=>prepare(ctx,db,review,NOW))
})
test('03 deterministic operation IDs survive reordered campaign, link and enrollment arrays',t=>{
 const r=sample(t,wide())
 const c=structuredClone(r.ctx)
 for(const k of ['links','members','campaigns','owners'])c.scope[k].reverse()
 assert.deepEqual(prepare(c,r.db,r.plan.review,NOW),r.plan)
})
test('04 51 campaigns become 50 and 1. All IDs are distinct and verified',t=>{
 const r=sample(t,wide())
 const a=r.plan.jobs.filter(j=>j.owner==='A')
 assert.deepEqual(a.map(j=>j.pairs.length),[50,1])
 assert.equal(new Set(a.flatMap(j=>j.pairs.map(p=>p.campaign))).size,51)
 drain(r,NOW)
 assert.equal(report(r).verified.length,53)
 assert.equal(report(r).fixtureAudit.providerRequests,4)
})
test('05 two eligible rows in one contact-campaign pair require one stop',t=>{
 const c=context();c.scope.members.push({...c.scope.members[0],id:'M9'})
 const r=sample(t,c);drain(r,NOW)
 assert.equal(r.provider.calls().length,3)
 assert.deepEqual(report(r).verified,['M1','M2','M3','M9'])
})
test('06 one protected sibling removes the entire pair, other campaigns continue',t=>{
 const c=context();c.scope.members.push({...c.scope.members[0],id:'M9'});c.scope.exceptions.push('M9')
 const r=sample(t,c);drain(r,NOW)
 assert.deepEqual(report(r).verified,['M2','M3']);assert.equal(r.provider.calls().length,2)
 for(const id of ['M1','M9'])assert.equal(r.provider.rows().find(m=>m.id===id).state,'active')
})
test('07 a late enrollment in the approved pair makes the old plan unsafe to dispatch',t=>{
 const r=sample(t);r.provider.add({...r.ctx.scope.members[0],id:'M9'});drain(r,NOW)
 const p=report(r)
 assert.deepEqual(p.unresolved,['M1']);assert.deepEqual(p.fixtureAudit.unplanned,['M9'])
 assert.equal(p.batches[0].reason,'PAIR_DRIFT');assert.equal(p.fixtureAudit.providerRequests,2)
})
test('08 new contact-campaign pair excluded from review is surfaced in independent audit',t=>{
 const r=sample(t);r.provider.add({...r.ctx.scope.members[0],contactId:'C2',id:'M9'});drain(r,NOW)
 const p=report(r);assert.equal(p.status,'PARTIAL');assert.deepEqual(p.fixtureAudit.unplanned,['M9'])
 assert.equal(p.verified.length,3);assert.equal(p.fixtureAudit.effects,3)
})
test('09 no B authorization, A still succeeds',t=>{
 const r=sample(t);r.provider.access('B',false);drain(r,NOW)
 assert.deepEqual(report(r).unresolved,['M2','M3'])
 assert.deepEqual(r.provider.calls().map(c=>c.owner),['A'])
})
test('10 wrong acting identity cannot substitute for B',t=>{
 const r=sample(t);r.provider.setActor('B','A');drain(r,NOW)
 assert.deepEqual(report(r).verified,['M1']);assert.equal(r.provider.calls().length,1)
})
test('11 ownership drift quarantines before writing',t=>{
 const r=sample(t);r.provider.transfer('P1','B');drain(r,NOW)
 assert.equal(report(r).batches[0].reason,'CAMPAIGN_DRIFT')
 assert.equal(r.provider.calls().filter(c=>c.owner==='A').length,0)
})
test('12 revalidation catches deal, account, version, membership and exception drift',t=>{
 for (const edit of [r=>r.ctx.current.won=false,r=>r.ctx.current.accountId='OTHER',
  r=>r.ctx.current.revision++,r=>r.ctx.scope.mappingVersion='M2',r=>r.ctx.scope.policyVersion='P2',
  r=>r.ctx.scope.members[0].state='completed',r=>r.ctx.scope.exceptions.push('M1'),
  r=>r.ctx.scope.links[0].evidence='domain_only',r=>r.revoked=true]){
   const r=sample(t);edit(r);drain(r,NOW)
   assert.equal(r.provider.calls().length,0);assert.equal(report(r).unresolved.length,3)
 }
})
test('13 ledger reopening blocks dispatch even with an old source snapshot',t=>{
 const r=sample(t)
 r.db.ingest({...r.ctx.signal,revision:8,previousWon:true,won:false},{...r.ctx.current,revision:8,won:false})
 drain(r,NOW);assert.equal(r.provider.calls().length,0)
})
test('14 review expires at its deadline and stays held',t=>{
 const r=sample(t);drain(r,r.plan.review.expires);assert.equal(r.provider.calls().length,0)
 assert.ok(report(r).batches.every(j=>j.reason==='REVALIDATION_FAILED'))
})
test('15 REST wire serialization checks shape, duplicates, malformed IDs and lengths',()=>{
 const id='a'.repeat(24),c='B'.repeat(24)
 assert.deepEqual(serializeStop(id,[c]),{method:'POST',path:'/business/campaigns/contacts/'+id+'/stop',body:{campaignIds:[c.toLowerCase()]}})
 for(const a of [[],[c,c.toLowerCase()],['P1'],Array.from({length:51},(_,i)=>i.toString(16).padStart(24,'0'))])
   assert.throws(()=>serializeStop(id,a))
 assert.throws(()=>serializeStop('C1',[id]))
})
test('16 fake provider rejects a mixed-owner batch before any effect',t=>{
 const r=sample(t)
 const a=r.plan.jobs[0]
 const response=r.provider.stop({...a,pairs:[...a.pairs,...r.plan.jobs[1].pairs]})
 assert.equal(response.code,'CAMPAIGN_NOT_FOUND')
 assert.equal(r.provider.rows().filter(m=>m.state==='stopped').length,0)
})
test('17 one removed campaign invalidates the whole simulated 50-ID call',t=>{
 const r=sample(t,wide());workOne(r,NOW,{fault:'REMOVED'})
 assert.equal(report(r).batches[0].reason,'INVALID_CAMPAIGN')
 assert.equal(r.provider.calls()[0].effects,0)
 assert.equal(r.provider.rows().filter(m=>m.state==='stopped').length,0)
})
test('18 structured 404 reasons remain distinct and neither verifies a known member',t=>{
 for(const [fault,reason] of [['NO_MATCH','NO_MATCH'],['REMOVED','INVALID_CAMPAIGN']]){
   const r=sample(t);workOne(r,NOW,{fault});drain(r,NOW)
   assert.equal(report(r).batches[0].reason,reason);assert.deepEqual(report(r).unresolved,['M1'])
 }
})
test('19 401 or 403 blocks sibling batches of that owner, preserving other owners',t=>{
 for(const fault of ['401','403']){
   const r=sample(t,wide());workOne(r,NOW,{fault});drain(r,NOW)
   assert.equal(r.provider.calls().filter(c=>c.owner==='A').length,1)
   assert.deepEqual(report(r).verified,['M2','M3'])
 }
})
test('20 422 is held without retry',t=>{
 const r=sample(t);workOne(r,NOW,{fault:'422'});drain(r,NOW+20000)
 assert.equal(report(r).batches[0].reason,'INVALID_REQUEST');assert.equal(r.provider.calls().length,3)
})
test('21 independent late dispatch remains visible after membership confirmation',t=>{
 const r=sample(t);r.provider.late('M3');drain(r,NOW)
 const v=report(r);assert.equal(v.status,'PARTIAL');assert.equal(v.verified.length,3);assert.deepEqual(v.fixtureAudit.late,['M3'])
})
