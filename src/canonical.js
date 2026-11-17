import { createHash } from 'node:crypto';

/** Deterministic JSON: sorted keys, no whitespace. Used for hashing and signing. */
export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

export function sha256(input) {
  return createHash('sha256').update(typeof input === 'string' ? input : canonical(input)).digest('hex');
}

/** Hash of an observed state snapshot. Equal hashes => state did not change. */
export const stateHash = (snapshot) => sha256(canonical(snapshot));
