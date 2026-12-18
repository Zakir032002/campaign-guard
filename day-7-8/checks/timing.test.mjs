import test from 'node:test'
import assert from 'node:assert/strict'
import {timing,pick} from '../src/scheduler.ts'
import {budget} from '../src/budget.ts'
import {task,NOW as n} from '../lab/scenario.ts'
const job={owner:'A',contact:'C1',pairs:[{campaign:'P1'},{campaign:'P4'}]}
const h={owner:'A',contact:'C1',campaign:'P1',observed:n-50,due:n+40000,status:'scheduled',run:'r'}
const facts=rows=>timing(job,'r',rows,n,n)
test('earliest trusted step in any campaign drives the immutable batch',()=>{
  const rows=[h,{...h,campaign:'P4',due:n+4000},{...h,due:n-5}]
  assert.deepEqual(facts(rows),{due:n-5,unknown:false,sortAt:n-5})
  assert.equal(job.pairs.length,2)
})
test('wrong run, wrong pair, old and future hints cannot invent a deadline',()=>{
  const hints=[{run:'x'},{owner:'B'},{contact:'C9'},{campaign:'P5'},{observed:n-30001},{observed:n+1}]
  assert.deepEqual(facts(hints.map(f=>({...h,...f}))),{due:null,unknown:true,sortAt:n+15000})
})
test('an approval and a distant send keep observed and synthetic timestamps distinct',()=>{
  const result=facts([h,{...h,campaign:'P4',status:'approval_required',due:null}])
  assert.deepEqual(result,{due:n+40000,unknown:true,sortAt:n+15000})
  const b=budget()
  try{
    const first=pick([task('far','B',20000),task('partial','A',0,result)],b,n)
    assert.equal(first.chosen.id,'partial')
    assert.equal(first.chosen.due,n+40000)
  }finally{b.close()}
})
test('an unknown second campaign never delays a known imminent send',()=>{
  assert.deepEqual(facts([{...h,due:n+1}]),{due:n+1,unknown:true,sortAt:n+1})
})
