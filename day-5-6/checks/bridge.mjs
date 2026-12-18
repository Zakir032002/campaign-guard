import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'

if(!existsSync(new URL('../../day-3-4/src/ledger.ts',import.meta.url))){
  console.log('UNTESTED | Parent Day 4 is absent. Standalone reference remains available.')
}else{
  const {compareParent}=await import('../../day-3-4/src/bridge.ts')
  const {directory,dispose}=await import('../lab/files.ts')
  const {initProject,labReview,reopenDeal}=await import('../lab/project.ts')
  const {parentView}=await import('../src/parent.ts')
  const d=directory()
  try{
    const r=await initProject(d)
    try{
      assert.equal(compareParent(),'PARENT_FIXTURE_MATCHED')
      const {fresh}=await parentView(r.parent)
      const reviewed=await labReview(r,['M1','M2','M3'])
      assert.equal(fresh.writeAllowed,false)
      assert.deepEqual(reviewed.plan.targets,fresh.candidates)
      assert.equal(reviewed.plan.jobs.length,3)
      await reopenDeal(r)
      await assert.rejects(parentView(r.parent),/NO_CURRENT_PREVIEW/)
      assert.equal(r.db.calls().length,0)
      console.log('PASS | Actual Day 4 digest and membership set, three jobs, reopen rejection and zero provider attempts.')
    }finally{r.close()}
  }finally{dispose(d)}
}
