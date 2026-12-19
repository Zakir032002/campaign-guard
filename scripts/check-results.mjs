import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripVTControlCharacters} from 'node:util'

const [, ,file,minimum,label]=process.argv
const log=stripVTControlCharacters(readFileSync(file,'utf8'))
const counts=field=>[...log.matchAll(new RegExp('^(?:ℹ|#)\\s+'+field+'\\s+(\\d+)\\s*$','gmu'))].map(m=>Number(m[1]))
const tests=counts('tests')
const sum=tests.reduce((a,b)=>a+b,0)
assert.ok(tests.length>0&&sum>=Number(minimum),label+' missing tests or summaries')
assert.deepEqual(counts('pass'),tests,label+' has a non-passing test')
for(const field of ['fail','cancelled','skipped','todo']){
  assert.deepEqual(counts(field),tests.map(()=>0),label+' has missing or nonzero '+field+' counts')
}
if(label==='operator'){
  assert.match(log,/^(?:✔|ok \d+ -) Chromium filters and exports on desktop\/mobile/mu)
  assert.match(log,/^(?:✔|ok \d+ -) an accepted stop requires both sweeps/mu)
}
console.log(label+' verified '+sum+' tests with zero skips')
