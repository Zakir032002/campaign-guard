import { existsSync,lstatSync,mkdirSync,readFileSync,writeFileSync,renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { capture,initProject,openProject,labReview,START } from '../lab/project.ts'
import { drainApproved,runFor } from './execution.ts'
import { demand,runKey } from './operations.ts'
import { inspectFile } from './inspect.ts'

const root=fileURLToPath(new URL('../private',import.meta.url))
const dir=join(root,'lab-session')
const files=['parent.sqlite','outbox.sqlite','provider.sqlite']
const marker=join(dir,'ready')
const selected=['M1','M2','M3']

function ensureDirectory(p:string){
  if(!existsSync(p)){
    try{mkdirSync(p,{mode:0o700})}
    catch(e){if(!(e instanceof Error&&'code' in e&&e.code==='EEXIST'))throw e}
  }
  const s=lstatSync(p)
  demand(s.isDirectory()&&(s.mode&0o077)===0,'INVALID_SESSION_DIRECTORY')
}

function plainFile(path:string){
  const s=lstatSync(path)
  demand(s.isFile()&&s.nlink===1&&(s.mode&0o077)===0,'INVALID_SESSION_FILE')
}

export async function session(command:string){
  demand(['review','run','status','revoke'].includes(command),'INVALID_SESSION_COMMAND')
  if(command==='review'){
    ensureDirectory(root)
    if(!existsSync(dir)){
      // mkdir wins once. A partial setup remains unready and never reseeds.
      mkdirSync(dir,{mode:0o700})
      const wall=Date.now()
      const r=await initProject(dir,()=>START+Date.now()-wall)
      r.close()
      const tmp=join(dir,'ready.tmp')
      writeFileSync(tmp,String(wall),{flag:'wx',mode:0o600})
      renameSync(tmp,marker)
    }
  }
  if(!existsSync(dir)){
    demand(command==='status','NO_SESSION')
    return {source:'SIMULATED',status:'NO_SESSION',writeAllowed:false}
  }
  ensureDirectory(root);ensureDirectory(dir)
  plainFile(marker)
  demand(lstatSync(marker).size<=16,'INVALID_SESSION_CLOCK')
  const epoch=Number(readFileSync(marker,'utf8'))
  demand(Number.isSafeInteger(epoch)&&epoch>0&&Date.now()>=epoch,'INVALID_SESSION_CLOCK')
  const clock=()=>START+Date.now()-epoch
  for(const f of files){
    plainFile(join(dir,f))
    for(const suffix of ['-shm','-wal','-journal']){
      const sidecar=join(dir,f+suffix)
      // Reject symlinks even when their target does not exist.
      try{plainFile(sidecar)}catch(e){
        if(!(e instanceof Error&&'code' in e&&e.code==='ENOENT'))throw e
      }
    }
  }
  const sample=capture(), s=sample.signal
  const run=runKey({workspace:s.workspaceId,org:s.orgId,opportunity:s.opportunityId},s.revision)
  if(command==='status')return inspectFile(join(dir,'outbox.sqlite'),run,clock())??
    {source:'SIMULATED',status:'AWAITING_REVIEW',writeAllowed:false}

  const r=openProject(dir,clock)
  try{
    demand(run===runFor(r.parent),'WRONG_SESSION')
    if(command==='review'){
      const {receipt}=await labReview(r,selected)
      return {source:'SIMULATED',receipt,writeAllowed:false}
    }
    demand(r.queue.plan(run),'AWAITING_REVIEW')
    if(command==='revoke')r.queue.invalidate(run,clock())
    else await drainApproved(r)
    return inspectFile(join(dir,'outbox.sqlite'),run,clock())
  }finally{r.close()}
}
