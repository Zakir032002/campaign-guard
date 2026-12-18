import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,pilotView,roster,reviewed,markup} from '../src/report.ts'
import {pilot} from '../src/model.ts'
const sample=fixture()
const mutate=(fn,k='baseline')=>()=>{const v=structuredClone(sample[k]);fn(v);return pilotView(v)}
test('complete pilot retains both manual cases',()=>{
  const p=pilotView(sample.baseline)
  assert.deepEqual([p.verified,p.expected,p.manual,p.protected,p.attention],[3,3,2,3,true])
})
test('second sweep discovers a new alias without inflating reviewed count',()=>{
  const p=pilotView(sample.afterRecheck)
  assert.equal(p.expected,3)
  assert.equal(p.verified,3)
  assert.deepEqual(p.discoveries,['A/P1/C2/M9'])
  assert.deepEqual(p.late,['A/P1/S1'])
  assert.equal(p.coverage,'HELD')
})
test('approval isolates the affected membership',()=>{
  const p=pilotView(sample.pendingApproval)
  assert.equal(p.verified,2)
  assert.deepEqual(p.rows.filter(r=>r.reasons.length).map(r=>r.id),['M1'])
})
test('lost access preserves two unresolved targets and flags incomplete controls',()=>{
  const p=pilotView(sample.lostAccess)
  assert.equal(p.unresolved,2)
  assert.equal(p.protected,2)
  assert.ok(p.gaps.length)
})
test('no targets yields NO_TARGETS even with empty evidence',()=>{
  const v={...sample.baseline,expected:0,verified:[],details:[],manual:[],protectedUnchanged:[],
    reviewUnchanged:[],scopedEvidence:'NO_TARGETS'}
  assert.equal(pilot(v,[],{target:[],preserve:[],review:[]}).coverage,'NO_TARGETS')
})
test('unknown sources fail closed',()=>assert.throws(mutate(v=>{v.mode='LIVE'}),/BAD_SOURCE/))
test('duplicated and omitted targets are rejected',()=>{
  assert.throws(mutate(v=>v.verified.push('M1')),/BAD_DENOMINATOR/)
  assert.throws(mutate(v=>v.verified.pop()),/BAD_DENOMINATOR/)
})
test('overlapping verified and unresolved aliases are rejected',()=>{
  assert.throws(mutate(v=>v.unresolved.push('M2')),/BAD_DENOMINATOR/)
})
test('owner substitution or decision drift cannot be silently accepted',()=>{
  for(const key of ['owner','group'])assert.throws(mutate(v=>{v.details[0][key]='OTHER'}),/BAD_DETAIL/)
})
test('a hidden control change breaks the reported totals',()=>{
  assert.throws(mutate(v=>v.details[3].reasons.push('CONTROL_CHANGED')),/CONTRADICTORY_COUNTS/)
})
test('same approval cannot be omitted from pending set',()=>{
  assert.throws(mutate(v=>{v.pending=[]},'pendingApproval'),/BAD_PENDING/)
})
test('positive findings cannot be silently marked complete',()=>{
  assert.throws(mutate(v=>{v.scopedEvidence='COMPLETE'},'afterRecheck'),/CONTRADICTORY_COVERAGE/)
  assert.throws(mutate(v=>{v.needsAttention=false}),/CONTRADICTORY_COVERAGE/)
})
test('malformed observation time or negative request count cannot pass',()=>{
  for(const k of ['observedThrough','requests'])assert.throws(mutate(v=>{v[k]=-1}),/BAD_SOURCE/)
})
test('duplicate late IDs and invalid discovery keys are rejected',()=>{
  assert.throws(mutate(v=>v.lateSentRecords.push('A/P1/S1'),'afterRecheck'),/BAD_RECORD/)
  assert.throws(mutate(v=>v.unreviewed.push('bad')),/BAD_RECORD/)
})
test('wrong roster cannot inherit the original counts',()=>{
  assert.throws(()=>pilot(sample.baseline,roster().slice(1),reviewed),/BAD_ROSTER/)
})
test('allowlisted fields never copy arbitrary body or error fields',()=>{
  const r=mutate(v=>{v.details[0].body='SENSITIVE_CANARY';v.token='SENSITIVE_CANARY'})()
  assert.ok(!JSON.stringify(r).includes('SENSITIVE_CANARY'))
  assert.throws(mutate(v=>v.gaps.push('contact@example.com')),/BAD_GAP/)
})
test('report JSON cannot break out of the data element',()=>{
  const text='</script><script>testThrow()</script>'
  assert.ok(!markup({text}).includes(text))
})
