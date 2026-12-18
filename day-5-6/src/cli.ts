import { lstat,mkdir,rename,unlink,writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scenario,projectCrash,rollback } from '../lab/project-trace.ts'
import { session } from './session.ts'
import { demand } from './operations.ts'

const help='Usage: npm run day5 | day6 | demo | session -- review|run|status|revoke'
const root=fileURLToPath(new URL('../reports',import.meta.url))
const meta={source:'SIMULATED',day2Decision:'UNKNOWN',implementationStatus:'LOCAL_READY',
  salesforceEvidence:'UNTESTED',fuseEvidence:'UNTESTED',writeAllowed:false,day7Readiness:'HELD_PENDING_AUTHORIZED_EVIDENCE'}
const json=(value:unknown)=>JSON.stringify(value,null,2)+'\n'

async function publish(name:string,body:string){
  const temp=join(root,'.report-'+randomUUID())
  try{
    await writeFile(temp,body,{mode:0o600,flag:'wx'})
    await rename(temp,join(root,name))
  }finally{await unlink(temp).catch(()=>{})}
}

async function generate(day:5|6){
  if(day===5){
    const labels=['healthy','missingOwner','veto','pairDrift','newPair','reopen','late','pendingApproval',
      'noMatch','invalidCampaign','unauthorized','invalidRequest','rateLimited','inFlightPairRace']
    return {...meta,cases:Object.fromEntries(await Promise.all(labels.map(async key=>[key,await scenario(key)])))}
  }
  return {...meta,rollback:await rollback(),claim:await projectCrash('CLAIM'),mark:await projectCrash('MARK'),
    effect:await projectCrash('EFFECT'),lost:await scenario('lost'),beforeEffect:await scenario('beforeEffect'),
    unreadable:await scenario('unreadable'),accessRecovery:await scenario('restoredOwner')}
}

function markdown(day:number,data:Awaited<ReturnType<typeof generate>>){
  const lines=[`# Day ${day} execution evidence`,'',
    'Evidence **SIMULATED**. Day 2 **UNKNOWN**. Salesforce and Fuse **UNTESTED**.','',
    'Day 6 local decision **LOCAL_READY**. Day 7 execution **HELD pending authorized evidence**.','',
    'The only effectful transport is the isolated SQLite provider. The Day 4 preview still has writeAllowed false.','']
  function show(key:string,v:unknown){
    if(!v||typeof v!=='object')return
    if('observed' in v&&'fixtureAudit' in v){
      const {observed:r,fixtureAudit:f}=v as Awaited<ReturnType<typeof projectCrash>>['before']
      lines.push(`### ${key}`,'',
        `${r.status}. Verified ${r.totals.verified} / ${r.totals.reviewed} memberships across ${r.totals.jobs} jobs, ${r.totals.plannedOwners} / ${r.totals.expectedOwners} owners and ${r.totals.contacts} contacts.`,
        `${r.totals.markers} durable markers, ${r.totals.acceptedReceipts} locally recorded acceptances, ${f.providerRequests} simulator requests, ${f.effects} simulator effects.`,
        `Protected ${r.totals.protected}. Manual review ${r.totals.manual}. Unread controls ${r.missingControls.join(', ')||'none'}. Unplanned ${r.unplanned.join(', ')||'none'}. Observed unplanned stops ${r.unplannedStopped.join(', ')||'none'}. Unintended ${r.unintended.join(', ')||'none'}. Late ${r.late.join(', ')||'none'}.`)
      for(const issue of r.unresolved)lines.push(`- ${issue.member} (${issue.owner}) held or unresolved with ${issue.reason}. Last read ${issue.observedAt===null?'unavailable':new Date(issue.observedAt).toISOString()}.`)
      lines.push('')
      return
    }
    if('exit' in v&&'firstBatchRequests' in v)lines.push(
      `## ${key} | Exit ${v.exit}`,'',`First-batch provider requests across both processes **${v.firstBatchRequests}**.`,'')
    if('intents' in v&&'providerRequests' in v)lines.push(
      `Rollback left ${v.intents} intents, ${'audit' in v?v.audit:'unknown'} audit rows and ${v.providerRequests} provider requests.`,'')
    for(const [name,value] of Object.entries(v))show(key+' / '+name,value)
  }
  if(day===5&&'cases' in data){
    for(const [key,v] of Object.entries(data.cases??{}))show(key,v)
  }else for(const [key,v] of Object.entries(data))show(key,v)
  lines.push('## Limits','',
    'No exactly-once guarantee crosses the database and simulator. A request that is already in flight can complete after its lease expires or approval is revoked. Independent readback establishes observed state and cannot attribute the stop to a particular request.', '',
    'Next prerequisite is separately authorized read-only evidence of live owner scope, current pair membership, queue completeness and the actual provider effect boundary.','','')
  return lines.join('\n')
}

try{
  // SQLite creates journals during lab runs under this process.
  process.umask(0o077)
  const [cmd,action,...extra]=process.argv.slice(2)
  demand(!extra.length,'INVALID_USAGE')
  if(cmd==='--help'||cmd==='help')console.log(help)
  else if(cmd==='session')console.log(json(await session(action)).trimEnd())
  else if(cmd==='demo'&&!action)console.log(json({...meta,day5:await generate(5),day6:await generate(6)}).trimEnd())
  else{
    demand((cmd==='day5'||cmd==='day6')&&!action,'INVALID_USAGE')
    try{await mkdir(root,{mode:0o700})}
    catch(e){if(!(e instanceof Error&&'code' in e&&e.code==='EEXIST'))throw e}
    demand((await lstat(root)).isDirectory(),'INVALID_REPORT_PATH')
    const day=cmd==='day5'?5:6
    const name='day-'+day
    await publish(name+'.json',json({...meta,implementationStatus:'HELD'}))
    await publish(name+'.md','# Evidence held during regeneration\n')
    const data=await generate(day)
    await publish(name+'.md',markdown(day,data))
    await publish(name+'.json',json(data))
    console.log('Generated simulated Day',day,'report.')
  }
}catch{
  console.error('Local execution or report held. Check the fixed lab session and command. '+help)
  process.exitCode=1
}
