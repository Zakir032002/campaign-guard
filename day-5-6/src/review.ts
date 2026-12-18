import { exact } from '../../day-3-4/src/model.ts'
import { approvalBinding, buildJobs, demand, labAlias, labDigest, runKey, validatePlan } from './operations.ts'
import type { Approval, Plan, Review } from './operations.ts'
import type { Queue } from './outbox.ts'
import { parentView } from './parent.ts'
import type { ParentSource } from './parent.ts'

export const REVIEW_WINDOW = 120_000

// A separately invoked operator action. The actor and session come from the
// isolated command configuration, never from the request body or preview.
export async function approve(parent:ParentSource, queue:Queue, reviewer:unknown, request:unknown,
  faultAfterFirst = false) {
  demand(reviewer === 'LAB_REVIEWER','REVIEWER_NOT_AUTHORIZED')
  demand(exact(request,['action','reference','digest','members']) && request.action === 'SIMULATED_STOP' &&
    labAlias(request.reference) && labDigest(request.digest) && Array.isArray(request.members) &&
    [...request.members].every(labAlias) && new Set(request.members).size === request.members.length,'INVALID_REVIEW')
  const {fresh,scope,now} = await parentView(parent)
  const targets = [...fresh.candidates].sort()
  demand(request.digest === fresh.fingerprint,'REVIEW_DRIFT')
  demand(targets.length > 0 &&
    JSON.stringify([...request.members].sort()) === JSON.stringify(targets),'REVIEW_SET_MISMATCH')
  const a:Approval = {reference:request.reference,reviewer,action:'SIMULATED_STOP',
    workspace:fresh.workspaceId,org:fresh.orgId,opportunity:fresh.opportunityId,
    account:fresh.accountId,grantedAt:now}
  const run = runKey(a,fresh.revision)
  const prior = queue.plan(run)
  // Redelivery preserves the first expiry and reference. Different scope must
  // form a conflict rather than supersede with a second set of jobs.
  if (prior?.approval && prior.review.fingerprint === fresh.fingerprint &&
      JSON.stringify(prior.targets) === JSON.stringify(targets)) {
    return {receipt:queue.enqueue(prior,parent.clock),plan:prior}
  }
  const review:Review = {kind:'LAB_REVIEW',fingerprint:fresh.fingerprint,members:targets,expires:now+REVIEW_WINDOW}
  const binding = approvalBinding(run,review,a)
  const plan:Plan = {run,binding,review,approval:a,jobs:buildJobs(run,binding,targets,scope.members),
    targets,baseline:scope.members,protected:fresh.preserved,manual:fresh.review,observed:fresh.rows.map(m => m.id),revision:fresh.revision}
  validatePlan(plan)
  return {receipt:queue.enqueue(plan,parent.clock,faultAfterFirst),plan}
}
