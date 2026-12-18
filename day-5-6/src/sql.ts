import {DatabaseSync} from 'node:sqlite'
export function connect(path:string) {
  const db=new DatabaseSync(path)
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
    return db
  } catch(error) {
    db.close()
    throw error
  }
}
export function atomic<T>(db:DatabaseSync,fn:()=>T):T {
  db.exec('BEGIN IMMEDIATE')
  try {const result=fn();db.exec('COMMIT');return result}
  catch(error){ if(db.isTransaction)db.exec('ROLLBACK');throw error }
}
