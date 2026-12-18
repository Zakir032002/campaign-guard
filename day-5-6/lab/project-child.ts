import {openProject,START,labReview,capture} from './project.ts'
import {drainApproved,workApproved} from '../src/execution.ts'

const [, , dir,mode]=process.argv
if(!dir||!['CLAIM','MARK','EFFECT','DRAIN','APPROVE'].includes(mode))throw Error('INVALID_LAB_MODE')
const sample=capture()
if(process.argv[4])sample.signal.deliveryId=process.argv[4]
const r=openProject(dir,()=>START,sample)
try{
  if(mode==='APPROVE')console.log((await labReview(r,['M1','M2','M3'])).receipt)
  else if(mode==='DRAIN')await drainApproved(r)
  else {
    await workApproved(r,mode as 'CLAIM'|'MARK'|'EFFECT')
    throw Error('CRASH_NOT_REACHED')
  }
}finally{r.close()}
