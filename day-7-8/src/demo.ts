import {day7,day8} from '../lab/scenario.ts'
const section=process.argv[2]??'all'
if(!['day7','day8','all'].includes(section))throw Error('UNKNOWN_SECTION')
console.log(JSON.stringify(section==='day7'?day7():section==='day8'?day8():{day7:day7(),day8:day8()},null,2))
