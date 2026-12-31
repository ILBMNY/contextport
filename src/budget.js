import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ordinaryText = { allowedSpecial: new Set(), disallowedSpecial: new Set() };

export function tokenEncoding(value = 'o200k_base') {
  if (value !== 'o200k_base' && value !== 'cl100k_base') {
    throw Error('Choose o200k_base or cl100k_base for the token encoding.');
  }
  return value;
}

export function count(text, encoding) {
  const { countTokens } = tokenEncoding(encoding) === 'cl100k_base'
    ? require('gpt-tokenizer/encoding/cl100k_base')
    : require('gpt-tokenizer/encoding/o200k_base');
  return countTokens(text, ordinaryText);
}

const labels = new Map([
  ['Current goal','Goal'], ['Next steps','Next'], ['Known issues','Issue'],
  ['Failed attempts','Failed'], ['Focus files','Focus'], ['Decisions','Decision']
]);

// Work only from the rendered (possibly masked) lines. Never slice a code
// span at an arbitrary token boundary or shorten a path into another path.
function compactNotes(header, blocks, notice, fits) {
  const entries = blocks.map(block => {
    const [heading,, line] = block.split('\n', 3);
    return { label: labels.get(heading.slice(3)), text: line.replace(/^- /, '') };
  });
  const format = rows => [header, '', ...rows.filter(Boolean)].join('\n') + notice;
  const rows = entries.map(({label, text}) => '- ' + label + ' ' + text);
  if (fits(format(rows))) return format(rows);

  // Reserve space for each note before extending individual excerpts.
  const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
  const excerpts = entries.map(({label, text}, i) => {
    if (label === 'Focus' || !/^`[^`]*`$/.test(text)) return () => rows[i];
    const parts = Array.from(segmenter.segment(text.slice(1, -1)), x => x.segment);
    return n => n >= parts.length ? rows[i] :
      '- ' + label + ' `' + parts.slice(0, n).join('') + '…`';
  });
  const kept = [];
  for (const excerpt of excerpts) {
    const row = excerpt(8);
    kept.push(fits(format([...kept, row])) ? row : '');
  }
  // Fill short notes first so a long goal doesn't crowd out a complete next step.
  const order = entries.map((_, i) => i).sort((a,b) => rows[a].length - rows[b].length);
  for (const i of order) {
    const excerpt = excerpts[i];
    if (!kept[i] || kept[i] === rows[i]) continue;
    let low = 9, high = entries[i].text.length;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const next = [...kept];
      next[i] = excerpt(mid);
      if (fits(format(next))) {
        kept[i] = next[i];
        low = mid + 1;
      } else high = mid - 1;
    }
  }
  const result = format(kept);
  return kept.some(Boolean) && fits(result) ? result : null;
}

export function fitReport(report, chars, tokens, compactHeader, encoding) {
  const fits = text => text.length <= chars && (tokens === Infinity || count(text, encoding) <= tokens);
  if (fits(report)) return report;
  const reason = report.length > chars && tokens !== Infinity && count(report, encoding) > tokens
    ? '--max-chars and --max-tokens' : report.length > chars ? '--max-chars' : '--max-tokens';
  const notice = '\n\n_Trimmed to fit ' + reason + '._\n';
  // When several note sections compete for a small prompt, reserve one
  // complete line per section before spending space on repeated items.
  const blocks = report.trimEnd().split(/\n\n(?=## )/);
  const essentials = [...labels.keys()].map(title => blocks.find(block => block.startsWith('## ' + title + '\n')))
    .filter(Boolean);
  if (essentials.length) {
    const selected = new Map();
    let used = blocks[0];
    for (const block of essentials) {
      const first = block.split('\n').slice(0,3).join('\n');
      if (fits(used + '\n\n' + first + notice)) {
        selected.set(block, first);
        used += '\n\n' + first;
      }
    }
    if (selected.size < essentials.length && compactHeader) {
      const compact = compactNotes(compactHeader(), essentials, notice, fits);
      if (compact) return compact;
    }
    if (selected.size && essentials.length > 1) {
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
