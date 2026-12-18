// Independent SQLite connection for the one-slot race.
import {budget} from '../src/budget.ts'
const [file,id,time]=process.argv.slice(2)
const ledger=budget(file)
process.send('ready')
process.once('message',()=>{
  try{
    const r=ledger.reserve({owner:'A',surface:'campaign',attempt:id},Number(time))
    process.send(r.ok?'granted':'denied')
  }finally{ledger.close();process.disconnect()}
})
