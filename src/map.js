import path from 'node:path';
import { createRequire } from 'node:module';
import { signatures } from './signatures.js';
import { importUses, neighbors } from './neighbors.js';

const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];

function resolveVisible(file, specifier, visible) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return;
  const base = path.posix.join(path.posix.dirname(file), specifier);
  if (visible.has(base)) return base;
  const stem = base.replace(/\.[cm]?jsx?$/, '');
  for (const ext of extensions) {
    if (visible.has(stem + ext)) return stem + ext;
    if (visible.has(base + '/index' + ext)) return base + '/index' + ext;
  }
}

// Parse text supplied by the scanner. Never resolve imports through the OS,
// load a project's tsconfig, or execute modules in the project.
export function buildMap(selection, changes, read, options = {}) {
  let ts;
  try { ts = createRequire(import.meta.url)('typescript'); }
  catch { throw Error('Code maps and signatures require TypeScript. Install typescript@5.9 next to ContextPort.'); }
  const include = options.signatures || options.symbol !== undefined;
  if (options.symbol !== undefined && (typeof options.symbol !== 'string' ||
      !options.symbol.trim() || options.symbol.length > 200)) throw Error('Expected a symbol name up to 200 characters.');
  const files = selection.files.filter(f => extensions.includes(path.posix.extname(f)));
  const visible = new Set(files);
  const nearby = options.near !== undefined;
  if (nearby) {
    if (!visible.has(options.near)) throw Error('Use --near with a visible JS or TS file.');
    files.splice(files.indexOf(options.near),1);
    files.unshift(options.near);
  }
  const nodes = new Map();
  let remaining = 8 * 1024 * 1024;
  let omitted = 0;
  for (const file of files.slice(0,400)) {
    const text = read(file);
    if (!text || Buffer.byteLength(text) > remaining) { omitted++; continue; }
    remaining -= Buffer.byteLength(text);
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, nearby);
    const bindings = new Map();
    const symbols = [], imports = new Set();
    const add = name => {
      if (name && ts.isIdentifier(name) && symbols.length < 8) {
        symbols.push(name.text + ':' + (ast.getLineAndCharacterOfPosition(name.getStart(ast)).line + 1));
      }
    };
    for (const statement of ast.statements) {
      if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
        const spec = statement.moduleSpecifier;
        if (spec && ts.isStringLiteral(spec)) {
          const dep = resolveVisible(file, spec.text, visible);
          if (dep && dep !== file) {
            imports.add(dep);
            const clause = statement.importClause;
            if (nearby && clause) {
              if (clause.name) bindings.set(clause.name,dep);
              const names = clause.namedBindings;
              if (names && ts.isNamespaceImport(names)) bindings.set(names.name,dep);
              else if (names) for (const element of names.elements) bindings.set(element.name,dep);
            }
          }
        }
      }
      if (!statement.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (ts.isVariableStatement(statement)) {
        for (const decl of statement.declarationList.declarations) add(decl.name);
      } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) ||
          ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) ||
          ts.isEnumDeclaration(statement)) add(statement.name);
    }
    const declarations = include ? signatures(ts,ast,file,options.symbol) : [];
    const uses = nearby ? importUses(ts,ast,bindings) : undefined;
    nodes.set(file, { file, symbols, imports, declarations, uses, score: 0 });
  }
  const graph = nearby ? neighbors(nodes, options.near) : undefined;
  const focus = new Set(selection.focusFiles);
  const changed = new Set((changes ?? []).map(entry => entry.slice(3)));
  const related = new Set(selection.related);
  for (const node of nodes.values()) {
    const weight = focus.has(node.file) ? 100 : changed.has(node.file) ? 30 : related.has(node.file) ? 15 : 0;
    node.score += weight;
    for (const dep of node.imports) {
      const target = nodes.get(dep);
      if (target) target.score += 1 + weight / 2;
      if (focus.has(dep)) node.score += 10;
    }
  }
  const distance = file => graph?.distances.get(file) ?? 4;
  const ranked = [...nodes.values()].sort((a,b) =>
    distance(a.file)-distance(b.file) || Number(focus.has(b.file)) - Number(focus.has(a.file)) || b.score - a.score);
  const lines = ranked.filter(n => n.symbols.length || n.imports.size).map(n => {
    const deps = [...n.imports].slice(0,4);
    return n.file + (n.symbols.length ? ' | ' + n.symbols.join(', ') : '') +
      (deps.length ? ' -> ' + deps.join(', ') : '');
  });
  return { lines, graph, signatures:include ? ranked.flatMap(n=>n.declarations) : undefined,
    skipped: omitted + Math.max(0, files.length - 400) };
}
