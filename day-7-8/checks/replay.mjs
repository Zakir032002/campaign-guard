import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {day7,day8} from '../lab/scenario.ts'
const expected=JSON.parse(readFileSync(new URL('../examples/offline-demo.json',import.meta.url),'utf8'))
assert.deepEqual({day7:day7(),day8:day8()},expected)
console.log('PASS | Deterministic Day 7 and Day 8 replay')
