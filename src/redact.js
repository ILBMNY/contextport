import { stripVTControlCharacters } from 'node:util';

export function maskLine(value) {
  return redact(stripVTControlCharacters(value)
    .replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, ' '));
}

// Deliberately conservative. Always review before sharing.
export function redact(text) {
  return text
    .replace(/\b(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-)[\w-]{12,}/gi, '[REDACTED]')
    .replace(/\bAKIA[A-Z0-9]{16}\b/g, '[REDACTED]')
    .replace(/\bBearer\s+[^\s\x60]+/gi, 'Bearer [REDACTED]')
    .replace(/(\b(?:password|passwd|token|api[_-]?key|secret|access[_-]?key)\b["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s\x60]+)/gi, '$1[REDACTED]')
    .replace(/(https?:\/\/)[^/\s\x60@]+@/gi, '$1[REDACTED]@');
}
