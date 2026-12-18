import {reopen,NOW} from './runtime.ts'
import {workOne,drain} from '../src/worker.ts'
const [, , dir,mode]=process.argv
if(!dir||!['CLAIM','MARK','EFFECT','DRAIN'].includes(mode))throw Error('INVALID_LAB_MODE')
const worker=reopen(dir)
try{
  if(mode==='DRAIN')drain(worker,NOW)
  else {
    workOne(worker,NOW,{crash:mode as 'CLAIM'|'MARK'|'EFFECT'})
    throw Error('CRASH_NOT_REACHED')
  }
}finally{worker.close()}
