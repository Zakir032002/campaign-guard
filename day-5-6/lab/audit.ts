import type { LocalProvider } from './fake-fuse.ts'

// Only the harness may look at simulator-internal calls. The worker and its
// evidence reducer consume independent read observations instead.
export function fixtureScore(db:Pick<LocalProvider,'calls'>){
  const calls=db.calls()
  return {providerRequests:calls.length,accepted:calls.filter(c=>c.status===204).length,
    effects:calls.reduce((n,c)=>n+Number(c.effects),0)}
}
