type M={id:string,owner:string,campaignId:string,contactId:string}
type Detail={id:string,owner:string,group:string,reasons:string[]}
type Evidence={mode:string,observedThrough:number,requests:number,expected:number,
  verified:string[],unresolved:string[],protectedUnchanged:string[],manual:string[],
  reviewUnchanged:string[],pending:string[],details:Detail[],lateSentRecords:string[],
  uncertainSentTime:string[],newCampaigns:string[],unreviewed:string[],gaps:string[],scopedEvidence:string,needsAttention:boolean}
const requireThat=(v:unknown,message:string)=>{if(!v)throw Error(message)}
const equal=(a:string[],b:string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort())
const unique=(a:string[])=>new Set(a).size===a.length
const alias=(s:string)=>typeof s==='string'&&/^[A-Z0-9_-]{1,40}$/.test(s)
const record=(s:string,n:number)=>typeof s==='string'&&s.split('/').length===n&&s.split('/').every(alias)
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
export function pilot(e:Evidence,members:M[],frozen:{target:string[],preserve:string[],review:string[]}){
  requireThat(e.mode==='SIMULATED'&&count(e.observedThrough)&&count(e.requests),'BAD_SOURCE')
  const ids=members.map(m=>m.id)
  requireThat(unique(ids)&&equal(ids,[...frozen.target,...frozen.preserve,...frozen.review])&&
    equal(ids,e.details.map(d=>d.id))&&members.every(m=>[m.id,m.owner,m.campaignId,m.contactId].every(alias)),'BAD_ROSTER')
  requireThat(e.expected===frozen.target.length&&equal(frozen.target,[...e.verified,...e.unresolved])
    &&equal(frozen.review,e.manual),'BAD_DENOMINATOR')
  const rows=e.details.map(d=>{
    const m=members.find(r=>r.id===d.id)!
    const group=frozen.target.includes(m.id)?'TARGET':frozen.review.includes(m.id)?'REVIEW':'PRESERVE'
    requireThat(m.owner===d.owner&&d.group===group&&d.reasons.every(alias)&&unique(d.reasons),'BAD_DETAIL')
    return {id:m.id,owner:m.owner,campaign:m.campaignId,contact:m.contactId,group,reasons:[...d.reasons]}
  })
  function confirmed(group:string){return rows.filter(r=>r.group===group&&!r.reasons.length).map(r=>r.id)}
  requireThat(equal(confirmed('TARGET'),e.verified)&&equal(confirmed('PRESERVE'),e.protectedUnchanged)
    &&equal(confirmed('REVIEW'),e.reviewUnchanged),'CONTRADICTORY_COUNTS')
  requireThat(equal(e.pending,rows.filter(r=>r.group==='TARGET'&&r.reasons.some(x=>x==='APPROVAL_REQUIRED'||x==='SCHEDULED')).map(r=>r.id)),'BAD_PENDING')
  for(const [list,n] of [[e.lateSentRecords,3],[e.uncertainSentTime,3],[e.unreviewed,4],[e.newCampaigns,2]] as const)
    requireThat(unique(list)&&list.every(x=>record(x,n)),'BAD_RECORD')
  requireThat(unique(e.gaps)&&e.gaps.every(g=>typeof g==='string'&&g.length<130&&/^[A-Za-z0-9_+/-]+$/.test(g)),'BAD_GAP')
  const issues=rows.some(r=>r.reasons.length)||e.gaps.length||e.newCampaigns.length||e.unreviewed.length||e.uncertainSentTime.length
  const coverage=!e.expected?'NO_TARGETS':issues?'HELD':'COMPLETE'
  const attention=coverage!=='COMPLETE'||!!e.manual.length||!!e.lateSentRecords.length
  requireThat(e.scopedEvidence===coverage&&e.needsAttention===attention,'CONTRADICTORY_COVERAGE')
  return {expected:e.expected,verified:e.verified.length,unresolved:e.unresolved.length,protected:e.protectedUnchanged.length,
    manual:e.manual.length,requests:e.requests,asOf:new Date(e.observedThrough).toISOString(),coverage,attention,rows,
    discoveries:[...e.unreviewed],newCampaigns:[...e.newCampaigns],gaps:[...e.gaps],
    late:[...e.lateSentRecords],timingUnknown:[...e.uncertainSentTime]}
}
type Row={id:string,owner:string,campaign:string,contact:string,group:string,state:string,purpose:string,late:boolean}
type Frame={label:string,at:number,rows:Row[],stopCalls:number,reads:number,harm:number}
export function total(rows:Row[]){
  const targets=rows.filter(r=>r.group==='target')
  const verified=targets.filter(r=>r.state==='verified').length
  return {target:targets.length,verified,open:targets.length-verified,
    protected:rows.filter(r=>r.group==='preserved').length,review:rows.filter(r=>r.group==='review').length,
    late:targets.filter(r=>r.late).length,blocked:targets.filter(r=>r.state==='access').length}
}
export function stages(frames:Frame[]){
  requireThat(frames.length===5,'MISSING_FRAME')
  const key=(m:Row)=>JSON.stringify([m.id,m.owner,m.contact,m.campaign,m.group,m.purpose])
  const original=frames[0].rows.map(key), prior=new Set<string>()
  requireThat(unique(frames[0].rows.map(r=>r.id))&&original.length>0,'BAD_FRAME_IDS')
  return frames.map((f,i)=>{
    requireThat(equal(original,f.rows.map(key))&&count(f.at)&&f.at>(frames[i-1]?.at??-1),'FRAME_DRIFT')
    requireThat([f.harm,f.stopCalls,f.reads].every(count),'BAD_COUNTS')
    for(const r of f.rows){
      requireThat([r.id,r.owner,r.campaign,r.contact].every(alias)&&typeof r.late==='boolean'&&
        ['target','preserved','review'].includes(r.group)&&(r.group==='target'?
          ['preview','pending','checking','verified','access','quota','stale','needs-review'].includes(r.state):
          r.group===r.state&&!r.late),'BAD_ROW')
      requireThat(!prior.has(r.id)||r.late,'ERASED_LATE_HISTORY')
      if(r.late)prior.add(r.id)
    }
    const owners=[...new Set(f.rows.map(r=>r.owner))].sort().map(id=>({id,...total(f.rows.filter(r=>r.owner===id))}))
    const counts=total(f.rows)
    return {...f,owners,counts,decision:f.harm?'UNSAFE':counts.open?'UNRESOLVED':counts.late||counts.review?'ATTENTION':'SCOPED'}
  })
}
