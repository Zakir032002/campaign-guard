import {createHash} from 'node:crypto'
import {assemble as assembleReview} from '../../day-3-4/src/assemble.ts'
import {exact,canonical} from '../../day-3-4/src/model.ts'
import {baseline,clock,pilot as config} from '../../day-3-4/src/samples.ts'
import {preview as computePreview} from '../../day-3-4/src/preview.ts'
import {fromFlow} from '../../day-3-4/src/salesforce.ts'
import {runKey,validatePlan} from '../../day-5-6/src/operations.ts'
import type {Plan} from '../../day-5-6/src/operations.ts'
import type {Queue} from '../../day-5-6/src/outbox.ts'
import {freeze,evidence} from '../../day-7-8/src/integrated-evidence.ts'
import type {Scope} from '../../day-7-8/src/evidence.ts'
import {sanitize} from '../../day-7-8/src/scan-store.ts'
import type {PageQuery} from '../../day-7-8/src/scan-store.ts'
import {pilot} from './model.ts'

export const caseNames=['newEnrollment','pendingApproval','lostAccess','healthy','lostReceipt',
  'quotaExhaustion','controlDrift','sibling','newCampaign'] as const
export const actionFor:Record<string,string>={
  CONTROL_CHANGED:'Freeze further releases and investigate the affected control.',
  INVENTORY_UNCERTAIN:'Recheck authorized owner inventory before drawing a conclusion.',
  MISSING_OR_MISMATCHED:'Obtain fresh leads and compare the enrollment and contact identities.',
  APPROVAL_REQUIRED:'Review the pending approval for this contact and campaign.',
  SCHEDULED:'Inspect the queued step for this contact and campaign.',
  PAIR_DRIFT:'Review every active enrollment on the pair before considering a new action.',
  STOP_UNCONFIRMED:'Collect independent lead and queue evidence.',
  NO_DISPATCH_BOUNDARY:'Check authorization and execution history before drawing a conclusion.',
  OBSERVATION_BEFORE_BOUNDARY:'Collect pages after the recorded dispatch or recovery boundary.',
  POSSIBLE_IN_FLIGHT:'Investigate the uncertain attempt with read-only recovery.',
  INCOMPLETE_LEADS:'Collect the missing leads pages.',
  INCOMPLETE_APPROVAL_REQUIRED:'Collect all pending-approval pages.',
  INCOMPLETE_SCHEDULED:'Collect all scheduled-step pages.',
  INCOMPLETE_SENT:'Collect all sent-history pages.'
}

export function demand(ok:unknown,reason:string):asserts ok {
  if(!ok)throw Error(reason)
}
const alias=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v)
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=8.64e15
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b)
const object=(v:unknown):Record<string,unknown>=>{
  demand(!!v&&typeof v==='object'&&!Array.isArray(v),'INVALID_EVIDENCE')
  return v as Record<string,unknown>
}
const array=(v:unknown,max=2048):unknown[]=>{
  demand(Array.isArray(v)&&v.length<=max,'INVALID_EVIDENCE')
  return v
}
const scopeKey=(o:string,c:string,b:string)=>[o,c,b].join('/')
const buckets=['inventory','leads','scheduled','approval_required','sent'] as const
const reasons=new Set(['AUTH_REQUIRED','UNREADABLE','BAD_PAGINATION','BAD_ROW_OR_DUPLICATE','STALE_OR_WRONG_SCOPE',
  'RATE_LIMITED','NO_AUTHORITY','COOLDOWN','INVALID_PERMIT','STALE_HEADER_PERMIT','STALE_WINDOW_PERMIT','ALREADY_RESERVED'])
const responses=new Set(['ACCEPTED','AMBIGUOUS_IO','AMBIGUOUS_RESPONSE','AUTH_REQUIRED','INVALID_CAMPAIGN',
  'INVALID_REQUEST','NO_MATCH','RATE_LIMITED','UNKNOWN_404'])
const fixtureReview=()=>{
  const {signal,current,scope}=baseline()
  return computePreview(assembleReview(scope,config,scope.accountId),signal,current,'SIMULATED','UNKNOWN')
}
const validGap=(v:unknown):v is string=>typeof v==='string'&&(reasons.has(v)||
  /^(?:COOLDOWN|MINUTE|DAY|MINUTE_HEADER|DAY_HEADER)(?:\+(?:MINUTE|DAY|MINUTE_HEADER|DAY_HEADER))*$/.test(v))

function decodeAudit(input:unknown,scope:Scope,cutoff:number){
  const audit=object(input), ledger=object(audit.ledger)
  const permitMap=new Map<string,Record<string,unknown>>()
  for(const raw of array(ledger.permits)){
    const p=object(raw)
    demand(hash(p.id)&&!permitMap.has(p.id)&&integer(p.at)&&p.at<=cutoff&&typeof p.scope==='string'&&p.scope.length<512,
      'BAD_PERMIT')
    const bound=object(JSON.parse(p.scope))
    demand(bound.run===scope.run&&bound.workspace===scope.workspace&&alias(bound.operation)&&
      ['PREFLIGHT','STOP','RECOVERY','VALIDATION','inventory','leads','scheduled','approval_required','sent',
        'campaign_details','identity'].includes(bound.operation),'PERMIT_SCOPE_MISMATCH')
    demand(p.started===null||integer(p.started)&&p.started>=p.at&&p.started<=cutoff,'BAD_PERMIT')
    demand(p.status===null&&p.reply_at===null||integer(p.status)&&p.status>=100&&p.status<=599&&
      integer(p.reply_at)&&integer(p.started)&&p.reply_at>=p.started&&p.reply_at<=cutoff,'BAD_RECEIPT')
    permitMap.set(p.id,{...p,bound})
  }
  const used=new Set<string>(),byOwner:Record<string,number>={},byOperation:Record<string,number>={}
  let prev=0
  const requests=array(audit.actual).map((item,i)=>{
    const wire=object(item)
    demand(hash(wire.permit)&&!used.has(wire.permit)&&typeof wire.owner==='string'&&scope.owners.includes(wire.owner)
      &&integer(wire.at)&&wire.at>=prev&&wire.at<=cutoff&&typeof wire.reference==='string'
      &&/^[A-Za-z0-9_/-]{1,160}$/.test(wire.reference),'BAD_REQUEST')
    const p=permitMap.get(wire.permit),bound=p?.bound as Record<string,unknown>|undefined
    demand(p&&bound&&integer(p.started)&&p.started<=wire.at&&(p.reply_at===null||integer(p.reply_at)&&p.reply_at>=wire.at)&&
      bound.operation===wire.operation&&p.pool===JSON.stringify(['FUSE-USER-'+wire.owner,
        wire.operation==='identity'?'identity':'campaign']),'REQUEST_WITHOUT_PERMIT')
    const parts=array(bound.task,6)
    demand(parts.every(v=>alias(v)||integer(v)||v===''),'BAD_PERMIT_TASK')
    const operation=String(wire.operation)
    const reference=['PREFLIGHT','STOP','RECOVERY','VALIDATION'].includes(operation)?parts[0]:
      operation==='campaign_details'?'prior':operation==='identity'?'auth-restore':[parts[0],parts[1],parts[3]].join('/')
    const permit=createHash('sha256').update(JSON.stringify([scope.workspace,scope.run,wire.owner,operation,...parts])).digest('hex')
    demand(reference===wire.reference&&permit===wire.permit,'PERMIT_TASK_MISMATCH')
    used.add(wire.permit)
    prev=wire.at
    byOwner[wire.owner]=(byOwner[wire.owner]??0)+1
    const key=wire.owner+'/'+operation
    byOperation[key]=(byOperation[key]??0)+1
    return {ref:'REQ-'+(i+1),owner:wire.owner,principal:'FUSE-USER-'+wire.owner,
      operation,task:parts,at:wire.at,admitted:Number(p.at),response:p.status as number|null,
      elapsed:p.reply_at===null?null:Number(p.reply_at)-wire.at}
  })
  demand(audit.requests===requests.length&&audit.permits===permitMap.size&&
    audit.unusedPermits===permitMap.size-requests.length&&same(audit.byOwner,byOwner)&&same(audit.byOperation,byOperation),
    'CONTRADICTORY_REQUEST_TOTALS')
  const waits=array(ledger.blocks).map(value=>{
    const block=object(value)
    demand(typeof block.pool==='string'&&integer(block.at)&&block.at<=cutoff&&
      (block.until_ms===null||integer(block.until_ms))&&validGap(block.reason),'BAD_QUOTA_EVIDENCE')
    const identity=scope.owners.find(o=>block.pool===JSON.stringify(['FUSE-USER-'+o,'campaign']))
    demand(identity,'BAD_QUOTA_EVIDENCE')
    return {owner:identity,at:block.at,reason:block.reason as string,until:block.until_ms as number|null}
  })
  return {requests,waits,byOwner,byOperation,permits:permitMap.size,unused:permitMap.size-requests.length}
}

function decodeRound(input:unknown,s:Scope,traffic:ReturnType<typeof decodeAudit>,prior:number,cutoff:number){
  const packet=object(input)
  const {round,opened,horizon}=packet
  demand(alias(round)&&integer(opened)&&opened>prior&&opened<=cutoff&&integer(horizon)&&horizon>=opened
    &&horizon<=opened+120_000,'STALE_OR_REUSED_SCAN')
  const groups=new Map<string,{status:string,generation:number,next:number,reason:string|null}>()
  for(const raw of array(packet.groups)){
    const g=object(raw)
    demand(typeof g.owner==='string'&&s.owners.includes(g.owner)&&typeof g.bucket==='string'&&
      (buckets as readonly string[]).includes(g.bucket)&&(g.bucket==='inventory'?g.campaign==='':alias(g.campaign))&&
      (g.generation===1||g.generation===2)&&integer(g.next)&&g.next>=1&&g.next<=101&&
      (g.status==='OPEN'||g.status==='GAP'||g.status==='DONE')&&(g.reason===null||validGap(g.reason)), 'BAD_GROUP')
    const key=scopeKey(g.owner,String(g.campaign),g.bucket)
    demand(!groups.has(key),'DUPLICATE_GROUP')
    groups.set(key,{status:g.status,generation:g.generation,next:g.next,reason:g.reason})
  }
  const pages=[]
  const sentProof:{owner:string,campaign:string,send:string,ref:string,asOf:number,sentAt:number|null}[]=[]
  const byGroup=new Map<string,{page:ReturnType<typeof sanitize>,generation:number,finished:number,ref:string}[]>()
  const firstSeen:Record<string,number>={}
  let finish:number|null=null
  const matchedRequests=new Set<string>()
  for(const raw of array(packet.pages)){
    const record=object(raw), p=object(record.page)
    demand(exact(p,['workspace','run','round','owner','campaign','bucket','page','limit','asOf','total','pageSize','totalPages','items']),
      'BAD_PAGE')
    demand(typeof p.owner==='string'&&typeof p.campaign==='string'&&typeof p.bucket==='string'&&
      (buckets as readonly string[]).includes(p.bucket)&&integer(p.page)&&p.page>=1&&p.page<=100&&
      integer(record.started)&&integer(record.finished)&&record.started>=opened&&
      record.finished>=record.started&&record.finished<=cutoff&&record.finished<=horizon,'BAD_PAGE')
    const group=scopeKey(p.owner,p.campaign,p.bucket), checkpoint=groups.get(group)
    const generation=record.generation
    demand(checkpoint&&(generation===1||generation===2)&&generation<=checkpoint.generation,'UNBOUND_PAGE')
    const query={workspace:s.workspace,run:s.run,round,owner:p.owner,campaign:p.campaign,
      bucket:p.bucket as PageQuery['bucket'],page:p.page,limit:2}
    const page=sanitize(p,query,record.started,record.finished)
    const receipt=traffic.requests.find(r=>r.owner===query.owner&&r.operation===query.bucket&&
      r.task.slice(0,4).join('/')===[round,query.campaign,generation,query.page].join('/')&&
      r.at>=Number(record.started)&&r.at<=page.asOf&&r.response===200&&r.elapsed!==null&&
      r.at+r.elapsed>=page.asOf&&r.at+r.elapsed<=Number(record.finished))
    demand(receipt&&!matchedRequests.has(receipt.ref),'PAGE_WITHOUT_MATCHING_RECEIPT')
    matchedRequests.add(receipt.ref)
    const seen=byGroup.get(group)??[]
    demand(!seen.some(x=>x.page.page===page.page&&x.generation===generation),'DUPLICATE_PAGE')
    seen.push({page,generation,finished:record.finished,ref:receipt.ref})
    byGroup.set(group,seen)
    finish=Math.max(finish??0,record.finished)
    if(query.bucket==='leads')for(const item of page.items){
      const key=group.replace(/\/leads$/,'')+'/'+item.contactId+'/'+item.id
      firstSeen[key]=Math.min(firstSeen[key]??Infinity,page.asOf)
    }
    pages.push({ref:receipt.ref,owner:query.owner,campaign:query.campaign,bucket:query.bucket,page:query.page,asOf:page.asOf})
    if(query.bucket==='sent')for(const row of page.items)sentProof.push({
      owner:query.owner,campaign:query.campaign,send:row.id,ref:receipt.ref,asOf:page.asOf,sentAt:row.sentAt??null
    })
  }

  const rows=new Map<string,ReturnType<typeof sanitize>['items']>(),gaps=new Map<string,string>()
  for(const [key,group] of groups){
    const seen=byGroup.get(key)??[]
    for(let generation=1;generation<=group.generation;generation++){
      const sequence=seen.filter(x=>x.generation===generation).sort((a,b)=>a.page.page-b.page.page)
      const first=sequence[0]?.page
      const actual=sequence.flatMap(r=>r.page.items.map(r=>r.id))
      demand(new Set(actual).size===actual.length&&sequence.every(({page:p},i)=>p.page===i+1&&
        p.total===first?.total&&p.totalPages===first.totalPages),'INCONSISTENT_PAGINATION')
      if(generation===group.generation){
        demand(group.next===sequence.length+1&&
          (group.status!=='DONE'||sequence.length===first?.totalPages),'MISSING_FINAL_PAGE')
      }
    }
    const items=seen.filter(p=>p.generation===group.generation).flatMap(x=>x.page.items)
    const keys=new Set(items.map(i=>JSON.stringify(i)))
    for(const {page} of seen.filter(p=>p.generation!==group.generation))for(const item of page.items){
      const id=JSON.stringify(item)
      if(!keys.has(id)){keys.add(id);items.push(item)}
    }
    if(group.generation>1)gaps.set(key,'RESTARTED_AFTER_DRIFT')
    if(seen.length)rows.set(key,items)
    if(group.status!=='DONE')gaps.set(key,group.reason??'INCOMPLETE_SCAN')
  }
  for(const owner of s.owners)demand(groups.has(scopeKey(owner,'','inventory')),'MISSING_OWNER_SCOPE')
  const history=array(packet.history).map(raw=>{
    const h=object(raw)
    demand(typeof h.owner==='string'&&s.owners.includes(h.owner)&&integer(h.at)&&h.at>=opened&&h.at<=cutoff&&
      validGap(h.reason)&&groups.has(scopeKey(h.owner,String(h.campaign),String(h.bucket))),'BAD_SCAN_HISTORY')
    return {at:h.at,owner:h.owner,campaign:String(h.campaign),bucket:String(h.bucket),reason:h.reason}
  })
  return {round,start:opened,scope:JSON.stringify(s),rows,gaps,requests:pages.length,finish,history,pages,firstSeen,sentProof}
}

export function projectPilot(input:unknown,kind:string){
  const raw=object(input),cap=object(raw.capture), plan=cap.plan as Plan, preview=object(cap.preview)
  demand(cap.schema===1&&cap.kind===kind&&cap.source==='SIMULATED'&&plan&&plan.approval&&plan.baseline,'INVALID_SOURCE')
  validatePlan(plan)
  const signal=fromFlow(cap.signal), id=config.identity
  const scope=raw.scope as Scope
  const cutoff=raw.cutoff
  demand(scope&&integer(cutoff)&&raw.receivedAt===plan.approval.grantedAt&&plan.approval.grantedAt<=cutoff&&
    signal.workspaceId===id.workspaceId&&signal.orgId===id.orgId&&signal.opportunityId===id.opportunityId&&
    signal.revision===plan.revision&&signal.revision===7&&signal.won&&!signal.previousWon&&
    signal.accountId===plan.approval.account&&signal.previousAccountId===signal.accountId&&
    plan.approval.workspace===id.workspaceId&&plan.approval.org===id.orgId&&plan.approval.opportunity===id.opportunityId&&
    plan.run===runKey(plan.approval,signal.revision)&&
    same(scope,freeze(plan,config.expectedOwners.map(o=>o.owner),clock()-60_000,clock()))&&
    scope.fence<=cutoff&&cutoff-scope.fence<=300000,'WRONG_WORKSPACE_OR_REVISION')
  demand(raw.reviewDigest===plan.review.fingerprint&&preview.fingerprint===plan.review.fingerprint&&
    preview.source==='SIMULATED'&&preview.writeAllowed===false&&preview.workspaceId===id.workspaceId&&
    preview.orgId===id.orgId&&preview.opportunityId===id.opportunityId&&preview.revision===signal.revision&&
    preview.accountId===signal.accountId&&alias(preview.mappingVersion)&&alias(preview.policyVersion)&&
    same(preview.candidates,plan.targets)&&same(preview.preserved,plan.protected)&&same(preview.review,plan.manual),'REVIEW_DRIFT')
  const layout=array(preview.rows)
  const projected=layout.map(value=>{
    const row=object(value)
    return {id:row.id,owner:row.owner,campaignId:row.campaignId,contactId:row.contactId,state:row.state}
  })
  demand(same(projected,plan.baseline),'REVIEW_MEMBERSHIP_DRIFT')
  demand(same(preview,fixtureReview()),'REVIEW_DRIFT')
  const traffic=decodeAudit(raw.audit,scope,cutoff)
  const packets=array(cap.packets,2)
  demand(packets.length===2&&packets.every((packet,i)=>object(packet).round==='operator-'+kind+'-'+(i+1)),
    'MISSING_OR_REUSED_SWEEP')
  const a=decodeRound(packets[0],scope,traffic,scope.fence,cutoff)
  const b=decodeRound(packets[1],scope,traffic,a.finish??a.start,cutoff)
  const jobs=array(raw.jobs).map(j=>object(j))
  const attempts=array(cap.attempts).map(j=>object(j))
  const phases=['READY','CLAIMED','CHECK','RETRY','HELD','VERIFIED']
  demand(jobs.length===plan.jobs.length&&new Set(jobs.map(j=>j.id)).size===jobs.length&&jobs.every(j=>
    plan.jobs.some(x=>x.id===j.id&&x.owner===j.owner)&&phases.includes(String(j.phase))&&
    alias(j.reason)&&integer(j.attempts)&&j.attempts<=2),'BAD_JOB_RECEIPTS')
  for(const j of jobs){
    const related=attempts.filter(x=>x.id===j.id)
    demand(related.length===j.attempts&&related.every((x,i)=>x.number===i+1&&integer(x.epoch)&&
      integer(x.marked_at)&&x.marked_at>=scope.fence&&x.marked_at<=cutoff&&
      (x.replied_at===null&&x.response===null||
        integer(x.replied_at)&&x.replied_at>=x.marked_at&&x.replied_at<=cutoff&&responses.has(String(x.response)))),
      'BAD_ATTEMPT_RECEIPT')
  }
  demand(attempts.every(a=>jobs.some(j=>a.id===j.id)),'UNBOUND_ATTEMPT')
  for(const r of traffic.requests.filter(r=>r.operation==='STOP')){
    const attempt=attempts.find(x=>x.id===r.task[0]&&x.epoch===r.task[1]&&x.number===r.task[2])
    demand(attempt&&jobs.some(j=>j.id===attempt.id&&j.owner===r.owner)&&Number(attempt.marked_at)<=r.at,
      'STOP_WITHOUT_UNCERTAINTY_MARKER')
  }
  for(const a of attempts.filter(x=>x.response==='ACCEPTED'))
    demand(traffic.requests.some(r=>r.operation==='STOP'&&r.response===204&&r.task[0]===a.id&&r.task[1]===a.epoch&&
      r.task[2]===a.number&&r.at+Number(r.elapsed)===a.replied_at),'ACCEPTANCE_WITHOUT_STOP_RECEIPT')

  const q={states:()=>jobs as unknown as ReturnType<Queue['states']>,
    attempts:()=>attempts as ReturnType<Queue['attempts']>}
  const r=evidence(scope,[a,b],plan,q)
  const reported=object(raw.results)
  for(const key of ['verified','unresolved','protectedUnchanged','reviewUnchanged','pending','manual','unreviewed',
    'newCampaigns','unreviewedActivity','lateSentRecords','uncertainSentTime','scopedEvidence','expected','needsAttention','gaps'] as const)
    demand(same(reported[key],r[key]),'CONTRADICTORY_DAY8_TOTALS')
  demand(same(reported.details,r.details),'CONTRADICTORY_DAY8_DETAILS')

  const final=pilot({...r,observedThrough:r.observedThrough??0},scope.members,
    {target:scope.targets,preserve:scope.protected,review:scope.manual})
  const rows=r.details.map(m=>{
    const outcome=m.group==='TARGET'?(m.reasons.length?'UNRESOLVED':'VERIFIED'):
      m.reasons.includes('CONTROL_CHANGED')?'CHANGED':m.reasons.length?'UNOBSERVED':'UNCHANGED'
    const first=m.reasons[0]
    const pages=[...a.pages,...b.pages].filter(p=>p.owner===m.owner&&(p.campaign===m.campaignId||p.bucket==='inventory'))
    return {...m,outcome,
      refs:pages.map(p=>({ref:p.ref,bucket:p.bucket,page:p.page,at:p.asOf})),
      next:first?(actionFor[first]??'Check the scoped request and obtain fresh evidence.'):
        m.group==='REVIEW'?'Review identity or campaign purpose.':'Keep the recorded outcome in scope.',
      hold:m.group==='REVIEW'}
  })
  const owners=scope.owners.map(owner=>{
    const visible=rows.filter(r=>r.owner===owner)
    const byState=(group:string,state:string)=>visible.filter(r=>r.group===group&&r.outcome===state).length
    const access=r.gaps.some(g=>g.split('/')[1]===owner&&g.endsWith('/AUTH_REQUIRED'))?'DENIED':
      [...a.pages,...b.pages].some(p=>p.owner===owner&&p.bucket==='inventory')?'OBSERVED':'UNOBSERVED'
    const last=[...a.pages,...b.pages].filter(p=>p.owner===owner).reduce((max,p)=>Math.max(max,p.asOf),0)
    return {owner,access,expected:visible.filter(r=>r.group==='TARGET').length,verified:byState('TARGET','VERIFIED'),
      unresolved:byState('TARGET','UNRESOLVED'),protected:byState('PRESERVE','UNCHANGED'),
      protectedChanged:byState('PRESERVE','CHANGED'),protectedUnobserved:byState('PRESERVE','UNOBSERVED'),
      openManual:visible.filter(r=>r.group==='REVIEW').length,last:last||null,
      issues:r.gaps.filter(g=>g.split('/')[1]===owner),requests:traffic.byOwner[owner]??0}
  })
  for(const field of ['expected','verified','unresolved','protected'] as const)
    demand(owners.reduce((n,o)=>n+o[field],0)===final[field],'OWNER_TOTAL_MISMATCH')
  const lateRecords=r.lateSentRecords.map(key=>{
    const [owner,campaign,send]=key.split('/')
    const hits=[a,b].flatMap(round=>(round.rows.get(scopeKey(owner,campaign,'sent'))??[])
      .filter(row=>row.id===send))
    const contacts=[...new Set(hits.map(m=>m.contactId))]
    const records=[a,b].flatMap(round=>round.sentProof.filter(p=>p.owner===owner&&p.campaign===campaign&&p.send===send)
      .map(p=>({round:round.round,ref:p.ref,asOf:p.asOf,sentAt:p.sentAt})))
    return {key,owner,campaign,contact:contacts.length===1?contacts[0]??null:null,records}
  })
  const {requests,...totals}=traffic
  return {...final,kind,rows,owners,lateRecords,incident:rows.some(r=>r.group==='PRESERVE'&&r.outcome==='CHANGED'),source:'SIMULATED' as const,
    scope:{workspace:id.workspaceId,org:id.orgId,deal:id.opportunityId,revision:signal.revision,run:plan.run,
      fingerprint:plan.review.fingerprint,mapping:preview.mappingVersion as string,policy:preview.policyVersion as string,
      approved:plan.jobs.flatMap(j=>j.pairs.map(p=>j.owner+'/'+p.campaign)).filter((v,i,a)=>a.indexOf(v)===i).sort()},
    time:{win:scope.win,winSource:'Fixture win timestamp',cutoff,from:a.start,through:r.through,
      age:r.through===null?null:cutoff-r.through},
    scans:[a,b].map(p=>({round:p.round,start:p.start,finish:p.finish,pages:p.pages.length})),
    discoveries:r.sightings,activity:r.unreviewedActivity,scopedCoverage:r.scopedEvidence,
    traffic:{...totals,requests:requests.map(({task:_task,...request})=>request)},
    attempts:attempts.map(x=>({job:String(x.id).slice(0,12),number:x.number,epoch:x.epoch,
      markedAt:x.marked_at,repliedAt:x.replied_at,response:x.response}))
  }
}
export type PilotReport=ReturnType<typeof projectPilot>
