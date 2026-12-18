import { EvidenceError, evidenceAlias, exact, oneOf } from './evidence-format.ts'

export const sources = {
  F1:'https://docs.fuseai.com/api-reference/exclusions/exclude-a-lists-people-or-companies-from-campaign-enrolment',
  F2:'https://docs.fuseai.com/api-reference/campaigns/stop-a-contact-across-campaigns',
  F3:'https://docs.fuseai.com/mcp/tool-reference',
  F4:'https://fuseai.com/help/articles/monitor-and-manage-automations',
  F5:'https://docs.fuseai.com/api-reference/campaigns/list-the-token-owners-campaigns-with-headline-analytics',
  F6:'https://docs.fuseai.com/api-reference/campaigns/the-campaigns-leads-with-their-per-step-state',
  F7:'https://docs.fuseai.com/api-reference/scheduled-sends/the-campaigns-send-queue-by-status',
  F8:'https://docs.fuseai.com/concepts/rate-limits',
  F9:'https://docs.fuseai.com/api-reference/account/get-the-token-owners-identity',
  S1:'https://trailhead.salesforce.com/content/learn/modules/record-triggered-flows/build-a-record-triggered-flow'
} as const

type Source = keyof typeof sources
const questions = [
  ['won_trigger','Does a native rule observe the Salesforce opportunity transition?',
    'Observe the actual trigger key, transition payload and correlated run.',['S1']],
  ['account_contacts','Can the rule resolve confirmed contacts of the same account?',
    'Trace account and contact identity from the trigger to each action.',['F3']],
  ['campaign_filter','Can it select reviewed prospecting and preserve onboarding and expansion?',
    'Observe filter inputs and the resulting campaign and membership IDs in the test rule.',['F3']],
  ['existing_stop','Can the rule stop an existing enrollment?',
    'Observe the native action and read back membership and pending steps independently.',['F1','F2','F3']],
  ['automation_identity','Which identity executes the rule?',
    'Confirm the creator, runtime actor and permissions on the test run.',['F4','F9']],
  ['cross_owner_action','Can that identity stop existing steps across two owners?',
    'Observe a native run and independently verify both owners. ALL_MEMBERS visibility alone is insufficient.',['F2','F3','F4']],
  ['rest_ownership','What can another token owner list and stop?',
    'Observe actor and owner-scoped inventory in an approved test workspace.',['F2','F5','F8','F9']],
  ['partial_failure_reporting','Can the ordinary operator see unresolved contacts and owner gaps?',
    'Prove a native access loss and inspect execution, fan-out, retries and operator-visible results.',['F3','F4']],
  ['independent_readback','Can a separate reviewer verify the membership and queue?',
    'Check all membership and queue pages and join by the observed identifiers.',['F6','F7']]
] as const

type Key = typeof questions[number][0]
export type Capability = {
  key:Key
  publicState:'DOCUMENTED'|'UNKNOWN'
  publicRef:Source|null
  workspaceState:'OBSERVED'|'CONTRADICTED'|'UNKNOWN'
  workspaceRef:string|null
  missingCheck:string
}

export const briefClaims = [
  {refs:['F1'], text:'The brief describes enrollment exclusions as an enrollment-time control. Existing enrollments can still receive steps.'},
  {refs:['F2','F3'], text:'The brief describes stopping one contact across campaigns and a separate MCP write action. Neither establishes an end-to-end native workflow.'},
  {refs:['F2','F5','F9'], text:'The brief describes REST as token-owner scoped, using the acting identity, batches of 1–50 owned campaign IDs and distinct campaign-not-found and no-membership outcomes.'},
  {refs:['F4'], text:'The brief attributes native automation execution to the creator identity. Actual cross-owner authority remains unknown.'},
  {refs:['F3','F4','S1'], text:'Team visibility, an individual MCP action and a Salesforce-triggered native graph are separate. Salesforce Flow alone does not prove a Fuse trigger.'},
  {refs:['F6','F7'], text:'The brief distinguishes enrollment IDs from contact IDs and scheduled or approval-pending steps from historical rows. A historical row alone cannot establish delivery.'},
  {refs:['F8'], text:'The brief describes a shared per-user campaign quota of 30 requests per minute and 1,000 per day, distinct from MCP limits.'}
] as const

export const operatorQuestion =
  'When a Salesforce opportunity closes, can one native rule stop existing prospecting across two owners, preserve onboarding, and identify the contacts still exposed if one owner loses access?'

export function inventory(raw:unknown = []) {
  if (!Array.isArray(raw)) throw new EvidenceError()
  const imported = new Map<Key,Omit<Capability,'missingCheck'>>()
  for (const item of raw) {
    if (!exact(item,['key','publicState','publicRef','workspaceState','workspaceRef']))
      throw new EvidenceError()
    const question = questions.find(([key]) => key === item.key)
    if (!question || imported.has(question[0]) ||
        !oneOf(item.publicState,['DOCUMENTED','UNKNOWN'] as const) ||
        !oneOf(item.workspaceState,['OBSERVED','CONTRADICTED','UNKNOWN'] as const))
      throw new EvidenceError()
    const [key,,,refs] = question
    const publicRef = refs.find(ref => ref === item.publicRef)
    if (item.publicState === 'DOCUMENTED' ? !publicRef : item.publicRef !== null)
      throw new EvidenceError()
    if (item.workspaceState === 'UNKNOWN' ? item.workspaceRef !== null :
        !(evidenceAlias(item.workspaceRef) && item.workspaceRef.startsWith('T-'))) throw new EvidenceError()
    imported.set(key,{key, publicState:item.publicState, publicRef:publicRef ?? null,
      workspaceState:item.workspaceState, workspaceRef:item.workspaceRef as string|null})
  }
  const rows:Capability[] = questions.map(([key,,missingCheck]) => {
    const supplied = imported.get(key)
    return {...(supplied ?? {key, publicState:'UNKNOWN',publicRef:null,
      workspaceState:'UNKNOWN',workspaceRef:null}),missingCheck}
  })
  return {
    source:imported.size ? 'REVIEWED_INVENTORY_INPUT' : 'ASSIGNMENT_BRIEF_UNVERIFIED',
    publicAccess:'PROXY_DENIED_DURING_PROJECT_CHECK',
    nativeAccess:'NO_AUTHORIZED_CONNECTOR_AVAILABLE_DURING_PROJECT_CHECK',
    inventory:rows.map((row,index) => ({...row,question:questions[index][1],referenceAliases:questions[index][3]})),
    briefClaims, sources, decisionCheck:operatorQuestion
  }
}
