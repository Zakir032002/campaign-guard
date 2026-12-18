// Offline orchestration. The command entry points bind this to the in-memory lab.
import type { Input, Membership, Port, QueueRow, Report, StopOutcome } from './contracts.ts'
import { classify, id, known, membershipPair, uniquePairs, validInput } from './policy.ts'
import { directPlan, snapshotPlan } from './plan.ts'
export { decide } from './decision.ts'

function empty(status:Report['status'], reason?:string):Report {
  return {status, proposed:[], verified:[], unresolved:[], protected:[], review:[], late:[],
    gaps:[], unintended:[], reasons:reason ? [reason] : [], pending:[], controlUnverified:[],
    controlChanged:[], controlObservedUnchanged:[], writes:[]}
}

const sorted = (values:string[]) => [...new Set(values)].sort()
const sameIdentity = (a:Membership,b:Membership) => a.id === b.id && a.owner === b.owner &&
  membershipPair(a) === membershipPair(b)
const pending = (q:QueueRow) => q.status === 'scheduled' || q.status === 'approval_required'

function outcome(reply:Awaited<ReturnType<Port['stop']>>):StopOutcome {
  if (!reply || typeof reply !== 'object') return 'INVALID_RESPONSE'
  switch (reply.status) {
    case 204: return Object.keys(reply).length === 1 ? 'ACCEPTED' : 'INVALID_RESPONSE'
    case 404:
      if (reply.code === 'CONTACT_NOT_IN_CAMPAIGN') return 'NO_MATCH'
      if (reply.code === 'CAMPAIGN_NOT_FOUND') return 'CAMPAIGN_NOT_FOUND'
      return 'INVALID_RESPONSE'
    case 401:
    case 403: return 'AUTHORIZATION'
    case 422: return 'INVALID_BATCH'
    case 429: return 'THROTTLED'
    case 500:
    case 502:
    case 503:
    case 504: return 'UNCERTAIN'
    default: return 'INVALID_RESPONSE'
  }
}

type OwnerRead = {owner:string, members:Membership[], queue:QueueRow[], complete:boolean, accepted:Set<string>}

async function execute(x:Input, port:Port, planFor:typeof directPlan, superseded:()=>boolean):Promise<Report> {
  if (!x.event.won || x.event.previousWon) return empty('NOOP','NO_WIN_TRANSITION')
  if (!x.contacts.some(c => c.match === 'confirmed' && c.accountId === x.event.accountId))
    return empty('BLOCKED','NO_CONFIRMED_CONTACTS')
  if (!x.policy.some(p => p.approved && p.purpose === 'prospecting'))
    return empty('BLOCKED','NO_APPROVED_CAMPAIGNS')
  if (superseded()) return empty('BLOCKED','STALE_REVISION')

  const r = empty('PREVIEW')
  const baseline = new Map(x.baseline.map(m => [m.id, m]))
  const groupOf = new Map(x.baseline.map(m => [m.id, classify(m,x)]))
  for (const [member, group] of groupOf) r[group === 'target' ? 'proposed' : group].push(member)
  for (const key of ['proposed','protected','review'] as const) r[key].sort()
  if (x.mode === 'preview') return r

  function gap(owner:string, reason:string) {
    r.gaps.push(owner)
    r.reasons.push(reason + '_' + owner)
  }

  const reads:OwnerRead[] = []
  const conflictingMembers = new Set<string>()
  for (const owner of [...x.owners].sort()) {
    const approved = x.policy.filter(p => p.owner === owner && p.approved &&
      p.purpose === 'prospecting').map(p => p.id)
    const accepted = new Set<string>()
    try {
      const inventory = await port.inventory(owner)
      if (inventory?.status !== 200) {
        gap(owner,'INVENTORY_UNAVAILABLE')
      } else if (!Array.isArray(inventory.campaigns) ||
          ![...inventory.campaigns].every(p => p && id(p.id) && p.owner === owner) ||
          new Set(inventory.campaigns.map(p => p.id)).size !== inventory.campaigns.length ||
          ('complete' in inventory && inventory.complete !== true)) {
        gap(owner,'INVALID_INVENTORY')
      } else {
        const available = new Set(inventory.campaigns.map(p => p.id))
        if (approved.some(campaignId => !available.has(campaignId))) gap(owner,'MISSING_CAMPAIGN')
        for (const batch of planFor(x,available).filter(b => b.owner === owner)) {
          const {campaignIds} = batch
          if (superseded()) {
            gap(owner,'STALE_REVISION')
            break
          }
          let result:StopOutcome = 'UNCERTAIN'
          try {
            result = outcome(await port.stop(owner,batch.contactId,[...campaignIds]))
          } catch {
            // A thrown write is uncertain. Keep its attempt and inspect independently.
          }
          r.writes.push({...batch,campaignIds,outcome:result})
          if (result === 'ACCEPTED') {
            for (const campaignId of campaignIds) accepted.add(membershipPair({contactId:batch.contactId,campaignId}))
          } else if (result === 'NO_MATCH') {
            r.reasons.push('NO_MATCH_' + owner)
          } else {
            gap(owner,result)
            accepted.clear()
            break
          }
        }
      }
    } catch {
      gap(owner,'PROVIDER_EXCEPTION')
      accepted.clear()
    }

    try {
      const read = await port.inspect(owner)
      if (read?.status !== 200) {
        gap(owner,'UNREADABLE')
        continue
      }
      const memberRows = Array.isArray(read.members) ? read.members : []
      const queueRows = Array.isArray(read.queue) ? read.queue : []
      const wellFormed = memberRows === read.members && queueRows === read.queue
      if (!wellFormed) gap(owner,'INVALID_READ')
      const members = memberRows.filter(m => {
        const prev = baseline.get(m?.id)
        if (prev && !sameIdentity(prev,m)) {
          conflictingMembers.add(m.id)
          return false
        }
        return known(m,x) && m.owner === owner
      })
      const ids = new Set(members.map(m => m.id))
      const queue = queueRows.filter(q => q && id(q.id) && q.owner === owner && id(q.memberId) &&
        ['scheduled','approval_required','sent_after_win','cancelled'].includes(q.status) &&
        (ids.has(q.memberId) || baseline.get(q.memberId)?.owner === owner))
      const missing = x.baseline.some(m => m.owner === owner && !ids.has(m.id))
      const complete = wellFormed && read.complete === true && members.length === memberRows.length &&
        ids.size === members.length && uniquePairs(members) && queue.length === queueRows.length &&
        new Set(queue.map(q => q.id)).size === queue.length && !missing
      if (missing) gap(owner,'MISSING_MEMBERSHIP')
      if (!complete) gap(owner,'INCOMPLETE_READ')
      reads.push({owner,members,queue,complete,accepted})
    } catch {
      gap(owner,'PROVIDER_EXCEPTION')
    }
  }

  const memberOwners = new Map<string, OwnerRead>()
  const queueOwners = new Map<string, OwnerRead>()
  for (const read of reads) {
    if (read.members.some(m => conflictingMembers.has(m.id))) {
      read.complete = false
      gap(read.owner,'CONFLICTING_READ')
    }
    for (const [rows, owners] of [[read.members, memberOwners], [read.queue, queueOwners]] as const) {
      for (const {id:alias} of rows) {
        const other = owners.get(alias)
        if (other && other !== read) {
          other.complete = read.complete = false
          gap(other.owner,'CONFLICTING_READ')
          gap(read.owner,'CONFLICTING_READ')
        }
        owners.set(alias,read)
      }
    }
  }

  for (const {members,queue,complete,accepted} of reads) {
    for (const member of members) {
      const prev = baseline.get(member.id)
      // A new observed active or stopped enrollment expands the known scope in this lab.
      const group = groupOf.get(member.id) ?? classify(
        member.state === 'completed' ? member : {...member,state:'active'},x)
      if (!prev) r[group === 'target' ? 'proposed' : group].push(member.id)
      if (group === 'target') {
        if (complete && member.state === 'stopped' && accepted.has(membershipPair(member)) &&
            !queue.some(q => q.memberId === member.id && pending(q))) r.verified.push(member.id)
      } else if (prev && prev.state !== member.state) {
        r.controlChanged.push(member.id)
        if (member.state === 'stopped') r.unintended.push(member.id)
      } else if (complete && prev) {
        r.controlObservedUnchanged.push(member.id)
      }
    }
  }
  for (const {queue} of reads) {
    for (const row of queue) {
      if (!r.proposed.includes(row.memberId)) continue
      if (pending(row)) r.pending.push(row.id)
      if (row.status === 'sent_after_win') r.late.push(row.id)
    }
  }

  // Conflicting new IDs remain unresolved when any observation puts them in scope.
  r.protected = r.protected.filter(m => !r.proposed.includes(m) && !r.review.includes(m))
  r.review = r.review.filter(m => !r.proposed.includes(m))
  r.controlObservedUnchanged = r.controlObservedUnchanged.filter(m => !r.controlChanged.includes(m))
  r.controlUnverified = [...r.protected,...r.review].filter(m => !r.controlObservedUnchanged.includes(m))
  r.unresolved = r.proposed.filter(m => !r.verified.includes(m))
  if (!r.proposed.length) r.reasons.push('ZERO_OBSERVED_TARGETS')
  if (r.unresolved.length) r.reasons.push('UNVERIFIED_TARGET')
  if (r.late.length) r.reasons.push('LATE_DISPATCH')
  if (r.controlChanged.length) r.reasons.push('CONTROL_CHANGED')
  if (r.unintended.length) r.reasons.push('UNINTENDED_STOP')
  for (const key of ['proposed','verified','unresolved','protected','review','gaps','late',
    'unintended','reasons','pending','controlObservedUnchanged','controlUnverified','controlChanged'] as const)
    r[key] = sorted(r[key])
  r.status = r.controlChanged.length ? 'UNSAFE' :
    r.unresolved.length || r.gaps.length || r.late.length || r.controlUnverified.length ? 'PARTIAL' : 'VERIFIED_SCOPE'
  return r
}

type EventRecord = {fingerprint:string, result:Promise<Report>}
type Opportunity = {revision:number, events:Map<number,EventRecord>, tail:Promise<unknown>}

function canonicalInput(x:Input):Input {
  const {workspaceId, opportunityId, accountId, revision, previousWon, won} = x.event
  const compare = (a:{id:string}, b:{id:string}) => a.id < b.id ? -1 : Number(a.id > b.id)
  return {
    mode:x.mode, event:{workspaceId,opportunityId,accountId,revision,previousWon,won},
    owners:[...x.owners].sort(),
    contacts:x.contacts.map(({id,accountId,match}) => ({id,accountId,match})).sort(compare),
    policy:x.policy.map(({id,owner,approved,purpose}) => ({id,owner,approved,purpose})).sort(compare),
    baseline:x.baseline.map(({id,owner,campaignId,contactId,state}) =>
      ({id,owner,campaignId,contactId,state})).sort(compare)
  }
}

export function createSession() {
  const opportunities = new Map<string, Opportunity>()
  return {
    async runScenario(input:Input, port:Port):Promise<Report> {
      if (!validInput(input)) return empty('BLOCKED','INVALID_INPUT')
      const x = canonicalInput(input)
      if (x.mode === 'preview') return execute(x,port,directPlan,() => false)
      const {workspaceId,opportunityId,revision} = x.event
      const key = workspaceId + '/' + opportunityId
      let opportunity = opportunities.get(key)
      if (!opportunity) {
        opportunity = {revision,events:new Map(),tail:Promise.resolve()}
        opportunities.set(key,opportunity)
      }
      const fingerprint = JSON.stringify(x)
      const recorded = opportunity.events.get(revision)
      if (recorded) {
        if (recorded.fingerprint !== fingerprint) return empty('BLOCKED','CONFLICTING_REVISION')
        return structuredClone(await recorded.result)
      }
      if (revision < opportunity.revision) return empty('BLOCKED','STALE_REVISION')
      opportunity.revision = revision
      const stream = opportunity
      const result = stream.tail.then(() => execute(x,port,directPlan,() => revision < stream.revision))
        .catch(() => empty('PARTIAL','EXECUTION_UNCERTAIN'))
      stream.events.set(revision,{fingerprint,result})
      stream.tail = result
      return structuredClone(await result)
    }
  }
}

const sessions = new WeakMap<Port,ReturnType<typeof createSession>>()

export function runScenario(input:Input, port:Port):Promise<Report> {
  if (!validInput(input)) return Promise.resolve(empty('BLOCKED','INVALID_INPUT'))
  let session = sessions.get(port)
  if (!session) {
    session = createSession()
    sessions.set(port,session)
  }
  return session.runScenario(input,port)
}

export function runSnapshotComparison(input:Input, port:Port):Promise<Report> {
  if (!validInput(input)) return Promise.resolve(empty('BLOCKED','INVALID_INPUT'))
  return execute(canonicalInput(input),port,snapshotPlan,() => false)
}
