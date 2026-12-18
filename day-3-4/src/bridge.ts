import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Input } from '../../src/contracts.ts'
import { assemble } from './assemble.ts'
import { priorEvent } from './salesforce.ts'
import { baseline,pilot } from './samples.ts'

export function compareParent() {
  let parent:Input
  try {
    parent = JSON.parse(readFileSync(new URL('../../fixtures/two-owners.json',import.meta.url),'utf8')) as Input
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return 'PARENT_FIXTURE_MISSING'
    throw error
  }
  const {signal,scope} = baseline()
  const normalized = assemble(scope,pilot,'ACME').scope
  const sort = <T extends {id:string}>(rows:T[]) => [...rows].sort((a,b) => a.id.localeCompare(b.id))
  assert.deepEqual(priorEvent(signal),parent.event)
  assert.deepEqual(normalized.coverage.map(c => c.owner),[...parent.owners].sort())
  assert.deepEqual(sort(normalized.links.map(link => ({id:link.contactId,accountId:link.accountId,
    match:link.authority === 'manual' && link.status === 'current' ? 'confirmed' : 'ambiguous'}))),
    sort(parent.contacts))
  assert.deepEqual(sort(normalized.campaigns),sort(parent.policy))
  assert.deepEqual(sort(normalized.members),sort(parent.baseline))
  return 'PARENT_FIXTURE_MATCHED'
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify({source:'SIMULATED',status:compareParent(),writeAllowed:false}))
  } catch {
    console.error('Parent fixture comparison failed.')
    process.exitCode = 1
  }
}
