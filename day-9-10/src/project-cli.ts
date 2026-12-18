import {collect,publish} from './project-report.ts'
try{
  process.umask(0o077)
  const [mode,...other]=process.argv.slice(2)
  if(other.length||!['demo','capture','report'].includes(mode))throw Error('INVALID_COMMAND')
  if(mode==='capture'||mode==='demo')await collect()
  if(mode!=='capture'){
    const model=await publish()
    if(model.state==='HELD'){
      console.error('Operator evidence held. '+('reason' in model?model.reason:'INVALID_CAPTURE'))
      process.exitCode=1
    }else{
      console.log('Built the read-only simulator report at .local/operator.html')
      console.log(JSON.stringify({source:model.source,cases:model.pilot.map(p=>[p.kind,p.verified,p.expected,p.scopedCoverage])}))
    }
  }else console.log('Captured the actual isolated Day 8 simulator evidence.')
}catch{
  console.error('Local operator run held. No report was released from this input.')
  process.exitCode=1
}
