import {directory,dispose,create,context} from '../lab/runtime.ts'
export function sample(t,ctx=context(),enqueue=true){
  const dir=directory()
  t.after(()=>dispose(dir))
  const r=create(dir,ctx,enqueue)
  t.after(()=>r.close())
  return r
}
export function wide(total=51){
  const ctx=context()
  for(let i=1;i<total;i++){
    const campaign='P_A_'+String(i).padStart(3,'0')
    ctx.scope.campaigns.push({id:campaign,owner:'A',purpose:'prospecting',approved:true})
    ctx.scope.members.push({...ctx.scope.members[0],id:'MA'+i,campaignId:campaign})
  }
  return ctx
}
