'use strict'
const data=JSON.parse(document.getElementById('evidence').textContent)
const main=document.getElementById('content')
const state={view:0,trial:0,stage:2,pilot:0,owner:'all',group:'all'}
const e=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const tag=(v,c='')=>'<span class="tag '+c+'">'+e(v)+'</span>'
const header=(a,b,c)=>'<div class="eyebrow">'+e(a)+'</div><h1>'+e(b)+'</h1><p class="subtitle">'+e(c)+'</p>'
const options=(key,list,extra)=>'<div class="opts">'+list.map((n,i)=>'<button data-'+key+'="'+i+'" aria-pressed="'+(state[key]===i)+'">'+e(n)+'</button>').join('')+'<span class="clock">'+e(extra)+'</span></div>'
const note=(a,b,c='warn')=>'<div class="callout '+c+'"><h3>'+e(a)+'</h3><p>'+e(b)+'</p></div>'
const metric=(name,n,tail='',c='')=>'<div class="metric"><span>'+e(name)+'</span><div class="'+c+'">'+e(n)+' <small>'+e(tail)+'</small></div></div>'
const pair=(a,b)=>'<div class="pair"><span class="dim">'+e(a)+'</span><b>'+e(b)+'</b></div>'
const slot=(a,b)=>'<div class="slot"><strong>'+e(a)+'</strong><p>'+e(b)+'</p></div>'
const bar=(n,d,cl='')=>'<div class="track"><b class="'+cl+'" style="width:'+(d?100*n/d:0)+'%"></b></div>'
const table=(heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+
  (rows.length?rows.map(r=>'<tr>'+r.map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+heads.length+'">No matching rows in this stage.</td></tr>')+'</tbody></table></div>'
const detail=(title,text)=>'<details><summary>'+e(title)+'</summary><p>'+e(text)+'</p></details>'
function coverage(){
  const t=data.trials[state.trial],a=t.cached,b=t.direct
  const miss=a.missed.length,harm=a.harm.length
  const texts={
    late:['42 reviewed stops. One more is active.','A contact joined a known prospecting campaign after the snapshot and before the stop requests.',
      'L-NEW  /  R1-033  /  C1 remains active in the cached run.','Keep the original 42 in the review. Queue the newly discovered enrollment for a fresh decision.'],
    clean:['Both plans cover the original scope.','No membership changed between the snapshot and the requests.',
      'The cached plan needs fewer stop requests.','Building and refreshing the cache also costs reads. This run measures stop attempts only.'],
    after:['An enrollment arrives too late for either plan.','The same contact joins R1-033 after the last stop request in each simulation.',
      'Both plans leave L-NEW active.','A second scan can reveal this gap. Continuing enrollment controls are a separate decision.'],
    sibling:['Both plans stop a protected enrollment.','A conflicting enrollment shares the same campaign and contact as a reviewed target.',
      'Hold the entire pair before dispatch.','The two deliberately unguarded lab strategies both affect L-NEW. Require fresh review whenever the active siblings change.']
  }[t.kind]
  function strategy(title,r,cl){
    return '<div class="compare"><div class="split"><h3>'+e(title)+'</h3><strong>'+r.requests+' calls</strong></div>'+bar(r.requests,Math.max(a.requests,b.requests),cl)+
      '<p>'+r.eligibleStopped+' / '+t.eligible+' eligible stopped &nbsp; · &nbsp; '+r.missed.length+' missed &nbsp; · &nbsp; '+r.harm.length+' unintended</p></div>'
  }
  const owners=data.recovery.frames[0].owners
  const chart=owners.map(o=>{
    const extra=t.newRow&&o.id===t.newRow.owner
    return '<div class="owner"><span>'+e(o.id)+'</span><div class="cells">'+
      '<span class="cell">✓</span>'.repeat(o.target)+(extra?'<span class="cell '+(harm?'bad':'miss')+'">'+(harm?'×':'!')+'</span>':'')+
      '</div><span>'+o.target+' / '+(o.target+Number(!!extra&&!harm))+'</span></div>'
  }).join('')
  return header('01  /  Coverage test     •     Separate five-owner experiment',texts[0],texts[1])+
    options('trial',['Before dispatch','No change','After dispatch','Protected sibling'],t.contacts+' contacts  ·  '+t.approved+' approved campaigns')+
    '<div class="grid"><section class="panel"><div class="line"><h2>Cached plan by owner</h2>'+tag(harm?'Unsafe':miss?'Coverage held':'Scoped only',harm?'red':miss?'warn':'')+'</div>'+
    '<div class="split"><div class="big">'+a.reviewed+' <small>/ '+t.reviewed+' reviewed</small></div><div class="dim">'+a.eligibleStopped+' of '+t.eligible+' eligible stopped</div></div>'+
    '<div class="chart">'+chart+'</div><div class="legend"><span><i class="dot"></i>Reviewed stop</span>'+
    (harm?' <span>× Unintended stop</span>':miss?'<span><i class="dot orange"></i>Missed enrollment</span>':'')+
    '</div></section><section class="panel"><div class="split"><h2>Stop attempts</h2>'+tag('Lab scoring','gray')+'</div>'+
    strategy('Cached memberships',a,'')+strategy('Direct batches',b,'steel')+
    '<p class="hint">Counts include '+b.misses404+' direct requests with no matching lead. Inventory, validation and follow-up reads are excluded.</p>'+
    '</section></div>'+note(texts[2],texts[3],harm?'red':miss?'warn':'')+
    detail('How the comparison works','Both strategies start from the same lab records in separate runs. A test-only database check counts all effects. The direct strategy includes every approved campaign for each confirmed contact. It is an experiment, never an instruction to expand a reviewed stop.')
}
function visible(rows,owner,group){
  return rows.filter(r=>(owner==='all'||r.owner===owner)&&(group==='all'||(group==='open'?r.group==='target'&&r.state!=='verified':
    group==='late'?r.late:group==='verified'?r.state==='verified':r.group===group)))
}
function select(key,title,items){
  return '<select id="'+key+'" aria-label="'+e(title)+'">'+items.map(([val,txt])=>'<option value="'+e(val)+'"'+(state[key]===val?' selected':'')+'>'+e(txt)+'</option>').join('')+'</select>'
}
function recovery(){
  const r=data.recovery,f=r.frames[state.stage],c=f.counts
  const info=[
    ['Arcwell closes a deal.','Seven confirmed contacts have 42 cold outreach enrollments across five owners.',
      'Keep 15 enrollments active','Five onboarding, five expansion and five unrelated memberships are protected. One identity needs human review.'],
    ['The worker exits before saving a receipt.','A local child process exits after the simulated effect commits. The outbox survives.',
      'Read before retrying','The lab shows '+r.committed+' committed effect and '+r.uncertain+' uncertain operation. Zero stops have verified evidence at this point.'],
    ['Four owners recover. One is unavailable.','The restarted worker checks the uncertain effect. Replaying the same deal creates '+r.duplicates+' duplicate jobs.',
      'R5 needs access restored','Eight memberships remain unresolved. No other owner can take them over. Review access before releasing pending work.'],
    ['A queued step leaves during the outage.','The simulation injects one dispatch at T + 16 seconds while owner R5 is still unavailable.',
      'L51  /  R5-004  /  C5','Record the incident even if the enrollment later stops. This simulated dispatch provides no evidence of recipient delivery.'],
    ['All 42 are stopped. The late record remains.','Owner R5 is available again. The worker reads the remaining eight memberships back as stopped.',
      'Two items still need attention','Review L51’s earlier dispatch and the unresolved identity. Stopping future steps cannot undo an earlier action.']
  ][state.stage]
  const subset=visible(f.rows,state.owner,state.group)
  return header('02  /  Recovery replay     •     Arcwell     /     O7     /     Rev 18',info[0],info[1])+
    options('stage',r.frames.map(x=>x.label),'T + '+f.at+' s  ·  simulated time')+
    '<div class="stats">'+metric('Verified stops',c.verified,'/ '+c.target,'good')+metric('Unresolved',c.open,'',c.open?'hot':'')+
    metric('Protected',c.protected)+metric('Manual review',c.review)+metric('Late records',c.late,'',c.late?'hot':'')+'</div>'+
    '<div class="grid"><section class="panel"><div class="line"><h2>Reviewed stops by owner</h2>'+tag(f.decision,f.harm?'red':'warn')+'</div>'+
    f.owners.map(o=>'<div class="owners"><b>'+e(o.id)+'</b>'+bar(o.verified,o.target)+'<b>'+o.verified+' / '+o.target+'</b>'+
      tag(o.blocked?'No access':o.open?'Pending':'Verified',o.blocked?'warn':o.open?'gray':'')+'</div>').join('')+
    '</section><section class="panel"><div class="split"><h2>Worker evidence</h2>'+tag(state.stage?'Exit '+r.exit:'Local run','gray')+'</div>'+
    pair('Stop requests',f.stopCalls)+pair('Membership reads',f.reads)+pair('Unintended stops',f.harm)+
    '<p class="hint">Simplified lab readback. The two-owner pilot checks queue evidence separately.</p></section></div>'+
    note(info[2],info[3],state.stage===0?'':'warn')+
    '<section class="panel ledger"><div class="line"><h2>Enrollments <small id="shown">'+subset.length+' / '+f.rows.length+'</small></h2><div class="filters">'+
    select('owner','Owner',[['all','All owners'],...f.owners.map(o=>[o.id,o.id])])+
    select('group','Outcome',[['all','All outcomes'],['open','Unresolved'],['verified','Verified'],['preserved','Protected'],['review','Manual review'],['late','Late record']])+
    '</div></div>'+table(['Enrollment','Owner','Campaign','Contact','Purpose','Decision','Late'],subset.map(m=>[m.id,m.owner,m.campaign,m.contact,m.purpose,m.state,m.late?'Yes':'—']))+'</section>'
}
function pilot(){
  const p=data.pilot[state.pilot],title=['Three verified stops. A fourth needs review.','A pending approval blocks verification.','Owner B is unavailable. Two stops stay open.','The reviewed scope is complete.'][state.pilot]
  const evidence=[
    ['New enrollment','A / P1 / C2 / M9 appeared on the second sweep. Keep it outside the three reviewed targets until a fresh decision.'],
    ['Approval required','M1 has a pending approval in P1. C1 in P2 has separate evidence and remains verified.'],
    ['Owner access required','Hold M2 and M3. Recheck authorization and collect fresh evidence for B.'],
    ['Review stays open','M7 and M8 remain manual decisions. A clean target count cannot resolve identity or campaign purpose.']
  ][state.pilot]
  return header('03  /  Pilot evidence     •     Lab     /     OP1     /     Rev 7',title,
    'Two simulated sweeps check enrollments, scheduled steps, pending approvals and sent history.')+
    options('pilot',['Second scan','Pending approval','Lost access','Baseline'],p.requests+' page requests  ·  '+p.asOf.slice(11,19)+' UTC')+
    '<div class="stats">'+metric('Verified stops',p.verified,'/ '+p.expected,'good')+metric('Unresolved',p.unresolved)+metric('Protected unchanged',p.protected)+metric('Manual review',p.manual)+metric('Late records',p.late.length,'',p.late.length?'hot':'')+'</div>'+
    '<div class="grid"><section class="panel"><div class="line"><h2>Frozen review</h2>'+tag(p.coverage,p.coverage==='COMPLETE'?'':'warn')+'</div>'+
    table(['ID','Owner','Campaign','Contact','Outcome'],p.rows.map(m=>[m.id,m.owner,m.campaign,m.contact,
      m.reasons.length?(m.group==='TARGET'?'Unresolved':'Unconfirmed'):m.group==='TARGET'?'Verified':m.group==='REVIEW'?'Manual review':'Protected']))+
    '</section><section class="panel"><div class="line"><h2>Next action</h2>'+tag(p.attention?'Attention':'Clear',p.attention?'warn':'')+'</div>'+
    slot(evidence[0],evidence[1])+slot('Late sent records',p.late.length?p.late.join(', ')+' remains in the history. This cannot establish delivery.':'None observed in the available evidence.')+
    pair('New enrollments',p.discoveries.length)+pair('Incomplete groups',p.gaps.length)+
    detail('Inspect evidence and exceptions',[...p.discoveries,...p.newCampaigns,...p.gaps,...p.timingUnknown,...p.rows.filter(r=>r.reasons.length).map(r=>r.id+' '+r.reasons.join(', '))].join(' · ')||'No additional gaps in these observations.')+'</section></div>'
}
function render(){
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.view===state.view)))
  main.innerHTML=[coverage,recovery,pilot][state.view]()
}
document.addEventListener('click',ev=>{
  const b=ev.target.closest('button')
  if(!b)return
  for(const key of ['view','stage','trial','pilot'])if(b.dataset[key]!==undefined){
    state[key]=Number(b.dataset[key])
    if(key==='stage'){state.owner='all';state.group='all'}
    render()
    const current=document.querySelector('[data-'+key+'="'+state[key]+'"]')
    if(current)current.focus({preventScroll:true})
    return
  }
})
main.addEventListener('change',ev=>{
  const key=ev.target.id
  if(key==='owner'||key==='group'){
    state[key]=ev.target.value
    render()
    document.getElementById(key).focus({preventScroll:true})
  }
})
document.getElementById('export').addEventListener('click',()=>{
  const file=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'})
  const url=URL.createObjectURL(file),a=document.createElement('a')
  a.href=url;a.download='campaign-guard-simulation.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),500)
})
render()

// The tour navigates previously computed evidence. It issues no requests.
const el=id=>document.getElementById(id)
let timer=null,seconds=0,which=-1,running=false,anchor=0
function showScene(n){
  const [,view,sub,name,words]=data.cues[n]
  which=n
  state.view=view
  state[['trial','stage','pilot'][view]]=sub
  state.owner='all';state.group='all'
  render()
  el('chapter').textContent=String(n+1).padStart(2,'0')+' / '+data.cues.length+'    •    '+name
  el('words').textContent=words
  el('prev').disabled=n===0
  el('next').disabled=n===data.cues.length-1
  window.scrollTo(0,0)
}
function update(t){
  seconds=Math.min(90,Math.max(0,t))
  let n=0
  while(n+1<data.cues.length&&seconds>=data.cues[n+1][0])n++
  if(which!==n)showScene(n)
  el('elapsed').style.width=seconds/90*100+'%'
  if(seconds>=90){running=false;el('pause').textContent='Replay'}
}
function stopTour(){
  clearInterval(timer);timer=null;running=false;which=-1
  el('tour').hidden=true
  document.body.classList.remove('touring')
}
function startTour(){
  stopTour()
  el('tour').hidden=false
  document.body.classList.add('touring')
  running=true;anchor=performance.now();update(0)
  el('pause').textContent='Pause'
  timer=setInterval(()=>{if(running)update((performance.now()-anchor)/1000)},100)
  el('pause').focus({preventScroll:true})
}
el('play').onclick=startTour
el('end').onclick=()=>{stopTour();el('play').focus()}
el('pause').onclick=()=>{
  if(seconds>=90){startTour();return}
  running=!running
  anchor=performance.now()-seconds*1000
  el('pause').textContent=running?'Pause':'Resume'
}
function jump(n){
  if(n<0||n>=data.cues.length)return
  const t=data.cues[n][0]
  anchor=performance.now()-t*1000
  update(t)
  el('pause').textContent=running?'Pause':'Resume'
}
el('prev').onclick=()=>jump(which-1)
el('next').onclick=()=>jump(which+1)
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&timer!==null)el('end').click()})
document.addEventListener('click',ev=>{
  if(timer!==null&&ev.target.closest('[data-view],[data-stage],[data-trial],[data-pilot]'))stopTour()
},true)
