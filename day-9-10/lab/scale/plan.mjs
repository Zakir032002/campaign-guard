// Stop operations and rates are modeled from the public REST reference.
// No permissions are inferred from MCP visibility.
export function partition(rows) {
  const groups=new Map()
  for(const m of rows){
    const key=JSON.stringify([m.owner,m.contact])
    if(!groups.has(key)) groups.set(key,new Map())
    const map=groups.get(key), old=map.get(m.campaign)
    if(!old || m.due<old.due) map.set(m.campaign,m)
  }
  const out=[]
  for(const map of groups.values()){
    const ordered=[...map.values()].sort((a,b)=>a.due-b.due||a.campaign.localeCompare(b.campaign))
    for(let i=0;i<ordered.length;i+=50){
      const part=ordered.slice(i,i+50)
      out.push({owner:part[0].owner,contact:part[0].contact,due:part[0].due,ids:part.map(m=>m.campaign)})
    }
  }
  return out.sort((a,b)=>a.due-b.due||a.owner.localeCompare(b.owner))
}

// A request-budget model, not a wall-clock measurement. The caller starts with
// a new window by default. 'headroom' is a local policy for background reads.
export function budget(next,{minute=30,day=1000,headroom=0,minuteReset=60,dayReset=86400}={}) {
  if(day<=headroom) return {run:false,at:next+dayReset}
  if(minute<=headroom) return {run:false,at:next+minuteReset}
  return {run:true,at:next}
}
export function compare(campaigns,targets) {
  const owners=[...new Set(campaigns.map(c=>c.owner))]
  const contacts=[...new Set(targets.map(m=>m.contact))]
  const eligible=campaigns.filter(c=>c.purpose==='prospecting')
  const one=owners[0]
  const owned=eligible.filter(c=>c.owner===one).length
  const sweep=eligible.length*4
  const direct=owners.reduce((n,o)=>n+Math.ceil(eligible.filter(c=>c.owner===o).length/50)*contacts.length,0)
  const indexed=partition(targets).length
  const touched=new Set(targets.map(m=>m.campaign)).size
  const audit=touched*4
  return {owners:owners.length,owned,contacts:contacts.length,sweep,byOwner:owned*4,
    windows:Math.ceil(owned*4/30),wholeSweeps:Math.floor(1000/(4*owned)),
    direct,indexed,audit,touched,warmup:eligible.length,
    // Savings per additional identical event, assuming no refresh cost or coverage changes.
    amortize:direct>indexed?Math.ceil(eligible.length/(direct-indexed)):null}
}
