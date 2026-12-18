export class EvidenceError extends Error {
  constructor() {
    super('Invalid sanitized evidence. Check the field names, types, control rows and opaque aliases.')
  }
}

export function exact(value:unknown, keys:readonly string[]):value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key))
}

export function oneOf<T extends string>(value:unknown, options:readonly T[]):value is T {
  return options.some(option => option === value)
}

// Purpose-specific numeric aliases prevent names, emails, URLs and arbitrary token strings.
export const evidenceAlias = (value:unknown):value is string =>
  typeof value === 'string' && /^(?:T|EV|RUN)-[0-9]{1,9}$/.test(value)
