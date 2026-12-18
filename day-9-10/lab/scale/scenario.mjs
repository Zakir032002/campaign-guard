// Invented, normalized data. These short labels are intentionally not API identifiers.
export const names = ['Iris Chen','Leo Park','Maya Ross','Sam King','Zoe Hall']
export const people = ['Ari','Jia','Max','Ada','Ian','Bea','Dan']
export const cid = (owner, n) => owner+'-'+String(n).padStart(3,'0')
export function fixture() {
  const deal={workspace:'lab', account:'Arcwell', opportunity:'O7', revision:18, won:true}
  const campaigns=[], members=[]
  function add(owner, index, contact, due, account='Arcwell') {
    const campaign=cid(owner,index)
    members.push({row: 'L'+(members.length+1), campaign, owner, contact, account, due,
      state:'active', dispatched:false})
  }
  names.forEach((_,i)=>{
    const owner = 'R'+(i+1)
    for(let n=1;n<=102;n++) campaigns.push({id:cid(owner,n),owner,
      purpose:n<=100?'prospecting':n===101?'onboarding':'expansion'})
    // Seven people in multiple campaigns. A deadline is seconds since the CRM win.
    for(let j=0;j<people.length;j++)
      add(owner,[4,7,54,88][j%4],people[j],j===4?12+i:80+j*25+i)
    add(owner,54,people[0],185+i)
    if(i<2) add(owner,88,people[1],175+i)
    add(owner,101,people[0],14)
    add(owner,102,people[1],35)
    add(owner,4,'Other customer',52,'Highridge')
  })
  add('R1',7,'Shared domain',26,null)
  return {deal,campaigns,members}
}
export function classify(x) {
  const campaigns = new Map(x.campaigns.map(c=>[c.id,c]))
  const targets=[], review=[], preserve=[]
  for(const m of x.members) {
    const c = campaigns.get(m.campaign)
    if(!c || c.owner!==m.owner || !m.account || !['prospecting','expansion','onboarding'].includes(c.purpose))
      review.push(m)
    else if(x.deal.won===true && m.account===x.deal.account && m.state==='active' && c.purpose==='prospecting')
      targets.push(m)
    else preserve.push(m)
  }
  return {targets,review,preserve}
}
