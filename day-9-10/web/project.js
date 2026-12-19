'use strict'
let model
try { model=JSON.parse(document.getElementById('evidence').textContent) }
catch { model={state:'HELD',reason:'INVALID_EMBEDDED_EVIDENCE'} }
const el = id => document.getElementById(id)
const main = el('content')
const available = model?.schema===2 && model.state==='AVAILABLE' &&
  Array.isArray(model.trials) && model.trials.length===4 && Array.isArray(model.recovery?.frames) &&
  model.recovery.frames.length===5 && Array.isArray(model.pilot) && model.pilot.length>2 && Array.isArray(model.cues) && model.cues.length===12
const url = new URLSearchParams(location.hash.slice(1))
const choices = ['coverage','recovery','pilot']
const state = {view:available ? Math.max(0,choices.indexOf(url.get('view'))) : 2,
  trial:0, stage:2, pilot:available ? Math.max(0,model.pilot.findIndex(p=>p.kind===url.get('case'))) : 0,
  owner:'all', group:'all'}
const e = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const words = value => String(value).toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
const iso = value => value === null || value === undefined ? 'Unavailable' : new Date(value).toISOString().replace('.000','')
const when = (value, otherwise='Unavailable') => value === null ? otherwise : iso(value)
const head = (label,title,sub) => '<section class="hero"><div class="eyebrow">'+e(label)+'</div><h1>'+e(title)+'</h1><p class="subtitle">'+e(sub)+'</p></section>'
const tag = (label,variant='') => '<span class="tag '+variant+'">'+e(label)+'</span>'
const notice = (text,style='') => '<p class="notice '+style+'">'+e(text)+'</p>'
const option = (key,labels) => '<div class="opts">'+labels.map((label,i)=>'<button data-'+key+'="'+i+'" aria-pressed="'+(state[key]===i)+'">'+e(label)+'</button>').join('')+'</div>'
const cards = values => '<div class="cards">'+values.map(([label,value])=>'<section class="panel"><p>'+e(label)+'</p><strong>'+e(value)+'</strong></section>').join('')+'</div>'
const tbody = (heads,rows) => '<div class="scroll" tabindex="0" role="region" aria-label="Evidence table"><table><thead><tr>'+
  heads.map(h=>'<th scope="col">'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+
  (rows.length ? rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('') :
    '<tr><td colspan="'+heads.length+'">No rows match these filters.</td></tr>')+'</tbody></table></div>'
const table = (h,rows)=>tbody(h,rows.map(r=>r.map(e)))
const panel = (label,body,extra='')=>'<section class="panel '+extra+'"><h2>'+e(label)+'</h2>'+body+'</section>'
const names = {newEnrollment:'Second sweep discovery',pendingApproval:'Pending approval',lostAccess:'Owner access lost',
  healthy:'Healthy',lostReceipt:'Lost receipt',quotaExhaustion:'Quota exhaustion',controlDrift:'Control drift',
  sibling:'Unexpected sibling',newCampaign:'New campaign'}
const trialNames=['Before dispatch','Unchanged control','After dispatch','Protected sibling']
const outcomes=[['all','All dispositions'],['open','Unresolved'],['verified','Verified'],['preserve','Protected'],
  ['manual','Manual review'],['late','Late sent records']]
const options = (id,label,values) => '<label for="'+id+'">'+e(label)+' <select id="'+id+'">'+values.map(([v,n])=>
  '<option value="'+e(v)+'"'+(state[id]===v?' selected':'')+'>'+e(n)+'</option>').join('')+'</select></label>'
function filters(owners,shown,total){
  return '<div class="line"><h2>Enrollment evidence <small id="shown" aria-live="polite">'+shown+' / '+total+' shown</small></h2><div class="filters">'+
    options('owner','Owner',[['all','All owners'],...owners.map(o=>[o,o])])+options('group','Disposition',outcomes)+'</div></div>'
}
function visible(row) {
  return (state.owner==='all'||state.owner===row.owner)&&(state.group==='all'||
    ({open:row.outcome==='UNRESOLVED',verified:row.outcome==='VERIFIED',preserve:row.group==='PRESERVE',
      manual:row.group==='REVIEW',late:row.late})[state.group])
}
function coverage(){
  const t=model.trials[state.trial], cached=t.cached, direct=t.direct
  const headText=cached.harm.length?'A shared pair can stop a protected row.':cached.missed.length?
    cached.reviewed+' reviewed stops. '+cached.missed.length+' eligible enrollment still active.':
    'Both strategies cover the reviewed set.'
  const scopes='<p class="scope">Scope <strong>Arcwell · O7 revision 18</strong> · Five-owner comparison · '+e(trialNames[state.trial])+
    ' · After-run scorer snapshot · '+t.approved+' approved campaigns</p>'
  const cells=cached.perOwner.map(o=>'<div class="owner"><b>'+e(o.owner)+'</b><div class="cells">'+
    '<span class="cell" title="Reviewed stop">✓</span>'.repeat(o.reviewed)+
    '<span class="cell miss" title="Missed enrollment">!</span>'.repeat(o.missed.length)+
    '<span class="cell bad" title="Unintended stop">×</span>'.repeat(o.harm.length)+'</div><b>'+o.stopped+' / '+o.eligible+'</b></div>').join('')
  return head('Coverage test · Isolated experiment',headText,'The simulator scorer can see the eligible population in these trials.')+
    scopes+option('trial',trialNames)+cards([['Frozen review',t.reviewed],['Eligible in test scorer',t.eligible],['Confirmed contacts',t.contacts]])+
    '<div class="grid">'+panel('Cached stop results by owner','<div class="chart">'+cells+'</div>'+
    '<p class="hint">✓ Reviewed stop · ! Missed enrollment · × Unintended stop</p>')+
    panel('Attempts and effects',table(['Strategy','Attempts','Eligible stopped','No match','Unintended'],[
      ['Cached',cached.requests,cached.eligibleStopped,cached.misses404,cached.harm.length],
      ['Direct',direct.requests,direct.eligibleStopped,direct.misses404,direct.harm.length]])+
      '<p class="hint">Stop attempts only. Inventory, preflight, retries and readback are excluded.</p>')+'</div>'+
    notice(t.newRow?(evidenceRow(t.newRow)+' · '+(cached.harm.length?'Unsafe in both unguarded branches. Review the complete pair.':
      cached.missed.length?'New review required. The original denominator stays frozen.':'New observation outside the frozen review.')):
      'No enrollment change was introduced in this control.',cached.harm.length?'red':cached.missed.length?'warn':'')+
    '<div class="only-full">'+panel('Actual worker protection',table(['Change timing','Pair','Calls covering pair','Observed stopped','Outcome'],
    model.guard.map(g=>[words(g.injected),g.owner+'/'+g.campaign+'/'+g.member,g.stopRequests,g.stopped?'Yes':'No',words(g.coverage)]))+
    notice('An enrollment can still change between the last preflight read and the provider effect.'))+'</div>'
}
const evidenceRow=r=>[r.id,r.owner,r.campaign,r.contact].join(' / ')
function recovery(){
  const data=model.recovery,f=data.frames[state.stage], c=f.counts
  const lateIds=f.rows.filter(r=>r.late).map(r=>r.id+' on '+r.campaign).join(', ')
  const rows=f.rows.map(r=>({...r,group:r.group==='target'?'TARGET':r.group==='review'?'REVIEW':'PRESERVE',
    outcome:r.group==='target' ? r.state==='verified'?'VERIFIED':'UNRESOLVED':r.group==='review'?'OPEN':'UNCHANGED'}))
  const matched=rows.filter(visible)
  return head('Recovery replay · Separate fixture',f.label,'The local process and SQLite recovery are real. The provider effects and replay times are simulated.')+
    '<p class="scope">Arcwell · O7 revision 18 · Five-owner recovery fixture · T + '+f.at+' s · Simplified readback</p>'+
    option('stage',data.frames.map(x=>x.label))+
    cards([['Verified',c.verified+' / '+c.target],['Unresolved',c.open],['Protected',c.protected],['Manual review',c.review],['Late records',c.late]])+
    '<div class="grid">'+panel('Owner status',table(['Owner','Verified','Reviewed','Unresolved','Access blocked'],f.owners.map(o=>[o.id,o.verified,o.target,o.open,o.blocked])))+
    panel('Execution evidence',table(['Stop attempts','Membership reads','Process exit','Duplicate jobs'],[[f.stopCalls,f.reads,state.stage?data.exit:'—',data.duplicates]])+
      notice(c.late?lateIds+' remains in history. Delivery is unverified.':
        c.blocked?'Restore authorized read access for the affected owner.':'Check independent readback before retrying uncertain work.',c.late||c.blocked?'warn':''))+'</div>'+
    '<section class="panel ledger only-full">'+filters(f.owners.map(o=>o.id),matched.length,rows.length)+
    table(['ID','Owner','Campaign','Contact','Purpose','Observed status','Late history'],matched.map(r=>
      [r.id,r.owner,r.campaign,r.contact,r.purpose,words(r.state),r.late?'Retained':'—']))+'</section>'+
    '<div class="only-full">'+panel('Actual Day 6 child-process checks',table(['Exit','Phase at restart','First-batch attempts','Verified before resume','Outstanding after resume'],
      data.project.map(p=>[p.exit,p.phase,p.firstBatchAttempts,p.beforeVerified,p.unresolved.map(r=>r.member+' '+words(r.reason)).join(', ')||'None'])))+'</div>'
}
function pilot(){
  const p=model.pilot[state.pilot]
  const rows=p.rows.map(r=>({...r,late:p.lateRecords.some(s=>s.owner===r.owner&&s.campaign===r.campaignId&&s.contact===r.contactId)&&r.group==='TARGET'}))
  const matched=rows.filter(row=>state.group==='late'?
    (state.owner==='all'||state.owner===row.owner)&&row.late:visible(row))
  const scope=p.scope
  const headline=p.incident?'A protected enrollment changed.':p.discoveries.length?
    p.verified+' of '+p.expected+' verified. Coverage is held.':p.unresolved?
    p.unresolved+' reviewed '+(p.unresolved===1?'enrollment needs':'enrollments need')+' investigation.':
    p.expected?p.verified+' reviewed enrollments verified.':'No reviewed targets.'
  return head('Pilot evidence · Actual Day 8 run',headline,'Each outcome is based on independently collected evidence for the frozen review.')+
    '<p class="scope">'+e(scope.workspace+' / '+scope.org+' · '+scope.deal+' revision '+scope.revision)+' · Report cutoff '+e(iso(p.time.cutoff))+
    ' · '+e(scope.mapping)+' / '+e(scope.policy)+' · '+e(p.source)+' · Eligible population unknown</p>'+
    option('pilot',model.pilot.map(x=>names[x.kind]))+
    (p.incident?notice('Safety incident. Freeze further releases and investigate the changed control.','red'):'')+
    cards([['Reviewed verified',p.expected?p.verified+' / '+p.expected:'No targets'],['Unresolved',p.unresolved],
      ['Protected unchanged',p.protected],['Manual review open',p.manual],['Reviewed late records',p.late.length]])+
    '<div class="grid">'+panel('Owner status',table(['Owner','Verified / reviewed','Access','Unobserved controls','Last successful read'],
      p.owners.map(o=>[o.owner,o.verified+' / '+o.expected,words(o.access),o.protectedUnobserved,when(o.last)])),'owner-status')+
    panel('Current coverage',tag(p.scopedCoverage,p.scopedCoverage==='HELD'?'warn':'')+
      notice('Unreviewed discoveries '+p.discoveries.length+' · Incomplete groups '+p.gaps.length)+
      (p.discoveries.length?table(['Enrollment','First observation'],p.discoveries.map(d=>[d.key,when(d.firstObserved)])):'')+
      '<h3>Post-win sent history</h3><p>'+e(p.late.length?'Reviewed activity includes '+p.late.join(', ')+'.':
        'No post-win sent records were observed for reviewed targets.')+'</p>'+
      (p.activity.length?notice('Unreviewed activity for known contacts includes '+p.activity.join(', ')+'. Check campaign purpose before taking action.'):'')+
      '<p class="hint">A sent record does not confirm recipient delivery.</p>'+
      '<p class="hint">'+e(p.traffic.requests.length+' provider requests · '+p.traffic.permits+' permits · '+p.traffic.unused+' unused')+'</p>')+'</div>'+
    '<section class="panel ledger only-full">'+filters(p.owners.map(o=>o.owner),matched.length,rows.length)+
    tbody(['Enrollment','Owner','Campaign','Contact','Disposition','Investigation'],matched.map(r=>
      [e(r.id),e(r.owner),e(r.campaignId),e(r.contactId),e(r.hold?'Manual review open · '+words(r.outcome):words(r.outcome)),
        '<details><summary>Inspect '+e(r.id)+'</summary><p>'+e(r.reasons.length?r.reasons.map(words).join(' · '):'No conflicting evidence in scope.')+
        '</p><p>'+e(r.next)+'</p><p>'+e(r.observations.map(o=>o.round+' '+words(o.state)+' · '+when(o.observedAt)).join(' | '))+
        '</p><p>'+e(r.refs.map(x=>x.ref+' '+x.bucket+' page '+x.page).join(' · '))+'</p></details>']))+'</section>'+
    '<div class="only-full ledger">'+panel('Report provenance',
      table(['Win time','Win source','First sweep','Last successful read','Age at cutoff'],[[iso(p.time.win),p.time.winSource,iso(p.time.from),when(p.time.through),p.time.age===null?'Unavailable':p.time.age+' ms']])+
      '<details><summary>Scope and execution</summary><p>'+e('Run '+scope.run+' · Review '+scope.fingerprint+' · Campaigns '+scope.approved.join(', '))+'</p>'+
      table(['Attempt','Generation','Marked','Replied','Response'],p.attempts.map(x=>
        [x.number,x.epoch,iso(x.markedAt),when(x.repliedAt),x.response||'Uncertain']))+'</details>'+
      '<details><summary>Request receipts and cooldowns</summary>'+
      table(['Reference','Principal','Operation','Admission','Status','Elapsed'],p.traffic.requests.map(r=>
        [r.ref,r.principal,words(r.operation),iso(r.admitted),r.response??'Uncertain',r.elapsed===null?'Unknown':r.elapsed+' ms']))+
      (p.traffic.waits.length?table(['Owner','Reason','Deferred until'],p.traffic.waits.map(w=>
        [w.owner,words(w.reason),when(w.until)])):'')+'</details>'+
      (p.lateRecords.length?'<details><summary>Late record observations</summary>'+
        table(['Sent record','Round','Page receipt','Sent time','Observed time'],p.lateRecords.flatMap(event=>
          event.records.map(r=>[event.key,r.round,r.ref,when(r.sentAt),iso(r.asOf)])))+'</details>':'')+
      '<details><summary>Incomplete groups and uncertain history</summary><p>'+e([...p.gaps,...p.timingUnknown,...p.newCampaigns].join(' · ')||'None observed')+'</p></details>')+'</div>'
}

function render(){
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.view===state.view)))
  if(!available){
    main.innerHTML=head('Project evidence · Held','No current evidence is available.','Generate a new isolated capture and reopen this saved report.')+
      notice(words(model?.reason||'INVALID_CAPTURE'),'warn')+'<button id="reload">Reload saved report</button>'
    document.querySelectorAll('[data-view],#play,#export').forEach(b=>b.disabled=true)
    return
  }
  main.innerHTML=[coverage,recovery,pilot][state.view]()
}

const captions=[
  ()=>dual(0,'The original denominator stays frozen.'),
  ()=>dual(1,'These counts exclude inventory and readback.'),
  ()=>dual(0,'An enrollment arriving before dispatch can change coverage.'),
  ()=>dual(2,'Discovery still needs a new decision.'),
  ()=>dual(3,'A protected sibling requires a pair veto.'),
  ()=>frame(0),()=>frame(1),()=>frame(2),()=>frame(3),()=>frame(4),
  ()=>pilotCue(0),
  ()=>pilotCue(1)+' How does the current workflow surface pending approvals after a win?'
]
const scenes=available?model.cues.map((c,i)=>[...c,captions[i]]):[]
function dual(index,tail){
  const t=model.trials[index]
  return 'Cached '+t.cached.eligibleStopped+' of '+t.eligible+' on '+t.cached.requests+' attempts. Direct '+
    t.direct.eligibleStopped+' of '+t.eligible+' on '+t.direct.requests+' attempts. '+tail
}
function frame(i){
  const f=model.recovery.frames[i], c=f.counts
  const lateIds=f.rows.filter(r=>r.late).map(r=>r.id+' on '+r.campaign).join(', ')
  return c.verified+' of '+c.target+' verified. '+c.open+' unresolved and '+c.late+' late '+(c.late===1?'record. ':'records. ')+
    (i===1?'The process exited after a simulated effect and before a receipt.':
      c.late?lateIds+(c.blocked?' was observed during the access gap.':' remains in history. Manual review stays open.'):
      c.blocked?'Owner R5 is unavailable in this fixture.':'Manual review stays open.')
}
function pilotCue(i){
  const p=model.pilot[i]
  return p.verified+' of '+p.expected+' verified. '+p.unresolved+' unresolved. '+p.discoveries.length+
    ' discovered outside review. '+p.late.length+' earlier late sent '+(p.late.length===1?'record.':'records.')
}
let timer=null,seconds=0,index=-1,running=false,anchor=0
function stop(){
  clearInterval(timer);timer=null;running=false;index=-1
  el('tour').hidden=true
  document.body.classList.remove('touring')
  document.body.removeAttribute('data-tour-compact')
}
function advance(t){
  seconds=Math.max(0,Math.min(90,t))
  let i=scenes.length-1
  while(i>0&&seconds<scenes[i][0])i--
  if(i!==index){
    index=i
    const [,view,sub,title,caption]=scenes[i]
    state.view=view;state[['trial','stage','pilot'][view]]=sub
    state.owner='all';state.group='all'
    render()
    el('chapter').textContent=(i+1)+' / '+scenes.length+' · '+title
    el('words').textContent=caption()
    el('prev').disabled=i===0
    el('next').disabled=i===scenes.length-1
    window.scrollTo(0,0)
  }
  el('elapsed').style.width=100*seconds/90+'%'
  if(seconds===90){running=false;el('pause').textContent='Replay'}
}
function start(){
  if(!available)return
  stop()
  el('tour').hidden=false
  document.body.classList.add('touring')
  document.body.setAttribute('data-tour-compact','')
  anchor=performance.now();running=true
  el('pause').textContent='Pause'
  advance(0)
  timer=setInterval(()=>{if(running)advance((performance.now()-anchor)/1000)},100)
  el('pause').focus({preventScroll:true})
}
el('play').onclick=start
el('pause').onclick=()=>{
  if(seconds===90)return start()
  running=!running
  anchor=performance.now()-seconds*1000
  el('pause').textContent=running?'Pause':'Resume'
}
el('end').onclick=()=>{stop();el('play').focus()}
function jump(by){
  const next=index+by
  if(next<0||next>=scenes.length)return
  anchor=performance.now()-scenes[next][0]*1000
  advance(scenes[next][0])
  // Preserve the paused state when manually moving between scenes.
  const focus=by===1?'next':'prev'
  if(el(focus).disabled)el('pause').focus()
  else el(focus).focus()
}
el('next').onclick=()=>jump(1)
el('prev').onclick=()=>jump(-1)
el('export').onclick=()=>{
  if(!available)return
  const blob=new Blob([JSON.stringify(model,null,2)+'\n'],{type:'application/json'})
  const u=URL.createObjectURL(blob), link=document.createElement('a')
  link.href=u;link.download='campaign-guard-evidence.json';link.click()
  setTimeout(()=>URL.revokeObjectURL(u),500)
}
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&timer!==null)el('end').click()})
document.addEventListener('click',ev=>{
  const button=ev.target.closest('button')
  if(!button)return
  if(button.id==='reload')location.reload()
  for(const key of ['view','trial','stage','pilot'])if(Object.hasOwn(button.dataset,key)&&available){
    const value=Number(button.dataset[key])
    const size=({view:3,trial:model.trials.length,stage:model.recovery.frames.length,pilot:model.pilot.length})[key]
    if(!Number.isInteger(value)||value<0||value>=size)return
    stop()
    state[key]=value;state.owner='all';state.group='all'
    render()
    document.querySelector('[data-'+key+'="'+state[key]+'"]')?.focus({preventScroll:true})
  }
})
main.addEventListener('change',ev=>{
  const select=ev.target
  if(!['owner','group'].includes(select.id))return
  state[select.id]=select.value
  render()
  el(select.id)?.focus({preventScroll:true})
})
render()
