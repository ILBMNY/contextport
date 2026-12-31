import { count } from './budget.js';
import { excerptTitles } from './render.js';

// Measure the final Markdown. Notes and source text never enter the receipt.
export function receipt(report, data) {
  const measure = text => count(text, data.encoding);
  const notice = /\n\n_Trimmed to fit [^\n]+\._\n$/;
  const sections = report.replace(notice,'').split('\n\n## ');
  const excerpts = [];
  for (const [kind,title] of Object.entries(excerptTitles)) {
    const section = sections.find(text => text.startsWith(title+'\n\n'));
    const blocks = section?.split('\n\n').slice(1) ?? [];
    for (const [i,item] of (data[kind] ?? []).entries()) {
      const name = blocks[2*i];
      const body = blocks[2*i+1];
      const shown = body ? body.trimEnd().split('\n').length : 0;
      const text = [name,body].filter(Boolean).join('\n\n').trimEnd();
      excerpts.push({kind, path:item.name, availableLines:item.lines.length, shownLines:shown,
        clippedLines:item.lines.slice(0,shown).filter(line => line.length > 200).length,
        tokens:text ? measure(text) : 0});
    }
  }
  return {encoding:data.encoding, tokens:measure(report), characters:report.length,
    files:data.files.length, trimmed:notice.test(report), excerpts};
}
