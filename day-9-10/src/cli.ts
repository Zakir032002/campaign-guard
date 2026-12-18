import {writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {build,markup,get} from './report.ts'
import assert from 'node:assert/strict'
const mode=process.argv[2]??'summary'
if(mode==='brief'){
  console.log(get('demo/walkthrough.md'))
}else{
  const model=build(),data=JSON.stringify(model,null,2)+'\n',page=markup(model)
  const hash=(x:string)=>createHash('sha256').update(x).digest('hex')
  const manifest=hash(data)+'  examples/evidence.json\n'+hash(page)+'  Campaign-Guard-Operator.html\n'
  if(mode==='demo'){
    for(const [file,body] of [['examples/evidence.json',data],['Campaign-Guard-Operator.html',page],['examples/SHA256SUMS',manifest]])
      writeFileSync(new URL('../'+file,import.meta.url),body)
    console.log('Regenerated the local synthetic evidence, report and checksums.')
  }else if(mode==='check'){
    for(const [path,body] of [['examples/evidence.json',data],['Campaign-Guard-Operator.html',page],['examples/SHA256SUMS',manifest]])
      assert.ok(get(path)===body,'Stale demo artifact in '+path)
    console.log('PASS | Clean replay matched evidence, dashboard and SHA-256 manifest.')
  }else if(mode!=='summary')throw Error('UNKNOWN_MODE')
  if(mode!=='check')console.log(JSON.stringify({source:model.mode,comparison:model.trials[0],
    stages:model.recovery.frames.map(f=>({stage:f.label,...f.counts,decision:f.decision})),
    pilot:model.pilot.map(({rows,...rest})=>rest)},null,2))
}
