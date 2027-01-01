import { maskLine } from './redact.js';

// Reconstruct a limited declaration from known syntax nodes. Printing the
// original declaration can include comments, initializer values and bodies.
export function signatures(ts, ast, file, query) {
  const rows = [];
  const identifier = node => node && ts.isIdentifier(node) ? node.text : '';
  const limited = (items, render) => items.slice(0,6).map(render).concat(items.length > 6 ? ['…'] : []);
  function type(node, depth = 0) {
    if (!node || depth >= 3) return '…';
    const inner = child => type(child,depth+1);
    if (ts.isTypeReferenceNode(node)) {
      const name = identifier(node.typeName);
      if (!name) return '…';
      return name + (node.typeArguments ? '<' + limited(node.typeArguments,inner).join(', ') + '>' : '');
    }
    if (ts.isArrayTypeNode(node)) return inner(node.elementType) + '[]';
    if (ts.isTupleTypeNode(node)) return '[' + limited(node.elements,inner).join(', ') + ']';
    if (ts.isUnionTypeNode(node)) return limited(node.types,inner).join(' | ');
    if (ts.isLiteralTypeNode(node) && node.literal.kind === ts.SyntaxKind.NullKeyword) return 'null';
    return ts.tokenToString(node.kind) ?? '…';
  }
  const annotation = node => node.type ? ': ' + type(node.type) : '';
  function callable(node) {
    const params = limited(node.parameters, p =>
      (p.dotDotDotToken ? '...' : '') + (identifier(p.name) || '…') +
      (p.questionToken || p.initializer ? '?' : '') + annotation(p));
    const generic = node.typeParameters ? '<' + limited(node.typeParameters,p=>identifier(p.name)).join(', ') + '>' : '';
    return generic + '(' + params.join(', ') + ')' + annotation(node);
  }
  function add(node, owner = '') {
    if (rows.length >= 20) return;
    const name = identifier(node.name);
    const qualified = owner ? owner + '.' + name : name;
    if (!name || (query && query !== name && query !== qualified)) return;
    if (node.modifiers?.some(m => [ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword].includes(m.kind))) return;
    let text;
    if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isMethodSignature(node)) {
      text = qualified + (node.questionToken ? '?' : '') + callable(node);
    } else if (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) {
      const fn = node.initializer;
      const isFunction = fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn));
      text = qualified + (node.questionToken ? '?' : '') + (isFunction ? callable(fn) : annotation(node));
    } else if (ts.isInterfaceDeclaration(node)) text = 'interface ' + name;
    else if (ts.isClassDeclaration(node)) text = 'class ' + name;
    else if (ts.isTypeAliasDeclaration(node)) text = 'type ' + name + ' = ' + type(node.type);
    else if (ts.isEnumDeclaration(node)) text = 'enum ' + name;
    if (!text) return;
    const line = ast.getLineAndCharacterOfPosition(node.name.getStart(ast)).line + 1;
    rows.push(maskLine(file + ':' + line + ' | ' + text));
  }
  for (const node of ast.statements) {
    if (rows.length >= 20) break;
    if (!node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) add(decl);
    } else {
      add(node);
      if ((ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) && identifier(node.name)) {
        for (const member of node.members) add(member,node.name.text);
      }
    }
  }
  return rows;
}
