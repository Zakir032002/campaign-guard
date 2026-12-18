import {Ledger} from '../src/ledger.ts'
import {baseline,change} from '../src/samples.ts'
import {sampleRun} from '../src/demo.ts'

async function work() {
  const ledger = new Ledger(process.argv[2])
  try {
    return await sampleRun(ledger,process.argv[3] === 'reopen' ? change(8,'E8',true,false) : baseline())
  } finally {
    ledger.close()
  }
}
if (process.send) {
  process.send('ready')
  process.once('message',async () => {
    try {
      const run = await work()
      process.send(run.result.receipt?.classification)
    } catch {
      process.exitCode = 1
    } finally {
      process.disconnect()
    }
  })
} else {
  try {
    const {result,state} = await work()
    console.log(JSON.stringify({status:result.status,reason:result.reason,receipt:result.receipt,state}))
  } catch {
    process.exitCode = 1
  }
}
