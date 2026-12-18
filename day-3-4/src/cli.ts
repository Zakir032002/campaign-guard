import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { previewCases, projectStatus, spy, trace } from './demo.ts'
import { Ledger } from './ledger.ts'
import { alias, exact, requireInput } from './model.ts'
import { processSignal } from './orchestrate.ts'
import { renderDay3, renderDay4, renderReviewed } from './render.ts'
import { pilot } from './samples.ts'
import { utc } from './salesforce.ts'
import { ReplayReader } from './source.ts'

const root = fileURLToPath(new URL('../',import.meta.url))
const json = (o:unknown) => JSON.stringify(o,null,2) + '\n'

async function directory(path:string,create:boolean) {
  if (create) {
    try { await mkdir(path,{mode:0o700}) }
    catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
    }
  }
  requireInput((await lstat(path)).isDirectory())
  return path
}

async function publish(dir:string,file:string,contents:string) {
  const tmp = join(dir,'.preview-' + randomUUID())
  try {
    await writeFile(tmp,contents,{mode:0o600,flag:'wx'})
    await rename(tmp,join(dir,file))
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

async function readReplay() {
  const dir = await directory(join(root,'private'),false)
  const path = join(dir,'session.json')
  requireInput((await lstat(path)).isFile())
  const handle = await open(path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    const max = 65_536
    requireInput(stat.isFile() && stat.nlink === 1 && stat.size <= max)
    const buffer = Buffer.alloc(max + 1)
    let offset = 0
    while (offset <= max) {
      const {bytesRead} = await handle.read(buffer,offset,buffer.length - offset,null)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    requireInput(offset <= max)
    const raw:unknown = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,offset)))
    requireInput(exact(raw,['deliveryId','asOf','capture']) && alias(raw.deliveryId))
    const asOf = Date.parse(utc(raw.asOf))
    return {deliveryId:raw.deliveryId,clock:() => asOf,raw:raw.capture}
  } finally {
    await handle.close()
  }
}

async function reviewed(dir:string) {
  const source = 'REVIEWED_REPLAY'
  const metadata = projectStatus()
  const hold = {source,...metadata,implementationStatus:'HELD',status:'HELD',
    reason:'REVIEW_INPUT_UNAVAILABLE_OR_INVALID',preview:null}
  await publish(dir,'day-4.json',json(hold))
  await publish(dir,'day-4.md','# Day 4 reviewed replay\n\nStanding **HELD**. No current candidate rows.\n')
  const input = await readReplay()
  const boundary = spy(new ReplayReader(pilot,input.raw))
  const ledger = new Ledger()
  try {
    const result = await processSignal({pilot,reader:boundary.reader,deliveryId:input.deliveryId,
      clock:input.clock,ledger,day2Decision:metadata.day2Decision})
    requireInput(result.status !== 'BLOCKED' && result.reason !== 'INVALID_SCOPE')
    const signal = await boundary.reader.readSignal(input.deliveryId)
    const run = {result,state:ledger.summary(signal),externalEffectAttempts:boundary.attempts()}
    await publish(dir,'day-4.md',renderReviewed(metadata,run))
    await publish(dir,'day-4.json',json({source,...metadata,...run}))
  } finally {
    ledger.close()
  }
}

async function main([mode,option,...extras]:string[]) {
  requireInput(extras.length === 0 && (!option || mode === 'day4' && option === '--reviewed'))
  if (mode === 'replay' || mode === 'demo') {
    console.log(json(mode === 'replay' ? await trace() : await previewCases()).trimEnd())
    return
  }
  requireInput(mode === 'day3' || mode === 'day4')
  const dir = await directory(join(root,'reports'),true)
  if (option) return reviewed(await directory(join(dir,'reviewed'),true))
  const day = mode === 'day3' ? 3 : 4
  const name = 'day-' + day
  await publish(dir,name + '.json',json({source:'SIMULATED',status:'HELD',preview:null,writeAllowed:false}))
  await publish(dir,name + '.md',`# Day ${day} evidence\n\nStanding **HELD** while regenerating.\n`)
  if (mode === 'day3') {
    const run = await trace()
    await publish(dir,name + '.md',renderDay3(run))
    await publish(dir,name + '.json',json(run))
  } else {
    const run = await previewCases()
    await publish(dir,name + '.md',renderDay4(run))
    await publish(dir,name + '.json',json(run))
  }
  console.log('Generated offline Day',day,'evidence.')
}

try {
  await main(process.argv.slice(2))
} catch {
  console.error('Preview report held. Check the scoped input and local report directory.')
  process.exitCode = 1
}
