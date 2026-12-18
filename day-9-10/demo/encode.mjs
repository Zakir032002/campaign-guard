// Optional encoding step. Input frames are 1600 x 900 local dashboard captures.
import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
if(!process.argv[2]||!process.argv[3])throw Error('Usage: node demo/encode.mjs FRAMES_DIR NEW_VIDEO_FILE')
const dir=resolve(process.argv[2]),out=resolve(process.argv[3])
const cues=JSON.parse(readFileSync(new URL('cues.json',import.meta.url),'utf8'))
const parts=[]
for(const [i,cue] of cues.entries()){
  if(statSync(join(dir,'c'+i+'.png')).size<15000)throw Error('CHECK_BLANK_FRAME_'+i)
  parts.push("file 'c"+i+".png'",'duration '+((cues[i+1]?.[0]??90)-cue[0]))
}
parts.push("file 'c"+(cues.length-1)+".png'")
writeFileSync(join(dir,'captures.ffconcat'),parts.join('\n')+'\n')
const filter="[0:v]fps=24,format=yuv420p[body];color=c=0x81E3C6:s=1600x6:r=24:d=90[line];[body][line]overlay=x='-1600+1600*t/90':y=894:eval=frame:shortest=1[out]"
const run=spawnSync('ffmpeg',['-loglevel','error','-n','-f','concat','-safe','1','-i','captures.ffconcat',
  '-filter_complex',filter,'-map','[out]','-frames:v','2160','-c:v','libx264','-preset','veryfast','-crf','16','-threads','4',
  '-movflags','+faststart','-metadata','title=Campaign Guard | Offline engineering walkthrough','-an',out],{cwd:dir,stdio:'inherit'})
if(run.status!==0)throw Error('ENCODING_FAILED')
