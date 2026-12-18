// Synthetic teaching adapter. No fetch, accounts, credentials, state shared across labs or clock.
// The adapter deliberately normalizes reads. These interfaces are not Fuse response schemas.
import {readFileSync} from 'node:fs'
export const fixture = () => JSON.parse(readFileSync(new URL('../fixtures/two-owners.json',import.meta.url),'utf8'))
export const unknown = () => JSON.parse(readFileSync(new URL('../fixtures/native-unknown.json',import.meta.url),'utf8'))
const clone = structuredClone

export function lab(input=fixture(), options={}) {
  const opts=clone(options)
  const inventory=clone(opts.inventory ?? input.policy.map(({owner,id})=>({owner,id})))
  const rows=clone([...input.baseline,...(opts.additional??[])])
  const calls=[]
  const queue=rows.filter(m=>m.state==='active').map(m=>({
    id:'Q-'+m.id,memberId:m.id,owner:m.owner,status:m.id==='M3'?'approval_required':'scheduled'
  }))
  for(const step of queue)if(opts.late?.includes(step.memberId))step.status='sent_after_win'
  function outcome(owner,contactId,campaignIds,status,code){
    const result=code?{status,code}:{status}
    calls.push({op:'stop',owner,contactId,campaignIds:clone(campaignIds),...result})
    return result
  }
  const port=Object.freeze({
    async inventory(owner){
      calls.push({op:'inventory',owner})
      if(opts.offline?.includes(owner))return {status:401,code:'UNAVAILABLE'}
      return {status:200,campaigns:clone(inventory.filter(c=>c.owner===owner))}
    },
    async stop(owner,contactId,campaignIds){
      const reply=(s,c)=>outcome(owner,contactId,campaignIds,s,c)
      if(opts.offline?.includes(owner))return reply(401,'UNAVAILABLE')
      if(!Array.isArray(campaignIds)||!campaignIds.length||campaignIds.length>50||
         new Set(campaignIds).size!==campaignIds.length)return reply(422,'VALIDATION_FAILED')
      if(campaignIds.some(id=>opts.removed?.includes(id)||!inventory.some(c=>c.id===id&&c.owner===owner)))
        return reply(404,'CAMPAIGN_NOT_FOUND')
      const hits=rows.filter(r=>r.owner===owner&&r.contactId===contactId&&campaignIds.includes(r.campaignId))
      if(!hits.length)return reply(404,'CONTACT_NOT_IN_CAMPAIGN')
      for(const r of hits){
        if(r.state!=='active')continue
        r.state='stopped'
        for(const q of queue)if(q.memberId===r.id&&!opts.pending?.includes(r.id)&&
          ['scheduled','approval_required'].includes(q.status))q.status='cancelled'
      }
      return reply(204)
    },
    async inspect(owner){
      calls.push({op:'inspect',owner})
      if(opts.offline?.includes(owner)||opts.blind?.includes(owner))return {status:403,code:'READ_UNAVAILABLE'}
      const members=rows.filter(m=>m.owner===owner&&!opts.omit?.includes(m.id)).map(m=>
        opts.harm?.includes(m.id)?{...m,state:'stopped'}:clone(m))
      return {status:200,complete:!opts.partial?.includes(owner),members,
        queue:clone(queue.filter(q=>q.owner===owner))}
    }
  })
  // The test harness alone may score against the private state. Give the agent's function only port.
  return {port,trace:()=>clone(calls),truth:()=>clone(rows)}
}
