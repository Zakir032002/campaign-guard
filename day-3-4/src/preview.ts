import type { Verdict } from '../../src/contracts.ts'
import type { assemble } from './assemble.ts'
import { digest } from './model.ts'
import type { Current, Link, Member, Reader, Signal } from './model.ts'
import { semanticFingerprint } from './ledger.ts'

type Decision = 'STOP_CANDIDATE'|'PRESERVE'|'REVIEW'
type Reason = 'TERMINAL'|'EXPLICIT_EXCEPTION'|'CAMPAIGN_MISMATCH'|'PROTECTED_PURPOSE'|
  'UNAPPROVED_CAMPAIGN'|'OWNER_GAP'|'MISSING_IDENTITY'|'AMBIGUOUS_IDENTITY'|
  'UNCONFIRMED_IDENTITY'|'EXPIRED_IDENTITY'|'MERGED_IDENTITY'|
  'OTHER_ACCOUNT'|'ACCOUNT_AND_POLICY_MATCH'|'PAIR_CONFLICT'
type Classified = Member & {decision:Decision,reason:Reason}

type Assembled = ReturnType<typeof assemble>
export type Preview = ReturnType<typeof preview>

function counts(rows:Classified[]) {
  return {
    observed:rows.length, people:new Set(rows.map(m => m.contactId)).size,
    candidates:rows.filter(m => m.decision === 'STOP_CANDIDATE').length,
    candidatePeople:new Set(rows.filter(m => m.decision === 'STOP_CANDIDATE').map(m => m.contactId)).size,
    preserved:rows.filter(m => m.decision === 'PRESERVE').length,
    review:rows.filter(m => m.decision === 'REVIEW').length
  }
}

function indexLinks(links:Link[], key:'contactId'|'salesforceId') {
  const result = new Map<string,Link[]>()
  for (const link of links) {
    const group = result.get(link[key]) ?? []
    group.push(link)
    result.set(link[key],group)
  }
  return result
}

export function preview(data:Assembled, signal:Signal, current:Current, source:Reader['source'], verdict:Verdict) {
  const {scope,observedBy,contentHash} = data
  const byFuse = indexLinks(scope.links,'contactId')
  const bySalesforce = indexLinks(scope.links,'salesforceId')
  const campaigns = new Map(scope.campaigns.map(c => [c.id,c]))
  const coverage = new Map(scope.coverage.map(c => [c.owner,c]))
  const exceptions = new Set(scope.exceptions)

  function classify(row:Member):Classified {
    const set = (decision:Decision,reason:Reason):Classified => ({
      id:row.id,owner:row.owner,campaignId:row.campaignId,contactId:row.contactId,state:row.state,decision,reason
    })
    if (row.state !== 'active') return set('PRESERVE','TERMINAL')
    if (exceptions.has(row.id)) return set('PRESERVE','EXPLICIT_EXCEPTION')
    const campaign = campaigns.get(row.campaignId)
    const owner = coverage.get(row.owner)
    if (!campaign || campaign.owner !== row.owner || observedBy.get(row.id) !== row.owner ||
        !owner?.expectedCampaigns.includes(row.campaignId)) return set('REVIEW','CAMPAIGN_MISMATCH')
    if (campaign.purpose === 'onboarding' || campaign.purpose === 'expansion')
      return set('PRESERVE','PROTECTED_PURPOSE')
    if (campaign.purpose !== 'prospecting' || !campaign.approved) return set('REVIEW','UNAPPROVED_CAMPAIGN')
    const links = byFuse.get(row.contactId)
    if (!links?.length) return set('REVIEW','MISSING_IDENTITY')
    const [link] = links
    if (links.length !== 1 || bySalesforce.get(link.salesforceId)!.length !== 1)
      return set('REVIEW','AMBIGUOUS_IDENTITY')
    if (link.status === 'merged') return set('REVIEW','MERGED_IDENTITY')
    if (link.status === 'expired') return set('REVIEW','EXPIRED_IDENTITY')
    if (link.authority !== 'manual' || link.accountId === null) return set('REVIEW','UNCONFIRMED_IDENTITY')
    if (link.accountId !== signal.accountId) return set('PRESERVE','OTHER_ACCOUNT')
    if (owner.gaps.length) return set('REVIEW','OWNER_GAP')
    return set('STOP_CANDIDATE','ACCOUNT_AND_POLICY_MATCH')
  }

  const rows = scope.members.map(classify)
  const pair = (row:Member) => [scope.workspaceId,row.owner,row.campaignId,row.contactId].join('/')
  const unsafePairs = new Set(rows.filter(r => r.state === 'active' && r.decision !== 'STOP_CANDIDATE').map(pair))
  for (const row of rows) {
    if (row.decision === 'STOP_CANDIDATE' && unsafePairs.has(pair(row))) {
      row.decision = 'REVIEW'
      row.reason = 'PAIR_CONFLICT'
    }
  }
  const owners = scope.coverage.map(owner => ({
    ...owner, ...counts(rows.filter(r => observedBy.get(r.id) === owner.owner))
  }))
  return {
    source,writeAllowed:false as const,mode:verdict === 'NARROW' ? 'EXCEPTIONS_ONLY' : 'PREVIEW_ONLY',
    workspaceId:scope.workspaceId, orgId:scope.orgId, opportunityId:current.opportunityId, revision:signal.revision,
    accountId:scope.accountId, observedAt:scope.observedAt, currentModstamp:current.modstamp,
    mappingVersion:scope.mappingVersion,policyVersion:scope.policyVersion,
    fingerprint:digest({event:semanticFingerprint(signal),current,contentHash,source,verdict}),
    rows:rows.map(row => verdict === 'NARROW' && row.decision === 'STOP_CANDIDATE'
      ? {...row,decision:'RECOMMENDATION' as const} : row),
    candidates:rows.filter(r => r.decision === 'STOP_CANDIDATE').map(r => r.id),
    preserved:rows.filter(r => r.decision === 'PRESERVE').map(r => r.id),
    review:rows.filter(r => r.decision === 'REVIEW').map(r => r.id),
    totals:counts(rows),owners,
    coverageStatus:rows.length === 0 ? 'NO_OBSERVED_ROWS' :
      owners.some(o => o.gaps.length) ? 'INCOMPLETE' : 'COMPLETE_FOR_EXPECTED_SCOPE',
    coverageGaps:owners.filter(o => o.gaps.length).map(o => o.owner)
  }
}
