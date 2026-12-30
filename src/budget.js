import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ordinaryText = { allowedSpecial: new Set(), disallowedSpecial: new Set() };

export function count(text) {
  const { countTokens } = require('gpt-tokenizer/encoding/o200k_base');
  return countTokens(text, ordinaryText);
}

export function fitReport(report, chars, tokens) {
  const fits = text => text.length <= chars && (tokens === Infinity || count(text) <= tokens);
  if (fits(report)) return report;
  const reason = report.length > chars && tokens !== Infinity && count(report) > tokens
    ? '--max-chars and --max-tokens' : report.length > chars ? '--max-chars' : '--max-tokens';
  const notice = '\n\n_Trimmed to fit ' + reason + '._\n';
  const lines = report.trimEnd().split('\n');
  let low = 1, high = lines.length, best = '';
  // Only retain candidates measured with their final notice and whitespace.
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const kept = lines.slice(0, mid).join('\n').trimEnd().replace(/\n+## [^\n]+$/, '');
    const candidate = kept + notice;
    if (fits(candidate)) {
      best = candidate;
      low = mid + 1;
    } else high = mid - 1;
  }
  return best;
}
