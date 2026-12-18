import {readFileSync} from 'node:fs'
import {pilot,stages} from './model.ts'
import {trial,recover} from '../lab/experiment.mjs'
export const get=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
export const fixture=()=>JSON.parse(get('fixtures/day8.json')).day8
export const roster=()=>JSON.parse(get('fixtures/scope.json')).members
export const reviewed={target:['M1','M2','M3'],preserve:['M4','M5','M6'],review:['M7','M8']}
export const pilotView=(e:Parameters<typeof pilot>[0])=>pilot(e,roster(),reviewed)
export function build(){
  const raw=recover()
  const scenarios=fixture()
  return {version:1,mode:'SIMULATED',native:'UNKNOWN',cues:JSON.parse(get('demo/cues.json')),
    trials:['late','clean','after','sibling'].map(k=>trial(k)),
    recovery:{...raw,frames:stages(raw.frames)},
    pilot:['afterRecheck','pendingApproval','lostAccess','baseline'].map(k=>pilotView(scenarios[k]))}
}
export function markup(data:unknown){
  const safe=JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
  return get('web/page.html').replace('/*STYLE*/',()=>get('web/styles.css'))
    .replace('/*APP*/',()=>get('web/view.js')).replace('/*REPORT*/',()=>safe)
}
