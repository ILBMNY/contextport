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
  // When several note sections compete for a small prompt, reserve one
  // complete line per section before spending space on repeated items.
  const blocks = report.trimEnd().split(/\n\n(?=## )/);
  const headers = ['Current goal','Next steps','Known issues','Failed attempts','Focus files','Decisions'];
  const essentials = headers.map(title => blocks.find(block => block.startsWith('## ' + title + '\n')))
    .filter(Boolean);
  if (essentials.length > 1) {
    const selected = new Map();
    let used = blocks[0];
    for (const block of essentials) {
      const first = block.split('\n').slice(0,3).join('\n');
      if (fits(used + '\n\n' + first + notice)) {
        selected.set(block, first);
        used += '\n\n' + first;
      }
    }
    if (selected.size) {
      // Keep the compact priority order and retain all unselected lines once.
      const tail = [];
      for (const block of blocks.slice(1)) {
        const first = selected.get(block);
        if (!first) tail.push(block);
        else if (first !== block) tail.push(block.split('\n')[0] + ' (continued)\n\n' + block.slice(first.length).trimStart());
      }
      report = [used, ...tail].join('\n\n');
    }
  }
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
