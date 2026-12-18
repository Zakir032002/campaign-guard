import {context,directory,create,dispose,NOW} from '../lab/runtime.ts'
import {crashDemo} from '../lab/crash.ts'
import {report} from './report.ts'
import {drain,workOne,restoreAccess} from './worker.ts'
const mode=process.argv[2]??'all'
if(!['all','day5','day6'].includes(mode))throw Error('UNKNOWN_DEMO')
function example(caseId:string){
  const d=directory()
  try{
    const ctx=context()
    if(caseId==='veto'){
      ctx.scope.members.push({...ctx.scope.members[0],id:'M9'})
      ctx.scope.exceptions.push('M9')
    }
    const r=create(d,ctx)
    try{
      if(caseId==='restoredOwner'){
        r.provider.access('B',false)
        drain(r,NOW)
        const blocked=report(r)
        r.provider.access('B',true)
        for(const j of r.plan.jobs.filter(v=>v.owner==='B'))restoreAccess(r,j.id,NOW+1000)
        drain(r,NOW+1001)
        return {blocked,restored:report(r)}
      }
      if(caseId==='missingOwner')r.provider.access('B',false)
      if(caseId==='newPairMember')r.provider.add({...ctx.scope.members[0],id:'M9'})
      if(caseId==='lostResponse')workOne(r,NOW,{fault:'AFTER_EFFECT'})
      if(caseId==='late')r.provider.late('M2')
      if(caseId==='reopen')r.ctx.current.won=false
      drain(r,NOW+1001)
      return report(r)
    } finally {r.close()}
  }finally{dispose(d)}
}
console.log(JSON.stringify({
  source:'SIMULATED',nativeDecision:'UNKNOWN',
  ...(mode!=='day6'?{day5:Object.fromEntries(['healthy','missingOwner','veto','newPairMember','reopen','late'].map(k=>[k,example(k)]))}:{}),
  ...(mode!=='day5'?{day6:{accessRecovery:example('restoredOwner'),afterCommit:crashDemo('EFFECT'),beforeCall:crashDemo('MARK'),lostResponse:example('lostResponse')}}:{})
},null,2))
