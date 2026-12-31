// Deliberately conservative. This filters the rendered preview, not local storage.
export function redact(text) {
  return text
    .replace(/\b(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-)[\w-]{12,}/gi, '[REDACTED]')
    .replace(/\bAKIA[A-Z0-9]{16}\b/g, '[REDACTED]')
    .replace(/\bBearer\s+[^\s\x60]+/gi, 'Bearer [REDACTED]')
    .replace(/(\b(?:password|passwd|token|api[_-]?key|secret|access[_-]?key)\b["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s\x60]+)/gi, '$1[REDACTED]')
    .replace(/(https?:\/\/)[^/\s\x60@]+@/gi, '$1[REDACTED]@');
}
