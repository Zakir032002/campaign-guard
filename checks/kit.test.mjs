import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,lab,unknown} from '../lab/fake-fuse.mjs'
test('fixtures start clean and have no native claim',()=>{
  assert.equal(fixture().baseline.length,8)
  assert.equal(unknown().source,'UNTESTED')
})
test('mixed ownership is atomic, with a different code from no match',async()=>{
  const {port,truth}=lab()
  assert.deepEqual(await port.stop('A','C1',['P1','P2']),{status:404,code:'CAMPAIGN_NOT_FOUND'})
  assert.deepEqual(await port.stop('A','C2',['P1']),{status:404,code:'CONTACT_NOT_IN_CAMPAIGN'})
  assert.deepEqual(truth(),fixture().baseline)
})
test('invalid batches are rejected',async()=>{
  for(const ids of [[],['P1','P1'],Array.from({length:51},(_,i)=>String(i))]){
    assert.equal((await lab().port.stop('A','C1',ids)).status,422)
  }
})
test('repeat stops preserve neighbors and do not recall a dispatch',async()=>{
  const {port,truth}=lab(fixture(),{late:['M1']})
  for(let i=0;i<2;i++)assert.equal((await port.stop('A','C1',['P1'])).status,204)
  assert.deepEqual(truth().filter(m=>m.state==='stopped').map(m=>m.id),['M1'])
  assert.equal((await port.inspect('A')).queue[0].status,'sent_after_win')
})
test('the outage and missing read controls are independent',async()=>{
  const {port}=lab(fixture(),{offline:['B'],blind:['A']})
  assert.equal((await port.inventory('B')).status,401)
  assert.equal((await port.inventory('A')).status,200)
  assert.equal((await port.inspect('A')).status,403)
})
