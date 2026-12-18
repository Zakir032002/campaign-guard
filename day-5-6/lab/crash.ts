import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {directory,dispose,create,reopen,NOW} from './runtime.ts'
import {drain} from '../src/worker.ts'
import {report} from '../src/report.ts'
import {LEASE} from '../src/outbox.ts'
export const childPath=fileURLToPath(new URL('./child.ts',import.meta.url))
export function crashDemo(kind:'CLAIM'|'MARK'|'EFFECT'='EFFECT'){
  const dir=directory()
  try {
    create(dir).close()
    const child=spawnSync(process.execPath,[childPath,dir,kind],{encoding:'utf8',timeout:10000})
    const required={CLAIM:84,MARK:85,EFFECT:86}[kind]
    if(child.status!==required)throw Error('CRASH_HARNESS_FAILED_'+String(child.status))
    const r=reopen(dir)
    try {
      const before=report(r)
      const initialJob=r.plan.jobs[0].id
      drain(r,NOW+LEASE+1)
      return {exit:child.status,before,after:report(r),
        firstBatchRequests:r.provider.calls().filter(c=>c.job===initialJob).length,
        firstBatchTrail:r.queue.history().filter(a=>a.id===initialJob).map(a=>a.action)}
    }finally{r.close()}
  } finally {dispose(dir)}
}
