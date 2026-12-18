import { DatabaseSync } from 'node:sqlite'
import { digest } from './model.ts'
import type { Current, Signal } from './model.ts'
import { matches } from './salesforce.ts'
import type { Preview } from './preview.ts'

const stream = (s:Signal) => [s.workspaceId,s.orgId,s.opportunityId] as const
const key = (s:Signal) => [...stream(s),s.revision] as const
const predicate = 'workspace = ? AND org = ? AND opportunity = ?'
const atRevision = predicate + ' AND revision = ?'

export function semanticFingerprint(s:Signal) {
  return digest([...key(s),s.previousWon,s.won,s.previousAccountId,s.accountId])
}

export type Receipt = {
  classification:'ACCEPTED'|'DUPLICATE'|'NOOP'|'REOPENED'|'HELD'|'BLOCKED'|'STALE',
  reason:string,revision:number,superseded:number|null
}

export class Ledger {
  #db:DatabaseSync
  constructor(path = ':memory:') {
    this.#db = new DatabaseSync(path)
    try {
      this.#db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;')
      this.#transaction(() => this.#db.exec(`
        CREATE TABLE IF NOT EXISTS streams (
          workspace TEXT, org TEXT, opportunity TEXT, revision INTEGER NOT NULL,
          PRIMARY KEY (workspace,org,opportunity)
        ) STRICT, WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS events (
          workspace TEXT, org TEXT, opportunity TEXT, revision INTEGER,
          fingerprint TEXT NOT NULL, delivery TEXT NOT NULL, account TEXT, won INTEGER NOT NULL,
          classification TEXT NOT NULL, reason TEXT NOT NULL,
          PRIMARY KEY (workspace,org,opportunity,revision)
        ) STRICT, WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS conflicts (
          workspace TEXT, org TEXT, opportunity TEXT, revision INTEGER,
          fingerprint TEXT, delivery TEXT NOT NULL,
          PRIMARY KEY (workspace,org,opportunity,revision,fingerprint),
          FOREIGN KEY (workspace,org,opportunity,revision) REFERENCES events
        ) STRICT, WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS intents (
          workspace TEXT, org TEXT, opportunity TEXT, revision INTEGER,
          standing TEXT NOT NULL CHECK (standing IN ('PENDING','HELD')),
          reason TEXT NOT NULL, generation INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (workspace,org,opportunity,revision),
          FOREIGN KEY (workspace,org,opportunity,revision) REFERENCES events
        ) STRICT, WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS reviews (
          workspace TEXT, org TEXT, opportunity TEXT, revision INTEGER, generation INTEGER,
          report TEXT NOT NULL, published_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
          PRIMARY KEY (workspace,org,opportunity,revision,generation),
          FOREIGN KEY (workspace,org,opportunity,revision) REFERENCES intents
        ) STRICT, WITHOUT ROWID;
        CREATE UNIQUE INDEX IF NOT EXISTS one_pending_intent
          ON intents(workspace,org,opportunity) WHERE standing = 'PENDING';
      `))
    } catch (err) {
      this.#db.close()
      throw err
    }
  }
  close() { this.#db.close() }

  #transaction<T>(operation:()=>T):T {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      this.#db.exec('COMMIT')
      return result
    } catch (err) {
      if (this.#db.isTransaction) this.#db.exec('ROLLBACK')
      throw err
    }
  }

  #insert(s:Signal, receipt:Receipt) {
    this.#db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?,?)').run(
      ...key(s),semanticFingerprint(s),s.deliveryId,s.accountId,Number(s.won),receipt.classification,receipt.reason)
  }

  #head(s:Signal) {
    return this.#db.prepare('SELECT revision FROM streams WHERE ' + predicate).get(...stream(s))
  }

  accept(s:Signal, current:Current|null, readReason:string|null, completeStream:boolean):Receipt {
    return this.#transaction(() => {
      const result = (classification:Receipt['classification'],reason:string,superseded:number|null = null) =>
        ({classification,reason,revision:s.revision,superseded})
      const old = this.#db.prepare('SELECT fingerprint FROM events WHERE ' + atRevision).get(...key(s))
      if (old) {
        if (old.fingerprint === semanticFingerprint(s)) {
          if (readReason || !matches(s,current)) this.#hold(s,'DUPLICATE_CURRENT_MISMATCH')
          return result('DUPLICATE','SEMANTIC_REDELIVERY')
        }
        this.#db.prepare('INSERT OR IGNORE INTO conflicts VALUES (?,?,?,?,?,?)').run(
          ...key(s),semanticFingerprint(s),s.deliveryId)
        const held = this.#hold(s,'REVISION_CONFLICT')
        return result('BLOCKED','REVISION_CONFLICT',held ? s.revision : null)
      }
      const head = this.#head(s)
      if (head && s.revision < Number(head.revision)) {
        const stale = result('STALE','OLDER_UNSEEN_REVISION')
        this.#insert(s,stale)
        return stale
      }
      const pending = this.#db.prepare(
        `SELECT revision FROM intents WHERE ${predicate} AND standing = 'PENDING'`).get(...stream(s))
      const superseded = pending ? Number(pending.revision) : null
      let historyIssue:string|null = null
      if (head) {
        const prevRevision = Number(head.revision)
        if (s.revision === prevRevision + 1) {
          const prior = this.#db.prepare(`SELECT account,won FROM events WHERE ${atRevision}`)
            .get(...stream(s),prevRevision)!
          const disputed = this.#db.prepare(`SELECT 1 FROM conflicts WHERE ${atRevision} LIMIT 1`)
            .get(...stream(s),prevRevision)
          if (disputed || prior.account !== s.previousAccountId || prior.won !== Number(s.previousWon))
            historyIssue = 'PRIOR_STATE_CONFLICT'
        } else if (completeStream) historyIssue = 'MISSING_SOURCE_REVISION'
      }
      let receipt:Receipt
      if (s.accountId === null || s.previousAccountId === null)
        receipt = result('HELD','MISSING_ACCOUNT',superseded)
      else if (s.accountId !== s.previousAccountId) receipt = result('HELD','ACCOUNT_CHANGED',superseded)
      else if (readReason || !matches(s,current)) receipt = result('HELD',readReason ?? 'CURRENT_MISMATCH',superseded)
      else if (historyIssue) receipt = result('HELD',historyIssue,superseded)
      else if (!s.previousWon && s.won) receipt = result('ACCEPTED','RISING_EDGE',superseded)
      else if (s.previousWon && !s.won) receipt = result('REOPENED','DEAL_REOPENED',superseded)
      else receipt = result('NOOP','NO_WIN_TRANSITION',superseded)

      this.#insert(s,receipt)
      this.#db.prepare(`
        INSERT INTO streams VALUES (?,?,?,?)
        ON CONFLICT(workspace,org,opportunity) DO UPDATE SET revision = excluded.revision`).run(...key(s))
      if (superseded !== null) this.#hold({...s,revision:superseded},receipt.classification === 'REOPENED'
        ? 'DEAL_REOPENED' : 'SUPERSEDED_REVISION')
      if (receipt.classification === 'ACCEPTED') this.#db.prepare(`
        INSERT INTO intents (workspace,org,opportunity,revision,standing,reason)
        VALUES (?,?,?,?,'PENDING','AWAITING_PREVIEW')`).run(...key(s))
      return receipt
    })
  }

  #hold(s:Signal, reason:string) {
    return Number(this.#db.prepare(`
      UPDATE intents SET standing = 'HELD', reason = ?
      WHERE ${atRevision} AND standing = 'PENDING'`).run(reason,...key(s)).changes) > 0
  }

  beginReview(s:Signal):{generation:number|null,reason:string} {
    const row = this.#db.prepare(`
      UPDATE intents SET generation = generation + 1, reason = 'COMPUTING'
      WHERE ${atRevision} AND standing = 'PENDING'
      AND EXISTS (SELECT 1 FROM events WHERE ${atRevision} AND fingerprint = ?)
      RETURNING generation`).get(...key(s),...key(s),semanticFingerprint(s))
    if (row) return {generation:Number(row.generation),reason:'COMPUTING'}
    const prior = this.#db.prepare('SELECT reason FROM intents WHERE ' + atRevision).get(...key(s))
    return {generation:null,reason:prior ? String(prior.reason) : 'NO_PENDING_INTENT'}
  }

  abandon(s:Signal,generation:number,reason:string,holdIntent:boolean) {
    this.#db.prepare(`
      UPDATE intents SET reason = ?, standing = ?
      WHERE ${atRevision} AND generation = ? AND standing = 'PENDING' AND reason = 'COMPUTING'`).run(
        reason,holdIntent ? 'HELD' : 'PENDING',...key(s),generation)
  }

  publish(s:Signal,generation:number,report:Preview,now:number,expires:number) {
    return this.#transaction(() => {
      const changed = this.#db.prepare(`
        UPDATE intents SET reason = 'CURRENT'
        WHERE ${atRevision} AND generation = ? AND standing = 'PENDING' AND reason = 'COMPUTING'`)
        .run(...key(s),generation).changes
      if (Number(changed) !== 1) return false
      this.#db.prepare('INSERT INTO reviews VALUES (?,?,?,?,?,?,?,?)')
        .run(...key(s),generation,JSON.stringify(report),now,expires)
      return true
    })
  }

  // Expiry and the current generation guard the local pointer. Older immutable
  // artifacts remain available for offline audit through the database.
  view(s:Signal,now:number):Preview|null {
    const row = this.#db.prepare(`
      SELECT r.report FROM intents i JOIN reviews r USING (workspace,org,opportunity,revision,generation)
      WHERE i.workspace = ? AND i.org = ? AND i.opportunity = ? AND i.revision = ?
      AND i.standing = 'PENDING' AND i.reason = 'CURRENT' AND r.published_at <= ? AND r.expires_at >= ?
      AND EXISTS (SELECT 1 FROM events WHERE ${atRevision} AND fingerprint = ?)`).get(
      ...key(s),now,now,...key(s),semanticFingerprint(s))
    return typeof row?.report === 'string' ? JSON.parse(row.report) as Preview : null
  }

  summary(s:Signal) {
    const counts = (table:'events'|'intents'|'conflicts'|'reviews') => Number(this.#db.prepare(
      `SELECT count(*) AS total FROM ${table} WHERE ${predicate}`).get(...stream(s))!.total)
    const intents = this.#db.prepare(
      'SELECT revision, standing, reason FROM intents WHERE ' + predicate + ' ORDER BY revision').all(...stream(s))
    return {events:counts('events'),conflicts:counts('conflicts'),intentCount:counts('intents'),
      publishedReviews:counts('reviews'),pending:intents.filter(i => i.standing === 'PENDING').length,intents}
  }
}
