import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {html} from '../day-9-10/src/project-report.ts'

const base=new URL('../day-9-10/.local/',import.meta.url)
const bytes=file=>readFileSync(new URL(file,base))
const json=file=>JSON.parse(bytes(file).toString())
const hash=file=>createHash('sha256').update(bytes(file)).digest('hex')
const m=json('operator.json')
assert.deepEqual([m.schema,m.state,m.source,m.native,m.demand,m.liveValidation],
  [2,'AVAILABLE','SIMULATED','UNKNOWN','UNKNOWN','UNTESTED'])
assert.equal(bytes('operator.html').toString(),html(m))
assert.equal(bytes('operator.sha256').toString(),['operator.json','operator.html'].map(f=>hash(f)+'  '+f+'\n').join(''))
assert.equal(m.cues.length,12)
assert.equal(m.pilot.length,9)
const pilot=name=>m.pilot.find(p=>p.kind===name)
for(const [name,verified,status] of [
  ['healthy',3,'COMPLETE'],['lostReceipt',3,'COMPLETE'],['lostAccess',1,'HELD'],
  ['newEnrollment',3,'HELD'],['pendingApproval',2,'HELD'],['quotaExhaustion',2,'HELD'],
  ['controlDrift',3,'HELD'],['sibling',2,'HELD'],['newCampaign',3,'HELD']
]){
  const p=pilot(name)
  assert.deepEqual([p.verified,p.expected,p.scopedCoverage],[verified,3,status],name)
}
assert.ok(pilot('newEnrollment').discoveries.some(d=>d.key==='A/P1/C2/M9'))
assert.ok(pilot('newEnrollment').late.includes('A/P1/S1'))
assert.ok(pilot('newEnrollment').activity.includes('A/P1/S2'))
assert.deepEqual(pilot('newCampaign').discoveries.map(d=>d.key),['A/NEW/C1/M9'])
assert.deepEqual(pilot('newCampaign').activity,['A/NEW/S9'])
assert.deepEqual(pilot('newCampaign').late,[])
const before=m.trials.find(t=>t.kind==='late')
const after=m.trials.find(t=>t.kind==='after')
assert.deepEqual([before.reviewed,before.eligible,before.cached.eligibleStopped,before.direct.eligibleStopped],[42,43,42,43])
assert.deepEqual([before.cached.requests,before.direct.requests],[35,70])
assert.deepEqual(before.cached.missed,['L-NEW'])
for(const branch of [after.cached,after.direct])assert.ok(branch.missed.includes('L-NEW'))
const restart=m.recovery.frames[2].counts
const end=m.recovery.frames.at(-1).counts
assert.deepEqual([restart.verified,restart.open,end.verified,end.late],[34,8,42,1])
console.log('Verified the integrated dashboard, nine pilot cases and separate coverage and recovery experiments.')
if(process.argv.includes('--movie')){
  const record=json('recording.json')
  const movie='Campaign-Guard-Walkthrough.mp4'
  assert.equal(record.status,'CAPTURED')
  assert.equal(record.source,'SIMULATED')
  assert.equal(record.operatorSha256,hash('operator.html'))
  assert.equal(record.videoSha256,hash(movie))
  assert.deepEqual([record.width,record.height,record.frames,record.seconds,record.silent],[1600,900,2160,90,true])
  assert.equal(record.captions.length,12)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json','day-9-10/.local/'+movie],{encoding:'utf8'}))
  assert.equal(probe.streams.length,1)
  const s=probe.streams[0]
  assert.deepEqual([s.codec_type,s.codec_name,s.width,s.height,Number(s.nb_frames),Number(s.duration),s.r_frame_rate],
    ['video','h264',1600,900,2160,90,'24/1'])
  console.log('Verified the recording manifest, media properties and both file hashes.')
}
