import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unknown } from '../lab/fake-fuse.mjs'
import { inventory } from './capabilities.ts'
import { EvidenceError } from './evidence-format.ts'
import { decisionRecord, renderDay1, renderDay2 } from './report.ts'
import { simulate } from './scenarios.ts'
import { scoreTrials } from './trials.ts'

const root = fileURLToPath(new URL('../',import.meta.url))
const json = (data:unknown) => JSON.stringify(data,null,2) + '\n'
const maxEvidenceBytes = 64 * 1024

async function plainDirectory(path:string, create = false) {
  if (create) {
    try {
      await mkdir(path,{mode:0o700})
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
    }
  }
  // lstat will reject symlink directories, even when a link targets a directory.
  if (!(await lstat(path)).isDirectory()) throw new Error('Invalid directory')
  return path
}

async function loadPrivate(name:'healthy.json'|'outage.json'|'capabilities.json'):Promise<unknown> {
  try {
    const dir = await plainDirectory(join(root,'private'))
    const path = join(dir,name)
    if (!(await lstat(path)).isFile()) throw new EvidenceError()
    const file = await open(path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const info = await file.stat()
      if (!info.isFile() || info.nlink !== 1 || info.size > maxEvidenceBytes) throw new EvidenceError()
      const bytes = Buffer.alloc(maxEvidenceBytes + 1)
      let used = 0
      while (used < bytes.length) {
        const {bytesRead} = await file.read(bytes,used,bytes.length - used,null)
        if (!bytesRead) break
        used += bytesRead
      }
      if (used > maxEvidenceBytes) throw new EvidenceError()
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,used)))
    } finally {
      await file.close()
    }
  } catch {
    throw new EvidenceError()
  }
}

async function publish(dir:string,name:string,body:string) {
  const dest = join(dir,name)
  const tmp = join(dir,'.report-' + randomUUID())
  try {
    await writeFile(tmp,body,{encoding:'utf8',mode:0o600,flag:'wx'})
    await rename(tmp,dest)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

async function main(args:string[]) {
  const [command,option] = args
  if (!['day1','day2'].includes(command) || args.length > 2 || option && option !== '--reviewed') {
    console.error('Usage: npm run day1|day2 [-- --reviewed]')
    process.exitCode = 1
    return
  }
  const reviewed = option === '--reviewed'
  const reports = await plainDirectory(join(root,'reports'),true)
  const dir = reviewed ? await plainDirectory(join(reports,'reviewed'),true) : reports

  if (command === 'day1') {
    const data = inventory(reviewed ? await loadPrivate('capabilities.json') : [])
    await publish(dir,'capabilities.json',json(data))
    await publish(dir,'day-1.md',renderDay1(data))
    console.log('Day 1 capability inventory generated.')
    return
  }

  // Invalidate reviewed output before reading private inputs. A failed explicit run
  // cannot inherit an earlier native decision or silently reuse the offline record.
  if (reviewed) {
    const invalid = {implementation:'EVIDENCE_VALIDATION_REQUIRED',verdict:'UNKNOWN',source:'INVALID_OR_INCOMPLETE_INPUT',
      nextAction:'Supply two valid reviewed trial files.'}
    await publish(dir,'decision.json',json(invalid))
    await publish(dir,'day-2.md','# Day 2 decision\n\nImplementation status **Evidence validation required**\nNative decision **UNKNOWN**\nEvidence source **Invalid or incomplete input**\nNext action — Supply two valid reviewed trial files.\n')
  }
  const result = reviewed ? scoreTrials(await loadPrivate('healthy.json'),await loadPrivate('outage.json')) : null
  const data = result ? decisionRecord(result.summary,result.scored) : decisionRecord(unknown())
  const scenarios = await simulate()
  await publish(dir,'scenarios.json',json(scenarios))
  await publish(dir,'day-2.md',renderDay2(data,scenarios))
  await publish(dir,'decision.json',json(data))
  console.log('Day 2 reports generated. Native decision',data.verdict)
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  console.error(error instanceof EvidenceError ? error.message : 'Report generation failed. Check local report directory access.')
  process.exitCode = 1
}
