#!/usr/bin/env node
// Zero-dependency bundler that packages theme-designer/cli.mjs and all local
// ESM modules (core/, lang/, extensions/theme/) into a single standalone file
// at theme-designer/themecad.mjs suitable for direct download from the website.

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DESIGNER = path.join(ROOT, 'theme-designer');
const ENTRY = path.join(DESIGNER, 'cli.mjs');
const OUTPUT = path.join(DESIGNER, 'themecad.mjs');

const visited = new Map(); // relId -> { absPath, code, deps }

function relId(absPath) {
    return path.relative(DESIGNER, absPath).replace(/\\/g, '/');
}

function parseNamedList(listStr) {
    return listStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((part) => {
            const m = /^(\S+)\s+as\s+(\S+)$/.exec(part);
            return m ? {imported: m[1], local: m[2]} : {imported: part, local: part};
        });
}

function transformModule(absPath) {
    const id = relId(absPath);
    if (visited.has(id)) return;
    visited.set(id, null); // placeholder for cycles

    let src = fs.readFileSync(absPath, 'utf8');
    // Strip shebang
    src = src.replace(/^#!.*\r?\n/, '');

    const dir = path.dirname(absPath);
    const exportFooter = [];

    const resolveDep = (spec) => {
        if (spec.startsWith('node:')) return null;
        const target = path.resolve(dir, spec);
        transformModule(target);
        return relId(target);
    };

    // 1. `import ... from '...'` and side-effect `import '...'`
    src = src.replace(
        /^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
        (full, clause, spec) => {
            if (spec.startsWith('node:')) {
                // Handled at bundle top level via __node Builtins
                const trimmed = clause.trim();
                if (trimmed.startsWith('{')) {
                    const pairs = parseNamedList(trimmed.slice(1, -1))
                        .map(({imported, local}) => (imported === local ? local : `${imported}: ${local}`))
                        .join(', ');
                    return `const {${pairs}} = __node(${JSON.stringify(spec)});`;
                }
                return `const ${trimmed} = __node(${JSON.stringify(spec)}).default;`;
            }
            const depId = resolveDep(spec);
            const trimmed = clause.trim();
            if (trimmed.startsWith('{')) {
                const pairs = parseNamedList(trimmed.slice(1, -1))
                    .map(({imported, local}) => (imported === local ? local : `${imported}: ${local}`))
                    .join(', ');
                return `const {${pairs}} = __req(${JSON.stringify(depId)});`;
            }
            if (trimmed.startsWith('* as ')) {
                const local = trimmed.slice(5).trim();
                return `const ${local} = __req(${JSON.stringify(depId)});`;
            }
            return `const ${trimmed} = __req(${JSON.stringify(depId)}).default;`;
        }
    );

    src = src.replace(/^\s*import\s+['"]([^'"]+)['"]\s*;?/gm, (full, spec) => {
        if (spec.startsWith('node:')) return '';
        const depId = resolveDep(spec);
        return `__req(${JSON.stringify(depId)});`;
    });

    // 2. `export * from '...'`
    src = src.replace(/^\s*export\s+\*\s+from\s+['"]([^'"]+)['"]\s*;?/gm, (full, spec) => {
        const depId = resolveDep(spec);
        return `Object.assign(__exp, __req(${JSON.stringify(depId)}));`;
    });

    // 3. `export { ... } from '...'`
    src = src.replace(
        /^\s*export\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
        (full, listStr, spec) => {
            const depId = resolveDep(spec);
            const items = parseNamedList(listStr);
            const tmp = `__re_${Math.random().toString(36).slice(2, 8)}`;
            const assigns = items
                .map(({imported, local}) => `__exp[${JSON.stringify(local)}] = ${tmp}[${JSON.stringify(imported)}];`)
                .join(' ');
            return `const ${tmp} = __req(${JSON.stringify(depId)}); ${assigns}`;
        }
    );

    // 4. `export default ...`
    src = src.replace(/^export\s+default\s+/gm, '__exp.default = ');

    // 5. `export { a, b as c };`
    src = src.replace(/^export\s+\{([\s\S]*?)\}\s*;?/gm, (full, listStr) => {
        const items = parseNamedList(listStr);
        for (const {imported, local} of items) {
            exportFooter.push(`__exp[${JSON.stringify(local)}] = ${imported};`);
        }
        return '';
    });

    // 6. `export [async] function NAME` / `export class NAME`
    src = src.replace(
        /^export\s+(async\s+)?(function|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
        (full, asyncKw, kw, name) => {
            exportFooter.push(`__exp[${JSON.stringify(name)}] = ${name};`);
            return `${asyncKw || ''}${kw} ${name}`;
        }
    );

    // 7. `export const|let|var NAME`
    src = src.replace(
        /^export\s+(const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
        (full, kw, name) => {
            exportFooter.push(`__exp[${JSON.stringify(name)}] = ${name};`);
            return `${kw} ${name}`;
        }
    );

    const body = exportFooter.length ? `${src}\n${exportFooter.join('\n')}\n` : `${src}\n`;
    visited.set(id, {id, body});
}

transformModule(ENTRY);

const moduleEntries = [];
for (const [id, mod] of visited.entries()) {
    moduleEntries.push(
        `  ${JSON.stringify(id)}: function(__req, __exp, __node) {\n${mod.body}\n  }`
    );
}

const bundle = `#!/usr/bin/env node
// ThemeCAD Standalone CLI — single-file zero-dependency bundle.
// Generated by scripts/build-cli.mjs from theme-designer/cli.mjs.
// Run with Node.js 18+:  node themecad.mjs solve <theme.themecad.js>

import * as __node_fs from 'node:fs';
import * as __node_path from 'node:path';
import * as __node_url from 'node:url';

const __NODE_BUILTINS = {
  'node:fs': __node_fs,
  'node:path': __node_path,
  'node:url': __node_url,
};

const __MODULES = {
${moduleEntries.join(',\n')}
};

const __CACHE = Object.create(null);

function __node(spec) {
  const mod = __NODE_BUILTINS[spec];
  if (!mod) throw new Error('Unsupported node builtin: ' + spec);
  return mod;
}

function __req(id) {
  if (__CACHE[id]) return __CACHE[id];
  const factory = __MODULES[id];
  if (!factory) throw new Error('Unknown bundled module: ' + id);
  const exp = {};
  __CACHE[id] = exp;
  factory(__req, exp, __node);
  return exp;
}

__req(${JSON.stringify(relId(ENTRY))});
`;

fs.writeFileSync(OUTPUT, bundle, 'utf8');
fs.chmodSync(OUTPUT, 0o755);
console.log(`Built ${path.relative(ROOT, OUTPUT)} (${visited.size} modules, ${(bundle.length / 1024).toFixed(1)} KB)`);
