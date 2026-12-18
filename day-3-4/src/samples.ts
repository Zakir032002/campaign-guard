import { readFileSync } from 'node:fs'
import { parseScope } from './assemble.ts'
import type { Pilot } from './model.ts'
import { fromFlow, fromOpportunity } from './salesforce.ts'

const read = (name:string):unknown =>
  JSON.parse(readFileSync(new URL('../fixtures/' + name + '.json',import.meta.url),'utf8'))

export const pilot:Pilot = {
  identity:{workspaceId:'lab',orgId:'ORG1',opportunityId:'OP1',actorId:'READER1'},
  deliveryIds:['E6','E7','E7R','E7X','E8','E9','E10','E11','E12'],
  accounts:['ACME','OTHER'],completeStream:true,ttlMs:300_000,
  expectedOwners:[
    {owner:'A',campaignIds:['P1','O1','X1'],knownMemberIds:['M1','M4','M6','M8']},
    {owner:'B',campaignIds:['P2','E2'],knownMemberIds:['M2','M3','M5','M7']}
  ]
}
export const clock = () => Date.parse('2026-12-18T09:01:00.000Z')
export const baseline = () => ({
  signal:fromFlow(read('signal')),current:fromOpportunity(read('current')),scope:parseScope(read('scope'))
})

export function change(revision:number,deliveryId:string,previousWon:boolean,won:boolean) {
  const sample = baseline()
  return {...sample, signal:{...sample.signal,revision,deliveryId,previousWon,won},
    current:{...sample.current,revision,won}}
}

export function pairFault() {
  const sample = baseline()
  const owner = sample.scope.owners.find(row => row.owner === 'A')!
  owner.pages[0].members.push({...owner.pages[0].members.find(row => row.id === 'M1')!,id:'M9'})
  sample.scope.exceptions.push('M9')
  return sample
}
