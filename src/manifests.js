import { parse } from 'smol-toml';

export const manifestNames = new Set(['package.json', 'Cargo.toml', 'pyproject.toml', 'requirements.txt']);

function keys(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
}

function pythonNames(entries) {
  const result = new Set();
  for (const item of Array.isArray(entries) ? entries : []) {
    if (typeof item !== 'string') continue;
    const match = item.trim().match(/^([a-z0-9][a-z0-9._-]*)(?=\s*(?:$|[;#@\[<>=!~(]))/i);
    if (match) result.add(match[1]);
  }
  return [...result];
}

// Keep only selected metadata. Never resolve dependencies or execute a project.
export function summarize(name, source) {
  if (!source) return null;
  try {
    if (name === 'requirements.txt') {
      return { language: 'Python', dependencies: pythonNames(source.split(/\r?\n/)) };
    }
    if (name === 'package.json') {
      const pkg = JSON.parse(source);
      return {
        language: 'Node.js', name: pkg.name, runtime: pkg.engines?.node,
        cli: typeof pkg.bin === 'string' ? [pkg.bin] : keys(pkg.bin),
        scripts: keys(pkg.scripts), dependencies: keys(pkg.dependencies),
        dev: keys(pkg.devDependencies)
      };
    }
    const data = parse(source);
    if (name === 'Cargo.toml') {
      return {
        language: 'Rust', name: data.package?.name, runtime: data.package?.['rust-version'],
        dependencies: keys(data.dependencies), dev: keys(data['dev-dependencies']),
        workspace: keys(data.workspace?.dependencies)
      };
    }
    const project = data.project;
    const poetry = data.tool?.poetry;
    return {
      language: 'Python', name: project?.name ?? poetry?.name,
      runtime: project?.['requires-python'] ?? poetry?.dependencies?.python,
      scripts: keys(project?.scripts ?? poetry?.scripts),
      dependencies: project?.dependencies
        ? pythonNames(project.dependencies)
        : keys(poetry?.dependencies).filter(key => key !== 'python')
    };
  } catch {
    return null;
  }
}
