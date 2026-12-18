import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

export function directory(){return mkdtempSync(join(tmpdir(),'guard56-'))}
export function dispose(dir:string){rmSync(dir,{recursive:true,force:true})}
