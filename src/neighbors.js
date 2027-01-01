import { maskLine } from './redact.js';

// Bind local names in memory. No compiler host access to node_modules,
// project config, reference directives or the filesystem is needed.
export function importUses(ts, ast, bindings) {
  const uses = new Map();
  if (!bindings.size) return uses;
  const name = ast.fileName;
  const options = {noLib:true, noResolve:true, allowJs:true, types:[], target:ts.ScriptTarget.Latest};
  const host = {
    fileExists:file => file === name, readFile:() => undefined,
    getSourceFile:file => file === name ? ast : undefined,
    getDefaultLibFileName:() => '', getCurrentDirectory:() => '/',
    getCanonicalFileName:file => file, useCaseSensitiveFileNames:() => true,
    getNewLine:() => '\n', writeFile:() => {}
  };
  const checker = ts.createProgram([name],options,host).getTypeChecker();
  const bySymbol = new Map();
  for (const [identifier,dep] of bindings) {
    const symbol = checker.getSymbolAtLocation(identifier);
    if (symbol) bySymbol.set(symbol,dep);
  }
  function visit(node) {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) {
      const symbol = ts.isShorthandPropertyAssignment(node.parent) ?
        checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
      const dep = bySymbol.get(symbol);
      if (dep) {
        const entry = uses.get(dep) ?? {count:0,first:ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1};
        entry.count++;
        uses.set(dep,entry);
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(ast);
  return uses;
}

export function neighbors(nodes, start) {
  if (!nodes.has(start)) throw Error('Use --near with a visible, readable JS or TS file.');
  const adjacency = new Map([...nodes.keys()].map(file=>[file,[]]));
  for (const {file,imports,uses} of nodes.values()) {
    for (const dep of imports) {
      if (!nodes.has(dep)) continue;
      const use = uses.get(dep);
      const edge = {file,dep,first:use?.first,count:use?.count ?? 0};
      adjacency.get(file).push({...edge,other:dep});
      adjacency.get(dep).push({...edge,other:file});
    }
  }
  const distances = new Map([[start,0]]);
  let wave = [start];
  const lines = [];
  for (let distance = 1; distance <= 3 && wave.length; distance++) {
    const edges = wave.flatMap(file=>adjacency.get(file)).sort((a,b)=>
      b.count - a.count || a.other.localeCompare(b.other));
    wave = [];
    for (const edge of edges) {
      if (distances.has(edge.other)) continue;
      distances.set(edge.other,distance);
      wave.push(edge.other);
      const source = edge.file + (edge.first ? ':' + edge.first : '');
      lines.push(maskLine(distance + ' | ' + source + ' -> ' + edge.dep +
        (edge.count ? ' (' + edge.count + (edge.count === 1 ? ' reference)' : ' references)') : ' (import only)')));
    }
  }
  return {distances,lines,start:maskLine(start)};
}
