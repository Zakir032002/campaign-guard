import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {get} from '../src/report.ts'
// Offline controller tests use a minimal DOM double. Exercise layout in a browser too.
const page=get('Campaign-Guard-Operator.html')
const read=JSON.parse(page.split('id="evidence" type="application/json">')[1].split('</script>')[0])
function run(js){
  const nodes={}
  const element=id=>nodes[id]??={textContent:id==='evidence'?JSON.stringify(read):'',style:{},classList:{add(){},remove(){}},addEventListener(){},focus(){}}
  const ctx={document:{getElementById:element,body:element('body'),querySelectorAll:()=>[],addEventListener(){}},
    window:{scrollTo(){}},setInterval:()=>1,clearInterval(){},performance:{now:()=>0}}
  return runInNewContext(get('web/view.js')+'\n'+js,ctx,{timeout:1000})
}
test('HTML carries identical evidence with no external scripts or network connection',()=>{
  assert.deepEqual(read,JSON.parse(get('examples/evidence.json')))
  assert.match(page,/connect-src 'none'/)
  assert.doesNotMatch(page,/\b(?:src|href)=["']https?:|\bfetch\s*\(|WebSocket\(/i)
})
test('opening panel distinguishes 42 reviewed from 43 eligible',()=>{
  const text=run('main.innerHTML')
  assert.match(text,/42 of 43 eligible stopped/)
  assert.match(text,/Coverage held/)
  assert.match(text,/L-NEW/)
})
test('R5 filter and unchanged original counts',()=>{
  const text=run("Object.assign(state,{view:1,stage:2,owner:'R5',group:'open'});render();main.innerHTML")
  assert.match(text,/8 \/ 58/)
  assert.match(text,/34 <small>\/ 42/)
  assert.equal((text.match(/<td>R5<\/td>/g)||[]).length,8)
})
test('post-recovery late filter keeps one verified row visible',()=>{
  assert.equal(run("visible(data.recovery.frames[4].rows,'all','late').map(r=>r.id).join()"),'L51')
})
test('manual and protected lists keep their own counts',()=>{
  assert.equal(run("visible(data.recovery.frames[4].rows,'all','review').length"),1)
  assert.equal(run("visible(data.recovery.frames[4].rows,'all','preserved').length"),15)
})
test('pilot exceptions remain visible',()=>{
  const text=run('state.view=2;render();main.innerHTML')
  assert.match(text,/M9/)
  assert.match(text,/A\/P1\/S1/)
  assert.match(text,/HELD/)
})
test('decision detail is escaped before rendering',()=>{
  assert.equal(run("e('<img onerror=test>')"),'&lt;img onerror=test&gt;')
})
test('tour is exactly 90 seconds with 12 ordered, reachable cues',()=>{
  assert.equal(read.cues.length,12)
  assert.equal(read.cues[0][0],0)
  read.cues.forEach(([at,v,s],i)=>{
    assert.ok(at>(read.cues[i-1]?.[0]??-1)&&at<90)
    assert.ok([read.trials,read.recovery.frames,read.pilot][v][s])
  })
  assert.equal(run("startTour();update(90);[running,which,el('pause').textContent].join()"),'false,11,Replay')
})
test('changing scenes resets old filters and cannot change saved evidence',()=>{
  assert.equal(run("const old=JSON.stringify(data);state.owner='R5';startTour();jump(7);stopTour();state.owner==='all'&&old===JSON.stringify(data)"),true)
})
