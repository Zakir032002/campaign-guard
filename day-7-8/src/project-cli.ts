import {randomUUID} from 'node:crypto'
import {lstat,mkdir,rename,unlink,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {day7 as reference} from '../lab/scenario.ts'
import {deadlineTrial,reconcileCase,refusalTrial,restartTrials} from '../lab/project-scenarios.ts'

const base={source:'SIMULATED',day2Decision:'UNKNOWN',day6Gate:'LOCAL_READY',
  liveValidation:'UNTESTED',customerDemand:'UNKNOWN',implementation:'LOCAL_READY',clock:'UTC milliseconds',
  writeAllowed:false,transport:'ISOLATED_SQLITE_SIMULATOR'}
const root=fileURLToPath(new URL('../reports',import.meta.url))
const json=(v:unknown)=>JSON.stringify(v,null,2)+'\n'
const iso=(n:unknown)=>typeof n==='number'?new Date(n).toISOString():'Unavailable'

async function atomicWrite(name:string,body:string){
  const tmp=join(root,'.report-'+randomUUID())
  try{await writeFile(tmp,body,{flag:'wx',mode:0o600});await rename(tmp,join(root,name))}
  finally{await unlink(tmp).catch(()=>{})}
}

export async function scheduling(){
  return {...base,reference:reference(),actual:[await deadlineTrial('fifo'),await deadlineTrial('deadline')],
    refusal:await refusalTrial(),reopen:await refusalTrial(true),restarts:await restartTrials()}
}
export async function reconciliation(){
  const kinds=['healthy','lostAccess','pendingApproval','lostReceipt','newEnrollment','quotaExhaustion',
    'controlDrift','sibling','newCampaign'] as const
  return {...base,cases:Object.fromEntries(await Promise.all(kinds.map(async k=>[k,await reconcileCase(k)] as const)))}
}

function render7(d:Awaited<ReturnType<typeof scheduling>>){
  const lines=['# Day 7 scheduling evidence','','Evidence **SIMULATED**. Native decision **UNKNOWN**. Live integration **UNTESTED**.',
    '', '| Actual policy | Owner | First stop | Known deadline | Missed |',
    '| --- | --- | --- | --- | --- |']
  for(const trial of d.actual)for(const job of trial.timing)lines.push(
    `| ${trial.policy} | ${job.owner} | ${iso(job.firstStopAt)} | ${iso(job.due)} | ${job.missed??'Unknown'} |`)
  for(const trial of d.actual)lines.push('',`${trial.policy} used ${trial.requests.requests} provider requests and ${trial.requests.permits} permits. Unused permits ${trial.requests.unusedPermits}. Oldest waiting ${trial.oldestMs} ms. Unknown deadlines ${trial.unknownDeadlines}.`)
  lines.push('', 'The reference grants just the next request. The integrated comparison includes preflight and readback on the same quota.',
    '', '## Refusal and other-owner progress','',
    '| Relative ms | Owner | Operation | Reply |','| --- | --- | --- | --- |')
  for(const row of d.refusal.trace.actual){
    const permit=d.refusal.trace.ledger.permits.find(p=>p.id===row.permit)
    lines.push(`| ${Number(row.at)-d.refusal.start} | ${row.owner} | ${row.operation} | ${permit?.status??'Unknown'} |`)
  }
  lines.push('',`A resumed at ${iso(d.refusal.resumed)}. Missed known deadline ${d.refusal.missed}. After reopen, A retry at ${iso(d.reopen.resumed)}.`,
    'The JSON includes per-principal and surface headroom, blocked attempts, absolute cooldowns and permit receipts.',
    'These are admission times. They establish neither delivery nor messages prevented.', '',
    '## Process restarts', '',
    '| Exit | Phase on disk | Final phase | Unused permits | Stop requests across both processes | Recovery reads |',
    '| --- | --- | --- | --- | --- | --- |')
  for(const trial of d.restarts)lines.push(`| ${trial.exit} | ${trial.phase} | ${trial.finalPhase} | ${trial.unusedPermits} | ${trial.stopRequests} | ${trial.recoveryReads} |`)
  lines.push('')
  return lines.join('\n')
}
function render8(d:Awaited<ReturnType<typeof reconciliation>>){
  const lines=['# Day 8 reconciliation evidence','','Evidence **SIMULATED**. Native decision **UNKNOWN**. Live integration **UNTESTED**.',
    '', '| Case | Verified / reviewed | Unreviewed | Late records | Protected unchanged | Manual open | Coverage |',
    '| --- | --- | --- | --- | --- | --- | --- |']
  for(const [kind,{results:r}] of Object.entries(d.cases))lines.push(
    `| ${kind} | ${r.verified.length} / ${r.expected} | ${r.unreviewed.length} | ${r.lateSentRecords.length} | ${r.protectedUnchanged.length} | ${r.manual.length} | ${r.scopedEvidence} |`)
  for(const [kind,{results:r,audit}] of Object.entries(d.cases)){
    lines.push('',`## ${kind}`,'',`Observation through ${iso(r.through)}. Requests ${audit.requests}. Permits ${audit.permits}. Unused permits ${audit.unusedPermits}.`)
    for(const detail of r.details.filter(x=>x.reasons.length))lines.push(`- ${detail.id} (${detail.owner}, ${detail.group}) — ${detail.reasons.join(', ')}`)
    if(r.gaps.length)lines.push(`- Incomplete groups — ${r.gaps.join(', ')}`)
    if(r.unreviewed.length)lines.push(`- Unreviewed enrollments — ${r.unreviewed.join(', ')}`)
    if(r.unreviewedActivity.length)lines.push(`- Post-win activity for unreviewed pairs — ${r.unreviewedActivity.join(', ')}`)
  }
  lines.push('','A sent record is historical activity evidence. A stopped status does not attribute who stopped an enrollment.',
    'Two scans cannot exclude changes between pages or after the cutoff. Day 9 may display scoped observations, unresolved reasons and discoveries separately.','')
  return lines.join('\n')
}

if(import.meta.main){
  try{
    process.umask(0o077)
    const mode=process.argv[2]
    if(!['day7','day8','all'].includes(mode)||process.argv.length!==3)throw Error('INVALID_MODE')
    if(mode==='all')console.log(json({day7:await scheduling(),day8:await reconciliation()}).trimEnd())
    else{
      try{await mkdir(root,{mode:0o700})}catch(e){if(!(e instanceof Error&&'code' in e&&e.code==='EEXIST'))throw e}
      if(!(await lstat(root)).isDirectory())throw Error('BAD_REPORT_DIRECTORY')
      const file=mode==='day7'?'day-7':'day-8'
      await atomicWrite(file+'.json',json({...base,implementation:'HELD'}))
      await atomicWrite(file+'.md','# Simulated evidence held during regeneration\n')
      if(mode==='day7'){
        const result=await scheduling()
        await atomicWrite(file+'.md',render7(result))
        await atomicWrite(file+'.json',json(result))
      }else{
        const result=await reconciliation()
        await atomicWrite(file+'.md',render8(result))
        await atomicWrite(file+'.json',json(result))
      }
      console.log('Generated integrated '+file+' evidence.')
    }
  }catch{console.error('Integrated evidence held. Check local inputs and the report directory.');process.exitCode=1}
}
