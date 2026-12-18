import {mkdtempSync,writeFileSync,renameSync,rmSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {handoff,recordingInput} from '../src/project-report.ts'
import {browser,executable} from '../lab/browser.mjs'

try{
  process.umask(0o077)
  if(!executable('chromium')||!executable('ffmpeg')||!executable('ffprobe'))throw Error('LOCAL_RECORDING_TOOLS_REQUIRED')
  const {model,digest}=await recordingInput()
  const manifest=join(handoff,'recording.json')
  writeFileSync(manifest,JSON.stringify({status:'HELD',reason:'RECORDING_IN_PROGRESS'},null,2)+'\n',{mode:0o600})
  const dir=mkdtempSync(join(handoff,'capture-'))
  const sequence=[]
  let app
  try{
    app=await browser()
    await app.viewport(1600,900)
    await app.open(join(handoff,'operator.html'))
    const cues=model.cues
    await app.evaluate("document.getElementById('play').click(); document.getElementById('pause').click()")
    const captions=[]
    for(let i=0;i<cues.length;i++){
      if(i)await app.evaluate("document.getElementById('next').click()")
      const caption=await app.evaluate("['chapter','words','pause'].map(id=>document.getElementById(id).textContent)")
      if(!caption[0].startsWith((i+1)+' / 12')||caption[2]!=='Resume'||!caption[1])throw Error('INCORRECT_CAPTURE_STATE')
      const frame=await app.screenshot()
      if(frame.length<15000)throw Error('BLANK_FRAME')
      const image='c'+i+'.png'
      writeFileSync(join(dir,image),frame)
      sequence.push("file '"+image+"'",'duration '+((cues[i+1]?.[0]??90)-cueTime(cues[i])))
      captions.push({at:cues[i][0],title:caption[0],caption:caption[1]})
    }
    if(app.errors.length||app.requested.some(u=>/^https?:/.test(u)&&u!==app.local))throw Error('CAPTURE_BROWSER_ERROR')
    sequence.push("file 'c"+(cues.length-1)+".png'")
    writeFileSync(join(dir,'captures.ffconcat'),sequence.join('\n')+'\n')
    const video=join(dir,'video.mp4')
    const encode=spawnSync('ffmpeg',['-loglevel','error','-n','-f','concat','-safe','1','-i','captures.ffconcat',
      '-vf','fps=24,format=yuv420p','-frames:v','2160','-c:v','libx264','-preset','veryfast','-crf','16',
      '-threads','4','-movflags','+faststart','-an',video],{cwd:dir,timeout:90000,encoding:'utf8'})
    if(encode.status!==0)throw Error('ENCODING_FAILED '+encode.stderr)
    const check=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
      'stream=width,height,duration,nb_frames','-of','json',video],{timeout:6000,encoding:'utf8'})
    const stream=JSON.parse(check.stdout).streams[0]
    if(stream.width!==1600||stream.height!==900||Number(stream.duration)!==90||Number(stream.nb_frames)!==2160)
      throw Error('INVALID_VIDEO_FORMAT')
    const decoded=spawnSync('ffmpeg',['-v','error','-xerror','-i',video,'-f','null','-'],
      {timeout:90000,encoding:'utf8'})
    if(decoded.status!==0)throw Error('VIDEO_DECODE_FAILED')
    const current=await recordingInput()
    if(current.digest!==digest)throw Error('CAPTURE_CHANGED')
    const hash=createHash('sha256').update(readFileSync(video)).digest('hex')
    renameSync(video,join(handoff,'Campaign-Guard-Walkthrough.mp4'))
    writeFileSync(join(dir,'recording.json'),JSON.stringify({status:'CAPTURED',source:'SIMULATED',
      operatorSha256:digest,videoSha256:hash,seconds:90,frames:2160,width:1600,height:900,silent:true,captions},null,2)+'\n',{mode:0o600})
    renameSync(join(dir,'recording.json'),manifest)
    console.log('Captured the 90-second offline walkthrough from the current project dashboard.')
  }finally{
    if(app)await app.close()
    rmSync(dir,{recursive:true,force:true})
  }
}catch(error){
  const code=error instanceof Error?error.message.split(' ',1)[0]:'RECORDING_ERROR'
  console.error('Recording held ('+(/^[A-Z_]+$/.test(code)?code:'RECORDING_ERROR')+'). Check project evidence and local tools.')
  process.exitCode=1
}
function cueTime(cue){return cue[0]}
