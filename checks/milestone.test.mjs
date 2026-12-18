import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {fixture, lab} from '../lab/fake-fuse.mjs'
import {inventory} from '../src/capabilities.ts'
import {createSession, runScenario, runSnapshotComparison, decide} from '../src/guard.ts'
import {snapshotPlan} from '../src/plan.ts'
import {scoreTrials} from '../src/trials.ts'
import {decisionRecord, renderDay2} from '../src/report.ts'
import {simulate} from '../src/scenarios.ts'

const writes = lab => lab.trace().filter(c => c.op === 'stop')
const get = (h,o) => decide(scoreTrials(h,o).summary)
const caps = {key:'cross_owner_action',publicState:'DOCUMENTED',publicRef:'F3',
  workspaceState:'UNKNOWN',workspaceRef:null}

// Entirely invented native-shaped fixtures. These are inputs to scoring tests only.
function trial(kind) {
  const healthy = kind === 'healthy'
  const suffix = healthy ? '1' : '2'
  return {kind,ref:'T-' + suffix,eventRef:'EV-' + suffix,runRef:'RUN-' + suffix,source:'AUTHORIZED_NATIVE',
    reviewed:true,isolated:true,baselineComplete:true,triggerObserved:true,readbackComplete:true,
    windowComplete:true,nativeLossProven:!healthy,operatorViewComplete:true,attributionConfirmed:true,
    actorConfirmed:true,negativeControl:'unchanged', recovery:'untested',
    restoration:healthy ? 'untested' : 'confirmed',
    utc:{start:'2030-01-01T01:00:00.000Z',transition:'2030-01-01T01:01:00.000Z',
      execution:'2030-01-01T01:02:00.000Z',end:'2030-01-01T01:03:00.000Z'},
    rows:Array.from({length:8},(_,i) => ({
      member:'M' + (i + 1),before:'active',after:i < 3 ? 'stopped' : 'active',
      pending:i >= 3,late:false,visible:'accurate',controlQueueChanged:i < 3 ? null : false
    }))}
}

test('capabilities fill missing rows and reject duplicate, unknown and unsourced claims',()=>{
  const rows = inventory([caps]).inventory
  assert.equal(rows.length,9)
  assert.equal(rows[0].key,'won_trigger')
  assert.equal(rows[0].publicState,'UNKNOWN')
  assert.equal(rows[0].workspaceState,'UNKNOWN')
  for (const entries of [[caps,caps],[{...caps,key:'wrong'}],[{...caps,publicRef:null}],
    [{...caps,workspaceState:'OBSERVED'}],[{...caps,workspaceState:'OBSERVED',workspaceRef:'F3'}]])
    assert.throws(() => inventory(entries),/Invalid sanitized/)
  assert.equal(inventory([{...caps,workspaceState:'CONTRADICTED',workspaceRef:'T-14'}])
    .inventory.find(r => r.key === caps.key).workspaceRef,'T-14')
})
test('MCP documentation and ALL_MEMBERS visibility cannot establish cross-owner action',()=>{
  assert.equal(inventory([caps]).inventory.find(r => r.key === caps.key).workspaceState,'UNKNOWN')
  assert.throws(() => inventory([{...caps,visibility:'ALL_MEMBERS'}]),/Invalid sanitized/)
  assert.throws(() => inventory([{...caps,workspaceState:'OBSERVED',workspaceRef:'ALL_MEMBERS'}]),/Invalid sanitized/)
})
test('preview neither calls the port nor reserves a revision',async()=>{
  const x = fixture(), f = lab(x), session = createSession()
  assert.equal((await session.runScenario({...x,mode:'preview'},f.port)).status,'PREVIEW')
  assert.deepEqual(f.trace(),[])
  assert.equal((await session.runScenario(x,f.port)).status,'VERIFIED_SCOPE')
  assert.equal(writes(f).length,4)
})
test('concurrent and later duplicates share one result including partial work',async()=>{
  const x = fixture(), f = lab(x,{offline:['B']}), session = createSession()
  const reordered = {...x,owners:['B','A'],baseline:[...x.baseline].reverse()}
  const calls = await Promise.all([session.runScenario(x,f.port),session.runScenario(reordered,f.port)])
  assert.deepEqual(calls[0],calls[1])
  assert.deepEqual(calls[1].unresolved,['M2','M3'])
  calls[0].unresolved.length = 0
  assert.deepEqual(await session.runScenario(structuredClone(x),f.port),calls[1])
  assert.equal(writes(f).length,2)
  const conflict = structuredClone(x)
  conflict.policy[0].approved = false
  assert.deepEqual((await session.runScenario(conflict,f.port)).reasons,['CONFLICTING_REVISION'])
  assert.equal(writes(f).length,2)
})
test('a newer reopen holds a stale win including a queued win',async()=>{
  const x = fixture(), f = lab(x)
  const newer = {...x,event:{...x.event,revision:8,previousWon:true,won:false}}
  const session = createSession()
  assert.equal((await session.runScenario(newer,f.port)).status,'NOOP')
  assert.deepEqual((await session.runScenario(x,f.port)).reasons,['STALE_REVISION'])
  const other = createSession()
  const [win,reopen] = await Promise.all([other.runScenario(x,f.port),other.runScenario(newer,f.port)])
  assert.equal(win.status,'BLOCKED')
  assert.equal(reopen.status,'NOOP')
  assert.deepEqual(f.trace(),[])
})
test('same event can execute in a fresh simulator session',async()=>{
  const x = fixture(), a = lab(x), b = lab(x)
  await runScenario(x,a.port)
  await runScenario(x,a.port)
  await runScenario(x,b.port)
  assert.equal(writes(a).length,4)
  assert.equal(writes(b).length,4)
})
test('snapshot-only and direct plans diverge on a newly enrolled alias',async()=>{
  const x = fixture()
  const enrollment = {...x.baseline[0],contactId:x.contacts[1].id,id:'ALT_NEW'}
  const directLab = lab(x,{additional:[enrollment]})
  const snapshotLab = lab(x,{additional:[enrollment]})
  assert.equal(snapshotPlan(x).length,3)
  const direct = await runScenario(x,directLab.port)
  const snapshot = await runSnapshotComparison(x,snapshotLab.port)
  const stopped = f => f.truth().filter(m => m.state === 'stopped').map(m => m.id).sort()
  assert.deepEqual(direct.verified,['ALT_NEW','M1','M2','M3'])
  assert.deepEqual(snapshot.verified,['M1','M2','M3'])
  assert.deepEqual(snapshot.unresolved,['ALT_NEW'])
  assert.deepEqual(stopped(directLab),direct.verified)
  assert.deepEqual(stopped(snapshotLab),snapshot.verified)
  assert.deepEqual([directLab,snapshotLab].map(f => writes(f).map(w => w.status)),
    [[204,204,204,204],[204,204,204]])
})
test('no observed targets means no coverage claim or percentage',async()=>{
  const x = fixture()
  x.baseline = x.baseline.filter(m => ['M4','M5','M6','M7','M8'].includes(m.id))
  const r = await runScenario(x,lab(x).port)
  assert.deepEqual(r.proposed,[])
  assert.ok(r.reasons.includes('ZERO_OBSERVED_TARGETS'))
  assert.ok(!JSON.stringify(r).includes('%'))
  const scenarios = await simulate()
  const text = renderDay2(decisionRecord({source:'UNTESTED',reviewed:false,isolated:false}),
    {...scenarios,reports:[{...r,scenario:'empty',explanation:'Zero observed targets.',stopRequests:4,acceptedWrites:0}]})
  assert.match(text,/empty \| VERIFIED_SCOPE \| 0 \/ 0/)
  assert.match(text,/no targets were observed/)
  assert.doesNotMatch(text,/100%|account safe/i)
})
test('invalid campaign, read loss and incomplete pages stay local to one owner',async()=>{
  for (const options of [{removed:['A-BAD','P1']},{blind:['A']},{partial:['A']}]) {
    const x = fixture(), f = lab(x,options)
    const r = await runScenario(x,f.port)
    assert.deepEqual(r.gaps,['A'])
    assert.deepEqual(r.verified,['M2','M3'])
    assert.deepEqual(r.unresolved,['M1'])
    assert.ok(writes(f).some(w => w.owner === 'B'))
  }
})
test('malformed reads, foreign rows, incomplete inventory and provider exceptions fail closed',async()=>{
  for (const inject of [
    p => ({inventory:async o => o === 'A' ? {status:200,campaigns:[]} : p.inventory(o)}),
    p => ({inventory:async o => o === 'A' ? {...await p.inventory(o),complete:false} : p.inventory(o)}),
    p => ({inspect:async o => o === 'A' ? {status:200,complete:true,members:null,queue:[]} : p.inspect(o)}),
    p => ({inspect:async o => o === 'A' ? {...await p.inspect(o),members:fixture().baseline} : p.inspect(o)}),
    p => ({stop:async (...a) => {if (a[0] === 'A') throw new Error('private@example.invalid'); return p.stop(...a)}}),
    p => ({stop:async (...a) => a[0] === 'A' ? {status:204,invalid:true} : p.stop(...a)}),
  ]) {
    const x = fixture(), f = lab(x), p = {...f.port,...inject(f.port)}
    const r = await runScenario(x,p)
    assert.deepEqual(r.gaps,['A'])
    assert.deepEqual(r.verified,['M2','M3'])
    assert.deepEqual(r.unresolved,['M1'])
    assert.doesNotMatch(JSON.stringify(r),/private@example/)
  }
})
test('colliding newly observed IDs invalidate both owners',async()=>{
  const x = fixture(), f = lab(x,{additional:[
    {...x.baseline[0],contactId:'C2',id:'COLLISION'},
    {...x.baseline[1],contactId:'C4',id:'COLLISION'}
  ]})
  const r = await runScenario(x,f.port)
  assert.deepEqual(r.gaps,['A','B'])
  assert.deepEqual(r.verified,[])
  assert.deepEqual(r.unresolved,['COLLISION','M1','M2','M3'])
})
test('ambiguous baseline pairs are rejected before touching the port',async()=>{
  const x = fixture(), f = lab(x)
  x.baseline.push({...x.baseline[0],id:'OTHER'})
  assert.equal((await runScenario(x,f.port)).status,'BLOCKED')
  assert.deepEqual(f.trace(),[])
})
test('both pending statuses block verification and a late send survives recovery',async()=>{
  const x = fixture(), f = lab(x,{pending:['M1','M3'],late:['M2']})
  const r = await runScenario(x,f.port)
  assert.deepEqual(r.unresolved,['M1','M3'])
  assert.deepEqual(r.verified,['M2'])
  assert.deepEqual(r.pending,['Q-M1','Q-M3'])
  assert.deepEqual(r.late,['Q-M2'])
})
test('unobserved controls remain unverified and collateral harm takes precedence',async()=>{
  const x = fixture(), f = lab(x,{blind:['B'],harm:['M4'],partial:['A']})
  const r = await runScenario(x,f.port)
  assert.equal(r.status,'UNSAFE')
  assert.deepEqual(r.unintended,['M4'])
  assert.deepEqual(r.controlChanged,['M4'])
  assert.deepEqual(r.controlUnverified,['M4','M5','M6','M7','M8'])
  assert.deepEqual(r.controlObservedUnchanged,[])
  assert.deepEqual(r.unresolved,['M1','M2','M3'])
})
test('evidence gates reject simulated promotion, mixed sources and unreviewed records',()=>{
  const h = trial('healthy'), o = trial('outage')
  assert.equal(get({...h,source:'SIMULATED'},{...o,source:'SIMULATED'}),'UNKNOWN')
  assert.equal(get({...h,source:'SIMULATED'},o),'UNKNOWN')
  assert.equal(get({...h,reviewed:false},o),'UNKNOWN')
  assert.equal(get(h,{...o,isolated:false}),'UNKNOWN')
})
test('a token-only outage does not establish a native outage',()=>{
  const h = trial('healthy'), o = {...trial('outage'),nativeLossProven:false}
  o.rows[1].after = 'blocked'
  assert.equal(get(h,o),'UNKNOWN')
  assert.ok(scoreTrials(h,o).scored[1].missing.includes('NATIVE_ACCESS_LOSS'))
})
test('native-shaped cases exercise STOP, BUILD and reporting-only NARROW',()=>{
  const h = trial('healthy'), o = trial('outage')
  assert.equal(get(h,o),'STOP')
  const fail = structuredClone(h)
  fail.rows[0].after = 'active'
  fail.rows[0].pending = true
  assert.equal(get(fail,o),'BUILD')
  o.rows[1].after = 'blocked'
  o.rows[1].pending = true
  o.rows[1].visible = 'missing'
  const {scored} = scoreTrials(h,o)
  assert.equal(scored[1].effect,'PASS')
  assert.equal(scored[1].reporting,'FAIL')
  assert.deepEqual(scored[1].blocked,['M2'])
  assert.equal(get(h,o),'NARROW')
})
test('strict evidence schemas reject extra fields, duplicates and inconsistent cases',()=>{
  for (const mutate of [
    h => h.isolated = 'true', h => h.rows.pop(), h => h.rows[7].member = 'M7',
    h => h.rows[7].member = 'M9', h => h.rows[0].sent = true, h => h.rows[0].after = 'blocked',
    h => h.rows[2].controlQueueChanged = false, h => h.utc.end = h.utc.start,
    h => h.utc.execution = '2030-02-30T01:02:00.000Z',
    h => h.ref = 'person@example.invalid', h => h.verdict = 'STOP',
    h => h.ref = 'T-2', h => h.runRef = 'RUN-2', h => h.eventRef = 'EV-2'
  ]) {
    const h = trial('healthy')
    mutate(h)
    assert.throws(() => scoreTrials(h,trial('outage')), /Invalid sanitized/)
  }
})
test('missing pages, attribution, queue observations, controls or operator access force UNKNOWN',()=>{
  for (const mutate of [
    h => h.readbackComplete = false, h => h.triggerObserved = false, h => h.attributionConfirmed = false,
    h => h.actorConfirmed = false, h => h.windowComplete = false, h => h.rows[0].after = 'unknown',
    h => h.rows[0].pending = null, h => h.rows[0].late = null, h => h.utc.end = null,
    h => h.negativeControl = 'changed', h => h.rows[6].controlQueueChanged = null,
    h => h.operatorViewComplete = false, h => h.rows[0].visible = 'unknown',
    h => h.baselineComplete = false, h => h.rows[6].before = 'unknown'
  ]) {
    const h = trial('healthy')
    mutate(h)
    assert.equal(get(h,trial('outage')),'UNKNOWN')
  }
})
test('an inconclusive trial still flags observed harm',async()=>{
  const h = trial('healthy'), o = trial('outage')
  h.readbackComplete = false
  h.rows[3].after = 'stopped'
  h.rows[4].controlQueueChanged = true
  const result = scoreTrials(h,o)
  assert.equal(decide(result.summary),'UNKNOWN')
  assert.deepEqual(result.scored[0].harm,['M4','M5'])
  assert.match(renderDay2(decisionRecord(result.summary,result.scored),await simulate()),
    /Observed control changes — M4, M5/)
})

function cliWorkspace(t) {
  const temp = mkdtempSync(join(tmpdir(),'guard-cli-'))
  t.after(() => rmSync(temp,{recursive:true,force:true}))
  const root = fileURLToPath(new URL('../',import.meta.url))
  for (const dir of ['src','lab','fixtures','checks']) cpSync(join(root,dir),join(temp,dir),{recursive:true})
  cpSync(join(root,'package.json'),join(temp,'package.json'))
  mkdirSync(join(temp,'private'))
  writeFileSync(join(temp,'offline.mjs'),`
    import net from 'node:net'
    import http from 'node:http'
    import https from 'node:https'
    import dns from 'node:dns'
    import dgram from 'node:dgram'
    const deny = () => { process.stderr.write('NETWORK_ATTEMPT\\n'); process.exit(73) }
    globalThis.fetch = deny
    net.Socket.prototype.connect = deny
    http.request = http.get = https.request = https.get = deny
    dns.lookup = dns.resolve = dns.promises.lookup = dns.promises.resolve = deny
    dgram.createSocket = deny
  `)
  const write = (name,value) => writeFileSync(join(temp,'private',name),JSON.stringify(value))
  const read = path => readFileSync(join(temp,'reports',path),'utf8')
  const run = (...args) => spawnSync(process.execPath,['--import','./offline.mjs',...args],
    {cwd:temp,encoding:'utf8',env:{...process.env,FUSE_TOKEN:'fake-private-secret@example.invalid'}})
  return {temp,write,read,run}
}

test('default reports and demo are deterministic, offline and ignore private evidence',t=>{
  const c = cliWorkspace(t)
  c.write('healthy.json',trial('healthy'))
  c.write('outage.json',trial('outage'))
  c.write('capabilities.json',[{...caps,workspaceState:'OBSERVED',workspaceRef:'T-14'}])
  function runDefaults() {
    for (const args of [['src/cli.ts','day1'],['src/cli.ts','day2'],['src/demo.ts','--json'],
      ['--test','checks/kit.test.mjs','checks/acceptance.test.mjs'],['checks/check-reports.mjs']]) {
      const result = c.run(...args)
      assert.equal(result.status,0,result.stderr)
      assert.doesNotMatch(result.stdout + result.stderr,/fake-private-secret|NETWORK_ATTEMPT/)
    }
    return ['day-1.md','day-2.md','decision.json','scenarios.json','capabilities.json'].map(c.read)
  }
  const a = runDefaults()
  assert.deepEqual(runDefaults(),a)
  assert.ok(a.every(s => !s.includes('fake-private-secret') && !s.includes('T-14')))
  assert.equal(JSON.parse(c.read('decision.json')).verdict,'UNKNOWN')
  assert.ok(JSON.parse(c.read('decision.json')).trials.every(p => p.ref === null))
})
test('reviewed input is explicit and a failed retry invalidates a previous positive outcome',t=>{
  const c = cliWorkspace(t)
  c.write('healthy.json',trial('healthy'))
  c.write('outage.json',trial('outage'))
  assert.equal(c.run('src/cli.ts','day2').status,0)
  assert.equal(c.run('src/cli.ts','day2','--reviewed').status,0)
  assert.equal(JSON.parse(c.read('reviewed/decision.json')).verdict,'STOP')
  assert.equal(JSON.parse(c.read('decision.json')).verdict,'UNKNOWN')
  const marker = 'injected-secret@example.invalid'
  for (const bad of ['{' + marker, JSON.stringify({...trial('healthy'),ref:marker})]) {
    writeFileSync(join(c.temp,'private','healthy.json'),bad)
    const result = c.run('src/cli.ts','day2','--reviewed')
    assert.equal(result.status,1)
    const output = result.stdout + result.stderr + c.read('reviewed/day-2.md') + c.read('reviewed/decision.json')
    assert.ok(!output.includes(marker))
    assert.match(result.stderr,/Invalid sanitized evidence/)
    assert.equal(JSON.parse(c.read('reviewed/decision.json')).verdict,'UNKNOWN')
    assert.doesNotMatch(c.read('reviewed/day-2.md'),/\*\*STOP\*\*/)
  }
})
test('missing and symlinked inputs fail without following links or falling back',t=>{
  const c = cliWorkspace(t)
  let r = c.run('src/cli.ts','day2','--reviewed')
  assert.equal(r.status,1)
  assert.match(r.stderr,/Invalid sanitized/)
  c.write('outage.json',trial('outage'))
  const outside = join(c.temp,'other.json')
  writeFileSync(outside,JSON.stringify(trial('healthy')))
  symlinkSync(outside,join(c.temp,'private','healthy.json'))
  r = c.run('src/cli.ts','day2','--reviewed')
  assert.equal(r.status,1)
  assert.equal(JSON.parse(c.read('reviewed/decision.json')).verdict,'UNKNOWN')
})
test('report output cannot follow a symlinked reports directory',t=>{
  const c = cliWorkspace(t)
  symlinkSync(join(c.temp,'private'),join(c.temp,'reports'),'dir')
  assert.equal(c.run('src/cli.ts','day2').status,1)
  assert.throws(() => readFileSync(join(c.temp,'private','decision.json')))
})

test('inventory intersection occurs before applying the 50-campaign limit',async()=>{
  const x = fixture()
  for (let i = 0; i < 50; i++) x.policy.push({...x.policy[0],id:'EX' + String(i).padStart(2,'0')})
  const f = lab(x,{inventory:x.policy.filter(p => p.id !== 'EX00')})
  const r = await runScenario(x,f.port)
  assert.deepEqual(r.gaps,['A'])
  assert.deepEqual(writes(f).filter(w => w.owner === 'A').map(w => w.campaignIds.length),[50,50])
  assert.deepEqual(r.verified,['M1','M2','M3'])
})

test('a reopen arriving during a stop lets the in-flight attempt finish but holds later writes',async()=>{
  const x = fixture(), f = lab(x), session = createSession()
  const entered = Promise.withResolvers(), release = Promise.withResolvers()
  const port = {...f.port,async stop(...args) {
    entered.resolve()
    await release.promise
    return f.port.stop(...args)
  }}
  const older = session.runScenario(x,port)
  await entered.promise
  const reopen = session.runScenario({...x,event:{...x.event,revision:8,previousWon:true,won:false}},port)
  release.resolve()
  const [first,second] = await Promise.all([older,reopen])
  assert.equal(second.status,'NOOP')
  assert.equal(first.status,'PARTIAL')
  assert.equal(writes(f).length,1)
  assert.deepEqual(first.verified,['M1'])
  assert.deepEqual(first.unresolved,['M2','M3'])
})

test('harm visible in a membership read survives a malformed queue response',async()=>{
  const x = fixture(), f = lab(x,{harm:['M4']})
  const r = await runScenario(x,{...f.port,async inspect(owner) {
    const read = await f.port.inspect(owner)
    return owner === 'A' ? {...read,queue:null} : read
  }})
  assert.equal(r.status,'UNSAFE')
  assert.deepEqual(r.unintended,['M4'])
  assert.deepEqual(r.verified,['M2','M3'])
})

test('supplied synthetic examples are valid inputs and stay under a separate heading',async()=>{
  const example = kind => JSON.parse(readFileSync(new URL('../examples/' + kind + '-simulated.json',import.meta.url),'utf8'))
  const result = scoreTrials(example('healthy'),example('outage'))
  const record = decisionRecord(result.summary,result.scored)
  assert.equal(record.verdict,'UNKNOWN')
  const text = renderDay2(record,await simulate())
  const [native, imported] = text.split('## Imported simulation evidence')
  assert.match(native,/healthy — unexecuted/)
  assert.doesNotMatch(native,/T-1|T-2/)
  assert.match(imported,/T-1 \(SIMULATED\)/)
})

test('a native outage with unconfirmed restoration cannot drive a positive decision',()=>{
  const result = scoreTrials(trial('healthy'),{...trial('outage'),restoration:'untested'})
  assert.equal(decide(result.summary),'UNKNOWN')
  assert.ok(result.scored[1].missing.includes('RESTORATION_CONFIRMATION'))
})
