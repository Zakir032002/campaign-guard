import assert from 'node:assert/strict'
import { fork, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { decide } from '../../src/decision.ts'
import { compareParent } from '../src/bridge.ts'
import { trace, spy } from '../src/demo.ts'
import { Ledger } from '../src/ledger.ts'
import { processSignal, strategy } from '../src/orchestrate.ts'
import { baseline, change, clock, pairFault, pilot } from '../src/samples.ts'
import { FixtureReader, ReplayReader } from '../src/source.ts'
import { fromFlow, projectOpportunity, projectSignal, utc } from '../src/salesforce.ts'

const root = fileURLToPath(new URL('..',import.meta.url))
const temp = t => {
  const dir = mkdtempSync(join(tmpdir(),'guard34-test-'))
  t.after(() => rmSync(dir,{force:true,recursive:true}))
  return dir
}
function openLedger(t,path = ':memory:') {
  const ledger = new Ledger(path)
  if (t) t.after(() => ledger.close())
  return ledger
}
function adapter(capture = baseline(), overrides = {}) {
  const source = new FixtureReader(pilot,capture)
  return {identity:source.identity,source:source.source,readSignal:source.readSignal.bind(source),
    readCurrent:source.readCurrent.bind(source),readScope:source.readScope.bind(source),...overrides}
}
const run = (ledger, capture = baseline(), settings = {}) => processSignal({
  ledger,pilot,reader:adapter(capture),deliveryId:capture.signal.deliveryId,
  clock,day2Decision:'UNKNOWN',...settings
})
const ids = preview => [preview.candidates,preview.preserved,preview.review]
const reasons = p => Object.fromEntries(p.rows.map(m => [m.id,m.reason]))

test('normalizes projected Flow and Opportunity fields and reproduces parent membership decisions',async t=>{
  const capture = baseline()
  const actor = {providerOrgId:'provider-org',providerActorId:'provider-user'}
  const bindings = {actor,identity:pilot.identity,opportunityProviderId:'provider-opportunity',
    accountAliases:new Map([['provider-account','ACME']]),signalAliases:new Map([['provider-event','E7']])}
  capture.signal = projectSignal(actor,bindings,{Id:'provider-event',OpportunityRef__c:'provider-opportunity',
    PriorAccountRef__c:'provider-account',AccountRef__c:'provider-account',PriorWon__c:false,Won__c:true,Revision__c:7})
  capture.current = projectOpportunity(actor,bindings,{Id:'provider-opportunity',AccountId:'provider-account',
    IsWon:true,CG_Revision__c:7,SystemModstamp:'2026-12-18T10:00:00.000+0100'})
  let hasParent = true
  try { readFileSync(new URL('../../fixtures/two-owners.json',import.meta.url)) }
  catch (err) { if (err.code !== 'ENOENT') throw err; hasParent = false }
  assert.equal(compareParent(),hasParent ? 'PARENT_FIXTURE_MATCHED' : 'PARENT_FIXTURE_MISSING')
  const {preview:p,receipt} = await run(openLedger(t),capture)
  assert.equal(receipt.classification,'ACCEPTED')
  assert.deepEqual(ids(p),[['M1','M2','M3'],['M4','M5','M6'],['M7','M8']])
  assert.deepEqual(p.totals,{observed:8,people:4,candidates:3,candidatePeople:2,preserved:3,review:2})
  assert.deepEqual(reasons(p),{M1:'ACCOUNT_AND_POLICY_MATCH',M2:'ACCOUNT_AND_POLICY_MATCH',
    M3:'ACCOUNT_AND_POLICY_MATCH',M4:'PROTECTED_PURPOSE',M5:'PROTECTED_PURPOSE',M6:'OTHER_ACCOUNT',
    M7:'UNCONFIRMED_IDENTITY',M8:'UNAPPROVED_CAMPAIGN'})
})
test('a foreign identity or unapproved delivery never opens the reader; foreign content cannot advance the pilot',async t=>{
  const capture = baseline(), ledger = openLedger(t)
  let reads = 0
  const probe = adapter(capture,{readSignal:async () => {reads++; return capture.signal}})
  for (const patch of [{deliveryId:'FOREIGN'},
    {reader:{...probe,identity:{...pilot.identity,actorId:'OTHER_ACTOR'}}},
    {reader:{...probe,identity:{...pilot.identity,orgId:'OTHER_ORG'}}}]) {
    const result = await run(ledger,capture,{reader:probe,...patch})
    assert.equal(result.status,'BLOCKED')
  }
  assert.equal(reads,0)
  for (const raw of [{...capture.signal,orgId:'OTHER_ORG'},{...capture.signal,token:'secret@example.invalid'}]) {
    const result = await run(ledger,capture,{reader:{...probe,readSignal:async () => raw,
      readCurrent:async () => {reads++; throw new Error('should not read')}}})
    assert.equal(result.status,'BLOCKED')
    assert.doesNotMatch(JSON.stringify(result),/secret|@/)
  }
  const foreignRead = await run(ledger,capture,{reader:adapter(capture,{
    readCurrent:async () => ({...capture.current,orgId:'FOREIGN'})
  })})
  assert.equal(foreignRead.status,'BLOCKED')
  assert.equal(reads,0)
  assert.equal(ledger.summary(capture.signal).events,0)
  assert.throws(() => fromFlow({...capture.signal,won:'true'}),/Invalid sanitized/)
  const actor = {providerOrgId:'org',providerActorId:'approved'}
  assert.throws(() => projectSignal({...actor,providerActorId:'foreign'},{
    actor,identity:pilot.identity,opportunityProviderId:'op',signalAliases:new Map(),accountAliases:new Map()
  },{}),/Invalid sanitized/)
})
test('independent processes commit just one event and pending intent', {timeout:15_000}, async t=>{
  const path = join(temp(t),'shared.sqlite')
  const worker = fileURLToPath(new URL('./worker.mjs',import.meta.url))
  const children = Array.from({length:2},() => fork(worker,[path],{
    execArgv:['--disable-warning=ExperimentalWarning'],stdio:['ignore','ignore','inherit','ipc']
  }))
  t.after(() => children.filter(c => c.exitCode === null).forEach(c => c.kill()))
  const exits = children.map(child => once(child,'exit'))
  const messages = await Promise.all(children.map(child => once(child,'message')))
  assert.deepEqual(messages.map(([msg]) => msg),['ready','ready'])
  const receipts = children.map(child => once(child,'message').then(([r]) => r))
  children.forEach(child => child.send('go'))
  assert.deepEqual((await Promise.all(receipts)).sort(),['ACCEPTED','DUPLICATE'])
  assert.deepEqual(await Promise.all(exits),[[0,null],[0,null]])
  const db = new DatabaseSync(path,{readOnly:true})
  try {
    assert.equal(db.prepare('select count(*) total from events').get().total,1)
    assert.equal(db.prepare("select count(*) total from intents where standing='PENDING'").get().total,1)
    assert.equal(db.prepare(`select count(*) total from intents join reviews
      using (workspace,org,opportunity,revision,generation) where reason='CURRENT'`).get().total,1)
  } finally { db.close() }
})
test('an injected constraint rolls back receipt, stream and intent; a new connection retries',async t=>{
  const path = join(temp(t),'fail.sqlite'), ledger = openLedger(t,path)
  const db = new DatabaseSync(path)
  t.after(() => db.close())
  db.exec(`CREATE TRIGGER fail BEFORE INSERT ON intents
    BEGIN SELECT RAISE(ABORT,'private@example.invalid'); END`)
  const result = await run(ledger)
  assert.equal(result.reason,'LEDGER_TRANSACTION_FAILED')
  assert.doesNotMatch(JSON.stringify(result),/private@/)
  for (const table of ['events','streams','intents']) {
    assert.equal(db.prepare(`SELECT count(*) total FROM ${table}`).get().total,0)
  }
  db.exec('DROP TRIGGER fail')
  const retry = openLedger(t,path)
  assert.equal((await run(retry)).status,'CURRENT')
  assert.equal(retry.summary(baseline().signal).intentCount,1)
})
test('semantic dedup survives different delivery IDs and conflicting accounts quarantine the only intent',async t=>{
  const ledger = openLedger(t)
  await run(ledger)
  const result = await run(ledger,change(7,'E7R',false,true))
  assert.equal(result.receipt.classification,'DUPLICATE')
  assert.equal(ledger.summary(baseline().signal).events,1)
  const conflict = change(7,'E7X',false,true)
  conflict.signal.accountId = conflict.current.accountId = 'OTHER'
  assert.equal((await run(ledger,conflict)).reason,'REVISION_CONFLICT')
  const retry = await run(ledger)
  assert.equal(retry.status,'HELD')
  assert.equal(ledger.view(baseline().signal,clock()),null)
  const state = ledger.summary(baseline().signal)
  assert.equal(state.intentCount,1)
  assert.equal(state.conflicts,1)
  assert.equal(state.pending,0)
})
test('a newer reopen wins against delayed first reads and delayed publication across SQLite connections',async t=>{
  for (const stage of ['readCurrentFirst','readScopeFinal']) {
    const path = join(temp(t),'stale.sqlite'), ledger = openLedger(t,path)
    const older = baseline(), entered = Promise.withResolvers(), release = Promise.withResolvers()
    let scopeReads = 0
    const delayed = stage === 'readCurrentFirst' ? {async readCurrent() {
      entered.resolve(); await release.promise; return older.current
    }} : {async readScope() {
      if (++scopeReads === 2) { entered.resolve(); await release.promise }
      return older.scope
    }}
    const pending = run(ledger,older,{reader:adapter(older,delayed)})
    await entered.promise
    const worker = fileURLToPath(new URL('./worker.mjs',import.meta.url))
    const freshProcess = mode => {
      const result = spawnSync(process.execPath,['--disable-warning=ExperimentalWarning',worker,path,mode],{
        encoding:'utf8',timeout:5000
      })
      assert.equal(result.status,0,result.stderr)
      return JSON.parse(result.stdout)
    }
    assert.equal(freshProcess('reopen').receipt.classification,'REOPENED')
    release.resolve()
    const result = await pending
    assert.equal(result.preview,null)
    assert.equal(result.reason, stage === 'readCurrentFirst' ? 'OLDER_UNSEEN_REVISION' : 'SUPERSEDED_BEFORE_PUBLICATION')
    assert.equal(freshProcess('redelivery').status,'HELD')
    const reopened = openLedger(t,path)
    assert.equal((await run(reopened)).preview,null)
    assert.equal(reopened.view(older.signal,clock()),null)
    assert.equal(reopened.summary(older.signal).pending,0)
  }
})
test('an unchanged won state makes no new intent; a later observed rising edge creates a new one',async t=>{
  const ledger = openLedger(t)
  assert.equal((await run(ledger)).status,'CURRENT')
  assert.equal((await run(ledger,change(8,'E8',true,true))).receipt.classification,'NOOP')
  assert.equal(ledger.view(baseline().signal,clock()),null)
  assert.equal((await run(ledger,change(9,'E9',true,false))).receipt.classification,'REOPENED')
  assert.equal((await run(ledger,change(10,'E10',false,true))).status,'CURRENT')
  assert.deepEqual(ledger.summary(baseline().signal).intents.map(r => [r.revision,r.standing]),[[7,'HELD'],[10,'PENDING']])
})
test('an absent owner is distinct from a complete empty page or a page that never arrived',async t=>{
  for (const mode of ['absent','empty','missingPage']) {
    const capture = baseline()
    const b = capture.scope.owners.find(o => o.owner === 'B')
    if (mode === 'absent') capture.scope.owners = capture.scope.owners.filter(o => o !== b)
    if (mode === 'empty') b.pages[0].members = []
    if (mode === 'missingPage') b.pages = []
    const {preview:p} = await run(openLedger(t),capture)
    assert.deepEqual(p.coverageGaps,['B'])
    assert.equal(p.totals.observed,4)
    const owner = p.owners.find(o => o.owner === 'B')
    assert.deepEqual(owner.knownMissing,['M2','M3','M5','M7'])
    assert.equal(owner.membershipComplete,mode === 'empty')
    assert.equal(owner.gaps.includes('MISSING_OWNER'),mode === 'absent')
    assert.equal(owner.gaps.includes('MISSING_PAGE'),mode === 'missingPage')
  }
})
test('last-page loss, loops, repeated tokens and contradictory membership IDs fail coverage',async t=>{
  for (const mode of ['last','loop','repeat','conflict','identical']) {
    const capture = baseline(), b = capture.scope.owners.find(o => o.owner === 'B')
    const first = b.pages[0]
    first.next = 'PAGE2'
    if (mode !== 'last') b.pages.push({token:'PAGE2',next:mode === 'loop' ? 'PAGE2' : null,
      members:[{...first.members[0],...(mode === 'conflict' ? {state:'stopped'} : {})}]})
    if (mode === 'repeat') b.pages.push({token:'PAGE2',next:null,members:[]})
    const {preview:p,reason} = await run(openLedger(t),capture)
    if (mode === 'conflict') {
      assert.equal(reason,'INVALID_SCOPE')
      assert.equal(p,null)
    } else if (mode === 'identical') {
      assert.equal(p.coverageStatus,'COMPLETE_FOR_EXPECTED_SCOPE')
      assert.equal(p.totals.observed,8)
    } else {
      assert.deepEqual(p.candidates,['M1'])
      const coverage = p.owners.find(o => o.owner === 'B')
      assert.ok(coverage.gaps.includes({last:'MISSING_PAGE',loop:'PAGE_LOOP',repeat:'REPEATED_PAGE'}[mode]))
      assert.equal(coverage.membershipComplete,false)
    }
  }
})
test('both directions of mapping conflict are withheld irrespective of aliases and order',async t=>{
  for (const side of ['contact','salesforce']) {
    const capture = baseline()
    const updated = capture.scope.links.map(l => ({...l,contactId:'ALT' + l.contactId}))
    for (const owner of capture.scope.owners) for (const m of owner.pages[0].members) m.contactId = 'ALT' + m.contactId
    const original = updated[0]
    updated.push(side === 'contact' ? {...original,salesforceId:'OTHER_S'} : {...original,contactId:'ALT_UNUSED'})
    capture.scope.links = updated.reverse()
    const {preview:p} = await run(openLedger(t),capture)
    assert.deepEqual(p.candidates,['M3'])
    assert.equal(reasons(p).M1,'AMBIGUOUS_IDENTITY')
    assert.equal(reasons(p).M2,'AMBIGUOUS_IDENTITY')
    assert.equal(reasons(p).M7,'UNCONFIRMED_IDENTITY')
  }
})
test('pair conflict with an exempt enrollment downgrades its neighbor, independent campaign remains eligible',async t=>{
  const {preview:p} = await run(openLedger(t),pairFault())
  assert.deepEqual(ids(p),[['M2','M3'],['M4','M5','M6','M9'],['M1','M7','M8']])
  assert.equal(reasons(p).M1,'PAIR_CONFLICT')
  assert.equal(reasons(p).M9,'EXPLICIT_EXCEPTION')
})
test('mapping and policy changes drop provisional rows and recompute with a new digest',async t=>{
  for (const field of ['mappingVersion','policyVersion','exceptions']) {
    const ledger = openLedger(t), first = baseline(), newer = baseline()
    if (field === 'exceptions') newer.scope.exceptions = ['M1']
    else newer.scope[field] += 'NEW'
    const result = await run(ledger,first)
    let reads = 0
    const failed = await run(ledger,first,{reader:adapter(first,{
      readScope:async () => ++reads === 1 ? first.scope : newer.scope
    })})
    assert.equal(failed.reason,'SCOPE_CHANGED')
    assert.equal(failed.preview,null)
    assert.equal(ledger.view(first.signal,clock()),null)
    const current = await run(ledger,newer)
    assert.equal(current.status,'CURRENT')
    assert.notEqual(current.preview.fingerprint,result.preview.fingerprint)
  }
})
test('timestamps normalize offsets, reject ambiguity and expire at the oldest material observation',async t=>{
  assert.equal(utc('2026-12-18T07:00:00-0200'),'2026-12-18T09:00:00.000Z')
  assert.equal(utc('2026-12-18T10:30:00.1+01:30'),'2026-12-18T09:00:00.100Z')
  for (const invalid of ['2026-02-30T09:00:00Z','2026-12-18T09:00:00','2026-12-18T09:00:00+0130junk',
    '2026-12-18T09:00:00-00:00','2026-12-18T25:00:00Z']) assert.throws(() => utc(invalid))
  const capture = baseline()
  const edge = Date.parse(capture.scope.observedAt) + pilot.ttlMs
  assert.equal((await run(openLedger(t),capture,{clock:() => edge})).status,'CURRENT')
  assert.equal((await run(openLedger(t),capture,{clock:() => edge + 1})).reason,'SCOPE_OUTSIDE_WINDOW')
  const future = baseline()
  future.scope.owners[0].observedAt = '2026-12-18T09:01:00.001Z'
  assert.equal((await run(openLedger(t),future)).reason,'SCOPE_OUTSIDE_WINDOW')
  let now = edge, reads = 0
  const ledger = openLedger(t)
  const result = await run(ledger,capture,{clock:() => now,reader:adapter(capture,{
    readCurrent:async () => { if (++reads === 2) now++; return capture.current }
  })})
  assert.equal(result.reason,'REVIEW_WINDOW_EXPIRED')
  assert.equal(result.preview,null)
  assert.equal(ledger.view(capture.signal,now),null)
})

function isolatedCheckout(t) {
  const path = temp(t)
  const parent = fileURLToPath(new URL('../..',import.meta.url))
  const child = join(path,'day-3-4')
  mkdirSync(child)
  for (const name of ['src','fixtures','.gitignore']) cpSync(join(parent,name),join(path,name),{recursive:true})
  for (const name of ['src','fixtures','checks','package.json']) cpSync(join(root,name),join(child,name),{recursive:true})
  const env = {...process.env, FUSE_TOKEN:'fake-secret@example.invalid'}
  const local = (...args) => spawnSync(process.execPath,[
    '--disable-warning=ExperimentalWarning','--import','./checks/deny-network.mjs','./src/cli.ts',...args
  ],{cwd:child,encoding:'utf8',env})
  const git = (...args) => {
    const r = spawnSync('git',args,{cwd:path,encoding:'utf8'})
    assert.equal(r.status,0,r.stderr)
    return r.stdout
  }
  return {path,child,local,git}
}

test('preview boundary never attempts an external action and scripts run with networking denied',async t=>{
  const capture = baseline()
  const instrumented = spy(adapter(capture))
  assert.equal((await run(openLedger(t),capture,{reader:instrumented.reader})).status,'CURRENT')
  assert.equal(instrumented.attempts(),0)
  for (const operation of ['stop','resume','send','approve','webhook','write']) {
    assert.throws(() => instrumented.reader[operation](),/External effect rejected/)
  }
  assert.equal(instrumented.attempts(),6,'the spy detects actual attempted calls')
  const cli = isolatedCheckout(t)
  for (const cmd of ['demo','replay','day3','day4']) {
    const r = cli.local(cmd)
    assert.equal(r.status,0,r.stderr)
    assert.doesNotMatch(r.stderr + r.stdout,/UNEXPECTED_NETWORK|fake-secret/)
  }
  const files = ['orchestrate.ts','preview.ts','source.ts','ledger.ts','demo.ts','cli.ts']
  for (const file of files) {
    const source = readFileSync(join(root,'src',file),'utf8')
    assert.doesNotMatch(source,/fake-fuse\.mjs|\/guard\.ts|runScenario\(/)
  }
})
test('reviewed replay stays labeled, and a broken later input invalidates its earlier current output',t=>{
  const cli = isolatedCheckout(t)
  mkdirSync(join(cli.child,'private'))
  const input = join(cli.child,'private','session.json')
  assert.equal(cli.local('day4').status,0)
  const paths = ['reports/day-4.json','reports/reviewed/day-4.json','reports/reviewed/day-4.md']
    .map(path => join(cli.child,path))
  const unreviewed = readFileSync(paths[0],'utf8')
  writeFileSync(input,JSON.stringify({deliveryId:'E7',asOf:new Date(clock()).toISOString(),capture:baseline()}))
  assert.equal(cli.local('day4','--reviewed').status,0)
  const reviewed = JSON.parse(readFileSync(paths[1],'utf8'))
  assert.equal(reviewed.source,'REVIEWED_REPLAY')
  assert.equal(reviewed.result.status,'CURRENT')
  assert.equal(reviewed.salesforceEvidence,'UNTESTED')
  const marker = 'hidden@email.invalid'
  for (const bad of ['{' + marker,JSON.stringify({
    deliveryId:'E7',asOf:new Date(clock()).toISOString(),capture:{...baseline(),rawSecret:marker}
  })]) {
    writeFileSync(input,bad)
    const failed = cli.local('day4','--reviewed')
    assert.equal(failed.status,1)
    const [result,md] = paths.slice(1).map(path => readFileSync(path,'utf8'))
    assert.match(md,/HELD/)
    assert.equal(JSON.parse(result).preview,null)
    assert.doesNotMatch(failed.stdout + failed.stderr + result + md,/hidden@email/)
  }
  assert.equal(readFileSync(paths[0],'utf8'),unreviewed)
})
test('Day 2 decision branches stay separate from fixture evidence and always deny execution',async t=>{
  const h = {ref:'test-1',valid:true,effect:'PASS',reporting:'PASS'}
  const o = {...h,ref:'test-2',nativeLossProven:true}
  const shaped = {source:'AUTHORIZED_NATIVE',reviewed:true,isolated:true,healthy:h,outage:o}
  const verdicts = [decide({...shaped,source:'SIMULATED'}),decide(shaped),
    decide({...shaped,healthy:{...h,effect:'FAIL'}}),decide({...shaped,outage:{...o,reporting:'FAIL'}})]
  assert.deepEqual(verdicts,['UNKNOWN','STOP','BUILD','NARROW'])
  for (const verdict of verdicts) {
    const ledger = openLedger(t)
    assert.equal(strategy(verdict).writeAllowed,false)
    const runResult = await run(ledger,baseline(),{day2Decision:verdict})
    assert.equal(runResult.writeAllowed,false)
    if (verdict === 'STOP') {
      assert.equal(runResult.status,'DEFERRED')
      assert.equal(ledger.summary(baseline().signal).events,0)
    } else {
      assert.equal(runResult.preview.source,'SIMULATED')
      assert.equal(runResult.preview.mode,verdict === 'NARROW' ? 'EXCEPTIONS_ONLY' : 'PREVIEW_ONLY')
      assert.equal(runResult.preview.rows[0].decision,verdict === 'NARROW' ? 'RECOMMENDATION' : 'STOP_CANDIDATE')
    }
  }
  const capture = baseline()
  assert.equal(new ReplayReader(pilot,capture).source,'REVIEWED_REPLAY')
  assert.throws(() => new ReplayReader(pilot,{...capture,source:'SANDBOX_READ'}))
})
test('two generations in a clean checkout yield byte-identical reports without tracked debris',t=>{
  const cli = isolatedCheckout(t)
  cli.git('init','-q')
  cli.git('add','.')
  cli.git('-c','user.name=Verification','-c','user.email=verify@invalid',
    '-c','commit.gpgsign=false','commit','-qm','Capture verification inputs')
  assert.equal(cli.git('status','--porcelain'),'')
  function generate() {
    for (const cmd of ['day3','day4']) {
      const result = cli.local(cmd)
      assert.equal(result.status,0,result.stderr)
    }
    return ['day-3.json','day-3.md','day-4.json','day-4.md'].map(name =>
      readFileSync(join(cli.child,'reports',name),'utf8'))
  }
  assert.deepEqual(generate(),generate())
  assert.equal(cli.git('status','--porcelain'),'')
  assert.equal(cli.git('diff','--check'),'')
  assert.doesNotMatch(cli.git('ls-files'),/\.sqlite|\/reports\/|\/private\/|\.env/)
})
test('terminal, exception, owner and purpose precedence preserve the intended controls',async t=>{
  const input = baseline()
  const a = input.scope.owners.find(o => o.owner === 'A')
  a.pages[0].members.find(m => m.id === 'M1').state = 'completed'
  a.pages[0].members.find(m => m.id === 'M6').campaignId = 'UNKNOWN_CAMPAIGN'
  input.scope.exceptions = ['M6']
  input.scope.campaigns.find(c => c.id === 'O1').approved = true
  input.scope.campaigns.find(c => c.id === 'P2').approved = false
  const {preview:p} = await run(openLedger(t),input)
  assert.equal(reasons(p).M1,'TERMINAL')
  assert.equal(reasons(p).M4,'PROTECTED_PURPOSE')
  assert.equal(reasons(p).M6,'EXPLICIT_EXCEPTION')
  assert.equal(reasons(p).M2,'UNAPPROVED_CAMPAIGN')
  assert.equal(reasons(p).M3,'UNAPPROVED_CAMPAIGN')
  assert.equal(p.candidates.length,0)
})
test('missing mappings, expired links, merges, and campaign mismatches have specific reasons',async t=>{
  const input = baseline()
  input.scope.links = input.scope.links.filter(l => l.contactId !== 'C2')
  input.scope.links.find(l => l.contactId === 'C1').status = 'expired'
  input.scope.links.find(l => l.contactId === 'C4').status = 'merged'
  const b = input.scope.owners.find(o => o.owner === 'B')
  b.pages[0].members.find(m => m.id === 'M7').campaignId = 'P1'
  const {preview:p} = await run(openLedger(t),input)
  assert.equal(reasons(p).M1,'EXPIRED_IDENTITY')
  assert.equal(reasons(p).M3,'MISSING_IDENTITY')
  assert.equal(reasons(p).M6,'MERGED_IDENTITY')
  assert.equal(reasons(p).M7,'CAMPAIGN_MISMATCH')
})
test('read failure holds the original delivery, account changes hold, and bad history blocks new work',async t=>{
  const ledger = openLedger(t)
  const cap = baseline()
  const failed = await run(ledger,cap,{reader:adapter(cap,{readCurrent:async () => {throw new Error('raw')}})})
  assert.equal(failed.reason,'CURRENT_UNAVAILABLE')
  assert.equal((await run(ledger,cap)).reason,'NO_PENDING_INTENT')
  const contradictory = change(8,'E8',false,true)
  assert.equal((await run(ledger,contradictory)).reason,'PRIOR_STATE_CONFLICT')
  const gap = change(10,'E10',false,true)
  assert.equal((await run(ledger,gap)).reason,'MISSING_SOURCE_REVISION')
  const moved = baseline()
  moved.signal.accountId = moved.current.accountId = 'OTHER'
  assert.equal((await run(openLedger(t),moved)).reason,'ACCOUNT_CHANGED')
  const noAccount = baseline()
  noAccount.signal.accountId = noAccount.current.accountId = null
  assert.equal((await run(openLedger(t),noAccount)).reason,'MISSING_ACCOUNT')
})
test('the second current read must match IsWon, revision, account, and SystemModstamp',async t=>{
  for (const [delta,why] of [[{won:false},'FINAL_CURRENT_MISMATCH'],[{revision:8},'FINAL_CURRENT_MISMATCH'],
    [{accountId:'OTHER'},'FINAL_CURRENT_MISMATCH'],
    [{modstamp:'2026-12-18T09:00:01.000Z'},'CURRENT_MODSTAMP_CHANGED']]) {
    const capture = baseline(), ledger = openLedger(t)
    let reads = 0
    const result = await run(ledger,capture,{reader:adapter(capture,{
      readCurrent:async () => ++reads === 1 ? capture.current : {...capture.current,...delta}
    })})
    assert.equal(result.reason,why)
    assert.equal(result.preview,null)
    assert.equal(ledger.view(capture.signal,clock()),null)
  }
})
test('permutation preserves the entire preview and relevant content changes its fingerprint',async t=>{
  const a = baseline(), b = baseline()
  b.scope.links.reverse()
  b.scope.campaigns.reverse()
  b.scope.owners.reverse()
  for (const o of b.scope.owners) {
    o.campaignIds.reverse()
    o.pages[0].members.reverse()
  }
  const first = (await run(openLedger(t),a)).preview
  assert.deepEqual((await run(openLedger(t),b)).preview,first)
  b.scope.owners[0].observedAt = '2026-12-18T09:00:01.000Z'
  assert.notEqual((await run(openLedger(t),b)).preview.fingerprint,first.fingerprint)
})
test('canonical trace includes durable replay, conflict quarantine, reopen and new win',async()=>{
  const data = await trace()
  assert.equal(data.opening.won,false)
  assert.deepEqual(data.steps.map(s => [s.result.receipt.classification,s.state.pending]),[
    ['ACCEPTED',1],['DUPLICATE',1],['DUPLICATE',1],['REOPENED',0],['DUPLICATE',0],['STALE',0],['ACCEPTED',1]
  ])
  assert.equal(data.reopenedPreview,null)
  assert.equal(data.conflict.previewAfterConflict,null)
  assert.deepEqual(data.rollback.persisted,{events:0,intents:0,streams:0})
  assert.equal(data.rollback.retry.state.pending,1)
})

test('supersession clears the current pointer and leaves published review generations immutable',async t=>{
  const path = join(temp(t),'history.sqlite'), ledger = openLedger(t,path)
  const cap = baseline()
  const first = await run(ledger,cap)
  const adjusted = baseline()
  adjusted.scope.exceptions.push('M1')
  const second = await run(ledger,adjusted)
  assert.equal(ledger.view(cap.signal,clock()).fingerprint,second.preview.fingerprint)
  assert.notEqual(first.preview.fingerprint,second.preview.fingerprint)
  await run(ledger,change(8,'E8',true,false))
  assert.equal(ledger.view(cap.signal,clock()),null)
  const db = new DatabaseSync(path,{readOnly:true})
  try {
    const history = db.prepare('SELECT generation, report FROM reviews ORDER BY generation').all()
    assert.deepEqual(history.map(row => [row.generation,JSON.parse(row.report).fingerprint]),
      [[1,first.preview.fingerprint],[2,second.preview.fingerprint]])
  } finally { db.close() }
})
