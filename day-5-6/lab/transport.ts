import type { BaselineRow,Job } from '../src/operations.ts'
import { decodeRequest,wireIds,wireRequest } from '../src/transport.ts'
import type { LocalProvider,Fault } from './fake-fuse.ts'

// The path is an inert identifier consumed by a fake request parser.
export function mockTransport(db:LocalProvider,baseline:BaselineRow[],clock:()=>number){
  const contacts=wireIds(baseline.map(m=>m.contactId),'contact')
  const campaigns=wireIds(baseline.map(m=>m.campaignId),'campaign')
  const captured:{owner:string,request:unknown}[]=[]
  function send(owner:string,jobId:string,request:unknown,fault?:Fault){
    let input
    try{input=decodeRequest(request)}catch{return {status:422,headers:{},body:{code:'INVALID_REQUEST'}}}
    const id=contacts.reverse.get(input.contact)
    if(!id)return {status:422,headers:{},body:{code:'INVALID_REQUEST'}}
    captured.push({owner,request:structuredClone(request)})
    const pairs=input.campaigns.map(c=>({campaign:campaigns.reverse.get(c)??'NOT_MAPPED',members:[] as string[]}))
    const r=db.stop({id:jobId,run:'WIRE',owner,contact:id,pairs},fault)
    if(fault==='AFTER_EFFECT')throw Error('LOST_LAB_RESPONSE')
    return {status:r.status,headers:{'x-lab-correlation':'REQ-'+captured.length,
      ...(r.status===429?{'retry-after':String((r.retryMs??6000)/1000)}:{})},
      body:r.status===204?null:{code:r.status===429?'RATE_LIMITED':r.code??'UNKNOWN'}}
  }
  const make=(j:Job)=>wireRequest(contacts.forward.get(j.contact)??'',
    j.pairs.map(p=>campaigns.forward.get(p.campaign)??''))
  return {port:{read:(owner:string)=>db.readOwner(owner,clock()),attempt:(j:Job)=>send(j.owner,j.id,make(j))},
    send,make,captured:()=>structuredClone(captured)}
}
