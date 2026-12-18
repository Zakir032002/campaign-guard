import {open,work} from './worker.mjs'
const db=open(process.argv[2])
work(db,{crash:true,unavailable:['R5']})
throw Error('Expected the process to exit at the crash point')
