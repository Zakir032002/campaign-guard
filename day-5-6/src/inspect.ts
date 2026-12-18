import { DatabaseSync } from 'node:sqlite'
import { validatePlan } from './operations.ts'
import type { Plan } from './operations.ts'
import type { State,Observation } from './outbox.ts'
import { executionReport } from './execution-report.ts'

export function inspectFile(path:string,run:string,at:number){
  const db=new DatabaseSync(path,{readOnly:true})
  try{
    db.exec('BEGIN')
    const intent=db.prepare('SELECT plan_json,decision_state FROM intents WHERE run=?').get(run)
    if(typeof intent?.plan_json!=='string')return null
    const plan=JSON.parse(intent.plan_json) as Plan
    validatePlan(plan)
    if(plan.run!==run)throw Error('TAMPERED_INTENT')
    return executionReport(plan,{
      decision:()=>intent.decision_state,
      states:id=>db.prepare('SELECT id,owner,phase,reason,attempts,until_ms,due,epoch FROM jobs WHERE run=? ORDER BY rowid')
        .all(id) as unknown as State[],
      attempts:id=>db.prepare('SELECT a.* FROM attempts a JOIN jobs j ON j.id=a.id WHERE j.run=?').all(id),
      observations:id=>db.prepare(`SELECT o.id,o.body FROM observations o JOIN jobs j ON j.id=o.id
        WHERE j.run=? ORDER BY o.seq`).all(id).map(o=>({id:String(o.id),...JSON.parse(String(o.body)) as Observation}))
    },at)
  }finally{db.close()}
}
