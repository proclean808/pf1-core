/** Secret detection + redaction. Applied to every ledger write and every outbound model payload. */
export const SECRET_PATTERNS = [
  { name: 'anthropic_key', re: /sk-ant-[A-Za-z0-9_\-]{20,}/g },
  { name: 'openai_key', re: /sk-(?:proj-)?[A-Za-z0-9]{20,}/g },
  { name: 'github_token', re: /gh[pousr]_[A-Za-z0-9]{30,}/g },
  { name: 'github_pat', re: /github_pat_[A-Za-z0-9_]{40,}/g },
  { name: 'aws_access_key', re: /AKIA[0-9A-Z]{16}/g },
  { name: 'slack_token', re: /xox[abprs]-[A-Za-z0-9-]{10,}/g },
  { name: 'vercel_token', re: /\bvercel_[A-Za-z0-9]{20,}/g },
  { name: 'google_api_key', re: /AIza[0-9A-Za-z_\-]{35}/g },
  { name: 'private_key_block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { name: 'bearer', re: /\bBearer\s+[A-Za-z0-9._\-]{20,}/g },
  { name: 'assigned_secret', re: /\b(?:api[_-]?key|secret|password|token)\s*[:=]\s*["']?[A-Za-z0-9_\-\/+]{16,}["']?/gi },
];

export function findSecrets(text) {
  const hits = [];
  for (const { name, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) hits.push({ name, index: m.index, length: m[0].length });
  }
  return hits;
}

export function redactString(text) {
  let out = text;
  for (const { name, re } of SECRET_PATTERNS) out = out.replace(re, `[REDACTED:${name}]`);
  return out;
}

/** Deep-redact any JSON-like value. */
export function redact(value) {
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v)]));
  }
  return value;
}
