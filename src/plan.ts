import type { Batch, Input } from './contracts.ts'
import { classify, validInput } from './policy.ts'

export function directPlan(input:Input, available?:ReadonlySet<string>):Batch[] {
  return buildPlan(input, false, available)
}

// A comparison only. Missing snapshot memberships remove otherwise eligible requests.
export function snapshotPlan(input:Input, available?:ReadonlySet<string>):Batch[] {
  return buildPlan(input, true, available)
}

function buildPlan(input:Input, snapshotOnly:boolean, available?:ReadonlySet<string>):Batch[] {
  if (!validInput(input) || !input.event.won || input.event.previousWon) return []
  const people = input.contacts.filter(c => c.match === 'confirmed' &&
    c.accountId === input.event.accountId).map(c => c.id).sort()
  const targets = snapshotOnly ? input.baseline.filter(m => classify(m, input) === 'target') : []
  const plan:Batch[] = []
  for (const owner of [...input.owners].sort()) {
    const campaigns = input.policy.filter(p => p.owner === owner && p.approved &&
      p.purpose === 'prospecting' && (!available || available.has(p.id))).map(p => p.id).sort()
    for (const contactId of people) {
      const ids = snapshotOnly ? campaigns.filter(campaignId =>
        targets.some(m => m.contactId === contactId && m.campaignId === campaignId)) : campaigns
      for (let offset = 0; offset < ids.length; offset += 50) {
        plan.push({owner, contactId, campaignIds:ids.slice(offset, offset + 50)})
      }
    }
  }
  return plan
}
