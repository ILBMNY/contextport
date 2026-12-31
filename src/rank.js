const stop = new Set('a an the is of to on and from for or with this in it how can i my what why did we do'.split(' '));

function words(value) {
  const tokens = value.normalize('NFKC').replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return tokens.filter(token => !stop.has(token));
}

function frequencies(tokens) {
  const counts = new Map();
  for (const term of tokens) counts.set(term, (counts.get(term) ?? 0) + 1);
  return counts;
}

function cosine(a, b) {
  let dot = 0;
  for (const [key, weight] of a) dot += weight * (b.get(key) ?? 0);
  return dot;
}

function normalize(vector) {
  let norm = 0;
  for (const weight of vector.values()) norm = Math.hypot(norm, weight);
  if (norm) for (const [key, weight] of vector) vector.set(key, weight / norm);
  return vector;
}

// Build a small, transient index over eligible notes only. The strongest matching
// documents can contribute related vocabulary, but never raw paths or source.
export function rankRelated(records, query) {
  const terms = new Set(words(query));
  if (!terms.size) return [];
  const docs = records.map(({ row, fields }) => {
    const title = words(row.task);
    const tokens = [...title, ...fields.flatMap(words), ...words(row.branch), ...words(row.commit ?? '')];
    return { row, fields, counts: frequencies(tokens), length: tokens.length };
  });
  const df = frequencies(docs.flatMap(doc => [...doc.counts.keys()]));
  const mean = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length || 1;
  const idf = term => Math.log(1 + (docs.length - df.get(term) + 0.5) / (df.get(term) + 0.5));
  for (const doc of docs) {
    const vector = new Map();
    doc.score = 0;
    for (const [term, freq] of doc.counts) {
      const weight = idf(term);
      vector.set(term, weight * (1 + Math.log(freq)));
      if (terms.has(term)) doc.score += weight * freq * 2.2 / (freq + 1.2 * (0.25 + 0.75 * doc.length / mean));
    }
    doc.vector = normalize(vector);
  }
  const anchors = docs.filter(doc => doc.score > 0).sort((a,b) => b.score - a.score).slice(0,3);
  if (!anchors.length) return [];
  const expansion = new Map();
  for (const doc of anchors) {
    for (const [term, weight] of doc.vector) {
      if (terms.has(term) || df.get(term) < 2 || df.get(term) === docs.length) continue;
      expansion.set(term, (expansion.get(term) ?? 0) + weight * doc.score);
    }
  }
  normalize(expansion);
  const results = [];
  for (const {row, fields, score, vector} of docs) {
    const similarity = cosine(vector, expansion);
    if (!score && similarity < 0.22) continue;
    const evidence = new Set([...vector.keys()].filter(term => terms.has(term) || expansion.has(term)));
    const overlap = field => words(field).reduce((n, term) =>
      n + (terms.has(term) ? 2 : evidence.has(term) ? 1 : 0), 0);
    const match = fields.map(field => [field, overlap(field)]).sort((a,b) => b[1] - a[1])[0];
    results.push({ ...row, score: (score ? 1 + score / anchors[0].score : 0) + similarity * 0.25,
      match: match?.[1] ? match[0] : undefined, reason: score ? 'keyword' : 'related',
      matchedTerms: [...evidence].slice(0, 8) });
  }
  return results;
}
