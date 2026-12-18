import { alias, aliases, canonical, compare, digest, exact, flag, nullableAlias, oneOf, requireInput } from './model.ts'
import type { Campaign, Coverage, ExpectedOwner, Link, Member, OwnerSnapshot, Page, Pilot, Scope, ScopeSnapshot } from './model.ts'
import { utc } from './salesforce.ts'

function every<T>(value:unknown, test:(item:unknown)=>item is T):value is T[] {
  return Array.isArray(value) && [...value].every(test)
}

function link(v:unknown):v is Link {
  return exact(v,['salesforceId','contactId','accountId','authority','status']) &&
    alias(v.salesforceId) && alias(v.contactId) && nullableAlias(v.accountId) &&
    oneOf(v.authority,['manual','domain_only','unreviewed']) && oneOf(v.status,['current','expired','merged'])
}

function campaign(v:unknown):v is Campaign {
  return exact(v,['id','owner','purpose','approved']) && alias(v.id) && alias(v.owner) &&
    oneOf(v.purpose,['prospecting','onboarding','expansion','mixed','unknown']) && flag(v.approved)
}

function member(v:unknown):v is Member {
  return exact(v,['id','owner','campaignId','contactId','state']) && alias(v.id) &&
    alias(v.owner) && alias(v.campaignId) && alias(v.contactId) && oneOf(v.state,['active','completed','stopped'])
}

function page(v:unknown):v is Page {
  return exact(v,['token','next','members']) && nullableAlias(v.token) &&
    nullableAlias(v.next) && every(v.members,member)
}

function ownerSnapshot(v:unknown):v is OwnerSnapshot {
  return exact(v,['owner','observedAt','inventoryComplete','campaignIds','pages']) &&
    alias(v.owner) && typeof v.observedAt === 'string' && flag(v.inventoryComplete) &&
    aliases(v.campaignIds) && every(v.pages,page)
}

export function parseScope(raw:unknown):ScopeSnapshot {
  requireInput(exact(raw,['workspaceId','orgId','accountId','observedAt','mappingVersion','policyVersion',
    'links','campaigns','exceptions','owners']))
  const {workspaceId,orgId,accountId,mappingVersion,policyVersion,links,campaigns,exceptions,owners} = raw
  requireInput(alias(workspaceId) && alias(orgId) && alias(accountId) && alias(mappingVersion) &&
    alias(policyVersion) && every(links,link) && every(campaigns,campaign) &&
    aliases(exceptions) && every(owners,ownerSnapshot))
  requireInput(new Set(campaigns.map(c => c.id)).size === campaigns.length &&
    new Set(owners.map(o => o.owner)).size === owners.length)
  return {workspaceId,orgId,accountId,mappingVersion,policyVersion,links,campaigns,exceptions,
    observedAt:utc(raw.observedAt),owners:owners.map(o => ({...o,observedAt:utc(o.observedAt)}))}
}

function pageGaps(pages:Page[]) {
  const lookup = new Map(pages.map(p => [p.token,p]))
  if (lookup.size !== pages.length) return ['REPEATED_PAGE']
  const seen = new Set<string|null>()
  let token:string|null = null
  for (;;) {
    if (seen.has(token)) return ['PAGE_LOOP']
    const page = lookup.get(token)
    if (!page) return ['MISSING_PAGE']
    seen.add(token)
    if (page.next === null) return seen.size === pages.length ? [] : ['UNLINKED_PAGE']
    token = page.next
  }
}

function ownerScope(expected:ExpectedOwner, snapshot:OwnerSnapshot|undefined,
  campaigns:Map<string,Campaign>, members:Map<string,{row:Member,observedBy:string}>):Coverage {
  const {owner} = expected
  const observedCampaigns = [...(snapshot?.campaignIds ?? [])].sort(compare)
  const missingCampaigns = expected.campaignIds.filter(c => !observedCampaigns.includes(c) ||
    campaigns.get(c)?.owner !== owner).sort(compare)
  const gaps = snapshot ? pageGaps(snapshot.pages) : ['MISSING_OWNER']
  const membershipComplete = !!snapshot && gaps.length === 0
  if (snapshot && !snapshot.inventoryComplete) gaps.push('INCOMPLETE_INVENTORY')
  if (missingCampaigns.length) gaps.push('MISSING_CAMPAIGN')
  const knownUnconfirmed = new Set(expected.knownMemberIds)
  for (const value of snapshot?.pages.flatMap(p => p.members) ?? []) {
    const old = members.get(value.id)
    requireInput(!old || old.observedBy === owner && canonical(old.row) === canonical(value))
    // Owner attribution comes from the read. A row asserting a different owner
    // cannot become a candidate even if that owner's policy looks eligible.
    members.set(value.id,{row:value,observedBy:owner})
    if (value.owner !== owner) gaps.push('MEMBER_OWNER_MISMATCH')
    else knownUnconfirmed.delete(value.id)
  }
  const knownMissing = [...knownUnconfirmed].sort(compare)
  if (knownMissing.length) gaps.push('KNOWN_MEMBERS_MISSING')
  return {owner,expectedCampaigns:[...expected.campaignIds].sort(compare),observedCampaigns,missingCampaigns,
    knownExpected:[...expected.knownMemberIds].sort(compare),knownMissing,observedAt:snapshot?.observedAt ?? null,inventoryComplete:!!snapshot?.inventoryComplete,
    membershipComplete,gaps:[...new Set(gaps)].sort(compare)}
}

export function assemble(raw:unknown, pilot:Pilot, accountId:string) {
  const snapshot = parseScope(raw)
  requireInput(snapshot.workspaceId === pilot.identity.workspaceId && snapshot.orgId === pilot.identity.orgId &&
    snapshot.accountId === accountId && pilot.accounts.includes(accountId))
  const {owners,...scopeFields} = snapshot
  requireInput(owners.every(s => pilot.expectedOwners.some(e => e.owner === s.owner)))
  const members = new Map<string,{row:Member,observedBy:string}>()
  const campaigns = new Map(snapshot.campaigns.map(c => [c.id,c]))
  const observedOwners = new Map(owners.map(o => [o.owner,o]))
  const coverage = [...pilot.expectedOwners].sort((a,b) => compare(a.owner,b.owner)).map(e =>
    ownerScope(e,observedOwners.get(e.owner),campaigns,members))
  const scope:Scope = {...scopeFields,coverage,members:[...members.values()].map(m => m.row)
    .sort((a,b) => compare(a.id,b.id))}
  return {scope, observedBy:new Map([...members].map(([id,value]) => [id,value.observedBy])),
    contentHash:digest({snapshot,coverage,identity:pilot.identity,ttlMs:pilot.ttlMs},true)}
}

export function scopeFresh(scope:Scope, now:number, ttlMs:number) {
  return Number.isFinite(now) && [scope.observedAt,...scope.coverage.flatMap(c => c.observedAt ? [c.observedAt] : [])]
    .every(time => {
      const age = now - Date.parse(time)
      return age >= 0 && age <= ttlMs
    })
}
