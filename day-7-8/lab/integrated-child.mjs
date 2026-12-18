import {openLab} from './integrated.ts'
import {nextWork} from '../src/worker-adapter.ts'

const [, ,dir,mode,at]=process.argv
if(!['RACE','RESERVE','MARK','EFFECT','RECOVER'].includes(mode))throw Error('INVALID_CHILD_MODE')
async function work(){
  const lab=openLab(dir,{at:Number(at)})
  try{
    const worker={...lab.makeWorker(),selectedJob:lab.plan.jobs[0].id}
    await nextWork(worker,mode==='RACE'||mode==='RECOVER'?undefined:mode)
  }finally{lab.close()}
}
if(mode==='RACE'){
  process.send('ready')
  process.once('message',async()=>{
    try{await work()}catch{process.exitCode=1}
    finally{process.disconnect()}
  })
}else await work()
