import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { decide } from '../../src/decision.ts'
import { Ledger } from './ledger.ts'
import { exact, requireInput } from './model.ts'
import type { Reader } from './model.ts'
import { processSignal, strategy } from './orchestrate.ts'
import { baseline, change, clock, pairFault, pilot } from './samples.ts'
import { FixtureReader } from './source.ts'

export function projectStatus() {
  let evidence:unknown = null
  let day2EvidenceAlias = 'DAY2-EVIDENCE-ABSENT'
  try {
    evidence = JSON.parse(readFileSync(new URL('../../fixtures/native-unknown.json',import.meta.url),'utf8'))
    requireInput(exact(evidence,['source','reviewed','isolated','healthy','outage']) &&
      evidence.source === 'UNTESTED' && evidence.reviewed === false)
    day2EvidenceAlias = 'DAY2-UNTESTED'
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
  }
  const day2Decision = decide(evidence)
  return {day2Decision, day2EvidenceAlias, implementationStatus:'LOCAL_READY',
    salesforceEvidence:'UNTESTED',fuseEvidence:'UNTESTED', ...strategy(day2Decision)}
}

// Independent instrumentation on the boundary passed to the orchestrator.
export function spy(reader:Reader) {
  let attempts = 0
  const adapter:Reader = {
    identity:reader.identity,source:reader.source,readSignal:reader.readSignal.bind(reader),
    readCurrent:reader.readCurrent.bind(reader),readScope:reader.readScope.bind(reader)
  }
  const facade = new Proxy(adapter,{
    get(target,key,receiver) {
      if (typeof key === 'string' && !Object.hasOwn(target,key)) {
        return () => {
          attempts++
          throw new Error('External effect rejected')
        }
      }
      return Reflect.get(target,key,receiver)
    }
  })
  return {reader:facade,attempts:() => attempts}
}

export async function sampleRun(ledger:Ledger,capture:ReturnType<typeof baseline>) {
  const boundary = spy(new FixtureReader(pilot,capture))
  const result = await processSignal({pilot,reader:boundary.reader,deliveryId:capture.signal.deliveryId,
    ledger,clock,day2Decision:projectStatus().day2Decision})
  return {result,state:ledger.summary(capture.signal),externalEffectAttempts:boundary.attempts()}
}

export async function trace() {
  const dir = await mkdtemp(join(tmpdir(),'campaign-guard-ledger-'))
  const file = join(dir,'pilot.sqlite')
  let ledger = new Ledger(file)
  const steps:Array<{label:string} & Awaited<ReturnType<typeof sampleRun>>> = []
  async function record(label:string,capture:ReturnType<typeof baseline>) {
    steps.push({label,...await sampleRun(ledger,capture)})
  }
  try {
    const opening = await new FixtureReader(pilot,change(6,'E6',false,false)).readCurrent('OP1')
    await record('original',baseline())
    await record('duplicate',change(7,'E7R',false,true))
    ledger.close()
    ledger = new Ledger(file)
    await record('duplicateAfterRestart',change(7,'E7R',false,true))
    await record('reopen',change(8,'E8',true,false))
    const reopenedPreview = ledger.view(baseline().signal,clock())
    await record('oldRedelivery',baseline())
    await record('staleUnseen',change(6,'E6',false,true))
    await record('newWin',change(9,'E9',false,true))
    const conflict = await conflictTrace()
    const rollback = await rollbackTrace(join(dir,'rollback.sqlite'))
    return {source:'SIMULATED',...projectStatus(),opening,steps,reopenedPreview,
      counts:{
        duplicates:steps.filter(s => s.result.receipt?.classification === 'DUPLICATE').length,
        stale:steps.filter(s => s.result.receipt?.classification === 'STALE').length,
        held:steps.filter(s => s.result.receipt?.classification === 'HELD').length,
        previewHolds:steps.filter(s => s.result.status === 'HELD').length,
        conflicts:conflict.conflict.state.conflicts
      }, conflict, rollback}
  } finally {
    ledger.close()
    await rm(dir,{recursive:true,force:true})
  }
}

async function conflictTrace() {
  const ledger = new Ledger()
  try {
    const first = await sampleRun(ledger,baseline())
    const conflicting = change(7,'E7X',false,true)
    conflicting.signal.accountId = 'OTHER'
    conflicting.current.accountId = 'OTHER'
    return {first,conflict:await sampleRun(ledger,conflicting),
      previewAfterConflict:ledger.view(baseline().signal,clock())}
  } finally {
    ledger.close()
  }
}

async function rollbackTrace(file:string) {
  const ledger = new Ledger(file)
  const injector = new DatabaseSync(file)
  try {
    injector.exec(`CREATE TRIGGER fail_intent BEFORE INSERT ON intents
      BEGIN SELECT RAISE(ABORT,'synthetic insert failure'); END`)
    const failed = await sampleRun(ledger,baseline())
    const independent = new DatabaseSync(pathToFileURL(file),{readOnly:true})
    let persisted
    try {
      persisted = {
        events:independent.prepare('SELECT count(*) AS total FROM events').get()?.total,
        intents:independent.prepare('SELECT count(*) AS total FROM intents').get()?.total,
        streams:independent.prepare('SELECT count(*) AS total FROM streams').get()?.total
      }
    } finally {
      independent.close()
    }
    injector.exec('DROP TRIGGER fail_intent')
    const retry = new Ledger(file)
    try {
      return {failed,persisted,retry:await sampleRun(retry,baseline())}
    } finally {
      retry.close()
    }
  } finally {
    injector.close()
    ledger.close()
  }
}

export async function previewCases() {
  const ledger = new Ledger()
  const other = new Ledger()
  const partial = new Ledger()
  try {
    const current = await sampleRun(ledger,baseline())
    const pairConflict = await sampleRun(other,pairFault())
    const b = baseline()
    b.scope.owners.find(o => o.owner === 'B')!.pages[0].next = 'PENDING_PAGE'
    const ownerGap = await sampleRun(partial,b)
    const reopen = await sampleRun(ledger,change(8,'E8',true,false))
    const invalidated = {reopen,preview:ledger.view(baseline().signal,clock()),supersededRevision:7}
    return {source:'SIMULATED',...projectStatus(),current,pairConflict,ownerGap,invalidated,
      externalEffectAttempts:[current,pairConflict,ownerGap,reopen].reduce((n,c) => n + c.externalEffectAttempts,0)}
  } finally {
    ledger.close()
    other.close()
    partial.close()
  }
}
