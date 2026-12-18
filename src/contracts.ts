// Normalized, synthetic interfaces. Use import type when running TypeScript directly in Node 24.
export type Membership = {id:string,owner:string,contactId:string,campaignId:string,state:'active'|'stopped'|'completed'}
export type Campaign = {id:string,owner:string}
export type Input = {
  mode:'simulate'|'preview',
  event:{workspaceId:string,accountId:string,opportunityId:string,revision:number,previousWon:boolean,won:boolean},
  owners:string[],
  contacts:{id:string,accountId:string|null,match:'confirmed'|'ambiguous'}[],
  policy:(Campaign & {purpose:'prospecting'|'onboarding'|'expansion'|'mixed',approved:boolean})[],
  baseline:Membership[]
}
export type QueueRow = {id:string,memberId:string,owner:string,status:'scheduled'|'approval_required'|'sent_after_win'|'cancelled'}
export type Failed = {status:401|403|404|422|429|500|502|503|504,code:string}
export type Port = {
  inventory(owner:string):Promise<Failed|{status:200,campaigns:Campaign[]}>,
  stop(owner:string,contactId:string,campaignIds:string[]):Promise<Failed|{status:204}>,
  inspect(owner:string):Promise<Failed|{status:200,complete:boolean,members:Membership[],queue:QueueRow[]}>
}
export type Batch = {owner:string,contactId:string,campaignIds:string[]}
export type StopOutcome = 'ACCEPTED'|'NO_MATCH'|'CAMPAIGN_NOT_FOUND'|'AUTHORIZATION'|
  'INVALID_BATCH'|'THROTTLED'|'UNCERTAIN'|'INVALID_RESPONSE'
export type Report = {
  status:'NOOP'|'BLOCKED'|'PREVIEW'|'VERIFIED_SCOPE'|'PARTIAL'|'UNSAFE',
  proposed:string[],verified:string[],unresolved:string[],protected:string[],review:string[],
  late:string[],gaps:string[],unintended:string[],reasons:string[],
  pending:string[],controlUnverified:string[],controlChanged:string[],controlObservedUnchanged:string[],
  writes:(Batch & {outcome:StopOutcome})[]
}
export type Trial = {ref:string|null,valid:boolean,effect:'PASS'|'FAIL'|'UNKNOWN',reporting:'PASS'|'FAIL'|'UNKNOWN'}
export type Evidence = {
  source:'UNTESTED'|'SIMULATED'|'AUTHORIZED_NATIVE',
  reviewed:boolean,isolated:boolean,healthy:Trial,outage:Trial & {nativeLossProven:boolean}
}
export type Verdict = 'UNKNOWN'|'BUILD'|'NARROW'|'STOP'
