#!/usr/bin/env node
// ThemeCAD Node.js CLI — parse, solve, inspect, and emit CSS / tokens / guide
// from .themecad.js, .mjs, .pcad, .tcad, .json, or legacy .html harness files.
//
// Zero external dependencies; runs on Node.js 18+.

import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

import {registry, fromJSON, findPath, refinePath, refineScenarioGraph} from './core/index.js';
import {parse, emit as emitPcad} from './lang/index.js';
import {
    solveThemes,
    emitCSS,
    emitPathKeyframesCSS,
    emitManifestJS,
    emitTokensString,
    emitGuide,
    resolveCssOptions,
    exportedPoints,
    kebab,
    themeList,
    themeMetadata,
    isThemeModuleSource,
    normalizeThemeModule,
    formatThemeModule,
} from './extensions/theme/index.js';

const DOC_BLOCK_RE = /<script[^>]*\bid=["']theme-doc["'][^>]*>([\s\S]*?)<\/script>/i;

const HELP = `ThemeCAD CLI — constraint-solved colour themes from JavaScript modules or PCS sketches

Usage:
  themecad solve <input> [options]        Solve themes and write CSS + JS manifest (default command)
  themecad interpolate <input> [options]  Adaptively interpolate between themes and emit CSS @keyframes
  themecad inspect <input> [options]      Solve and inspect tokens/constraints without writing files
  themecad init [file.themecad.js]     Scaffold a starter .themecad.js theme module
  themecad convert <input> [out.js]    Convert .pcad, .tcad, or legacy .html harness to .themecad.js

Options:
  -o, --out <path>          Write CSS to <path> (default: module's output.css or <stem>-tokens.css)
  --manifest [path]         Write JS theme manifest to <path> (default: output.manifest or <stem>-themes.js)
  --no-manifest             Skip writing the JS theme manifest
  --stdout                  Print generated CSS to stdout (do not write CSS or manifest files)
  --tokens [path]           Also write W3C Design Tokens JSON
  --guide [path]            Also write markdown integration guide
  --all                     Write CSS, JS manifest, tokens JSON, and markdown guide
  --prefix <str>            Override CSS custom property prefix (default: color-)
  --format <fmt>            Override colour format: oklch | oklab | rgb | hex
  --scope <selector>        Override base CSS selector (default: :root)
  --switch-mode <modes>     Comma-separated switching modes: media,attribute,class
  --default-theme <id>      Override default theme for base scope
  --fallback                Prepend rgb() fallback before oklch()/oklab()
  --max-iterations <n>      Override solver iteration limit
  --tolerance <n>           Override solver convergence tolerance
  --json                    Print structured JSON report to stdout (agent-friendly)
  --check, --dry-run        Solve and report without writing any files
  --strict                  Exit with code 1 if any constraint is unmet
  -h, --help                Show this help
`;

function parseArgs(argv) {
    const args = [];
    const flags = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '-h' || a === '--help') {
            flags.help = true;
        } else if (a === '--stdout') {
            flags.stdout = true;
        } else if (a === '--json') {
            flags.json = true;
        } else if (a === '--check' || a === '--dry-run') {
            flags.check = true;
        } else if (a === '--strict') {
            flags.strict = true;
        } else if (a === '--all') {
            flags.all = true;
        } else if (a === '--fallback') {
            flags.fallback = true;
        } else if (a === '--no-fallback') {
            flags.fallback = false;
        } else if (a === '-o' || a === '--out') {
            flags.out = argv[++i];
        } else if (a === '--manifest') {
            if (argv[i + 1] && !argv[i + 1].startsWith('-')) flags.manifest = argv[++i];
            else flags.manifest = true;
        } else if (a === '--no-manifest') {
            flags.manifest = false;
        } else if (a === '--tokens') {
            if (argv[i + 1] && !argv[i + 1].startsWith('-')) flags.tokens = argv[++i];
            else flags.tokens = true;
        } else if (a === '--guide') {
            if (argv[i + 1] && !argv[i + 1].startsWith('-')) flags.guide = argv[++i];
            else flags.guide = true;
        } else if (a === '--prefix') {
            flags.prefix = argv[++i];
        } else if (a === '--format') {
            flags.format = argv[++i];
        } else if (a === '--scope') {
            flags.scope = argv[++i];
        } else if (a === '--switch-mode' || a === '--switching') {
            flags.switchMode = argv[++i];
        } else if (a === '--default-theme' || a === '--default') {
            flags.defaultTheme = argv[++i];
        } else if (a === '--max-iterations') {
            flags.maxIterations = Number(argv[++i]);
        } else if (a === '--tolerance') {
            flags.tolerance = Number(argv[++i]);
        } else if (a === '--path') {
            flags.path = argv[++i];
        } else if (a === '--themes' || a === '--scenarios') {
            flags.scenarios = argv[++i];
        } else if (a === '--closed') {
            flags.closed = true;
        } else if (a === '--all-pairs') {
            flags.allPairs = true;
        } else if (a === '--residual-tolerance') {
            flags.residualTolerance = Number(argv[++i]);
        } else if (a === '--max-depth') {
            flags.maxDepth = Number(argv[++i]);
        } else if (a === '--max-keyframes') {
            flags.maxKeyframes = Number(argv[++i]);
        } else if (a === '--keyframe-name') {
            flags.keyframeName = argv[++i];
        } else if (a.startsWith('--')) {
            const eq = a.indexOf('=');
            if (eq !== -1) {
                flags[a.slice(2, eq)] = a.slice(eq + 1);
            } else {
                throw new Error(`Unknown option: ${a}`);
            }
        } else {
            args.push(a);
        }
    }
    return {args, flags};
}

function isUrl(s) {
    return /^https?:\/\//i.test(String(s || ''));
}

async function importJsSource(text) {
    const encoded = Buffer.from(text, 'utf8').toString('base64');
    return await import(`data:text/javascript;base64,${encoded}`);
}

async function importJsFile(absPath) {
    const url = pathToFileURL(absPath).href;
    try {
        return await import(url);
    } catch (err) {
        // Common case: .js file with `export default` in a directory whose package.json
        // does not declare `"type": "module"`. Fall back to an ESM data URL.
        const text = fs.readFileSync(absPath, 'utf8');
        if (isThemeModuleSource(text, absPath)) {
            return await importJsSource(text);
        }
        throw err;
    }
}

async function loadInput(inputSpec) {
    let text = null;
    let absPath = null;
    let baseDir = process.cwd();
    let contentType = '';

    if (isUrl(inputSpec)) {
        const resp = await fetch(inputSpec);
        if (!resp.ok) throw new Error(`Failed to fetch ${inputSpec}: ${resp.status} ${resp.statusText}`);
        contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        text = await resp.text();
    } else {
        absPath = path.resolve(process.cwd(), inputSpec);
        if (!fs.existsSync(absPath)) {
            throw new Error(`Input file not found: ${absPath}`);
        }
        baseDir = path.dirname(absPath);
        text = fs.readFileSync(absPath, 'utf8');
    }

    // 1. JavaScript theme module (.themecad.js / .mjs / .js)
    if (isThemeModuleSource(text, inputSpec, contentType)) {
        const mod = absPath ? await importJsFile(absPath) : await importJsSource(text);
        const normalized = await normalizeThemeModule(mod, inputSpec);
        return {
            kind: 'js',
            inputSpec,
            absPath,
            baseDir,
            pcad: normalized.pcad,
            doc: normalized.doc,
            output: normalized.output,
            preview: normalized.preview,
            sketch: null,
        };
    }

    // 2. Legacy HTML harness (<script type="application/json" id="theme-doc">)
    const m = DOC_BLOCK_RE.exec(text);
    if (m) {
        const payload = JSON.parse(m[1]);
        return {
            kind: 'html',
            inputSpec,
            absPath,
            baseDir,
            pcad: payload.pcad ?? null,
            doc: payload.doc ?? {},
            output: {},
            preview: payload.doc?.preview ?? {},
            sketch: null,
        };
    }

    // 3. JSON (either { pcad, doc } theme-doc or serialized sketch JSON)
    if (text.trimStart().startsWith('{') || /\.json$/i.test(inputSpec)) {
        const obj = JSON.parse(text);
        if ('pcad' in obj || 'doc' in obj) {
            return {
                kind: 'json-doc',
                inputSpec,
                absPath,
                baseDir,
                pcad: obj.pcad ?? null,
                doc: obj.doc ?? {},
                output: {},
                preview: obj.doc?.preview ?? {},
                sketch: null,
            };
        }
        return {
            kind: 'json-sketch',
            inputSpec,
            absPath,
            baseDir,
            pcad: null,
            doc: {},
            output: {},
            preview: {},
            sketch: fromJSON(obj, registry),
        };
    }

    // 4. Raw PCS (.pcad / .tcad)
    return {
        kind: 'pcad',
        inputSpec,
        absPath,
        baseDir,
        pcad: text,
        doc: {},
        output: {},
        preview: {},
        sketch: null,
    };
}

function stemOf(inputSpec) {
    const clean = String(inputSpec).split('?')[0].split('#')[0];
    const base = path.basename(clean);
    return base
        .replace(/\.themecad\.m?js$/i, '')
        .replace(/\.theme\.m?js$/i, '')
        .replace(/\.(m?js|pcad|tcad|pointcad|themecad|json|html)$/i, '') || 'theme';
}

function resolveOutPath(baseDir, rawPath) {
    if (!rawPath) return null;
    return path.isAbsolute(rawPath) ? rawPath : path.resolve(baseDir, rawPath);
}

function writeFileEnsuringDir(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), {recursive: true});
    fs.writeFileSync(filePath, content, 'utf8');
}

function buildReport(loaded, sketch, result, cssOpts, filesWritten) {
    const space = registry.getSpace(sketch.space);
    const themes = themeList(sketch, result);
    const points = exportedPoints(sketch);
    const labelById = new Map((sketch.points ?? []).map((p) => [p.id, p.label || p.id]));
    const themeReport = {};
    let totalUnmet = 0;

    for (const t of themes) {
        const key = t.id ?? 'default';
        const rows =
            t.id != null && result.perScenario
                ? (result.perScenario[t.id]?.residuals ?? [])
                : (result.perConstraint ?? []);
        const unmet = rows
            .filter((x) => x.status === 'bad')
            .map((x) => ({
                id: x.id,
                type: x.type,
                points: (x.points ?? []).map((pid) => labelById.get(pid) ?? pid),
                measure: x.measure,
                target: x.target,
                residual: x.residual,
                note: x.note || undefined,
            }));
        totalUnmet += unmet.length;

        const tokens = {};
        for (const p of points) {
            const c = t.colors.get(p.id);
            tokens[p.label] = {
                property: `--${cssOpts.prefix}${kebab(p.label)}`,
                role: p.role ?? 'derived',
                value: c ? space.formatLiteral(c, cssOpts.format) : null,
                hex: c ? space.formatLiteral(c, 'hex') : null,
            };
        }

        themeReport[key] = {
            unmetCount: unmet.length,
            unmet,
            tokens,
        };
    }

    return {
        ok: true,
        input: loaded.absPath || loaded.inputSpec,
        kind: loaded.kind,
        project: loaded.doc.project || themeMetadata(sketch).project || stemOf(loaded.inputSpec),
        converged: Boolean(result.converged),
        iterations: result.iterations,
        residualNorm: result.residualNorm,
        unknowns: result.unknowns,
        rank: result.rank,
        unmetCount: totalUnmet,
        themes: themeReport,
        filesWritten,
    };
}

async function runSolve(inputSpec, flags, {inspectOnly = false} = {}) {
    const loaded = await loadInput(inputSpec);
    let sketch = loaded.sketch;
    if (!sketch) {
        if (loaded.pcad == null) {
            throw new Error(`No "pcad" sketch found in ${inputSpec}`);
        }
        const parsed = parse(loaded.pcad, {registry});
        if (!parsed.ok) {
            if (flags.json) {
                console.log(JSON.stringify({ok: false, input: inputSpec, errors: parsed.errors}, null, 2));
            } else {
                console.error(`Parse failed for ${inputSpec} (${parsed.errors.length} error(s)):`);
                for (const e of parsed.errors) {
                    console.error(`  line ${e.line ?? '?'}:${e.col ?? '?'} — ${e.message}`);
                }
            }
            process.exitCode = 1;
            return;
        }
        sketch = parsed.sketch;
    }

    const solverOpts = {};
    if (Number.isFinite(flags.maxIterations)) solverOpts.maxIterations = flags.maxIterations;
    if (Number.isFinite(flags.tolerance)) solverOpts.tolerance = flags.tolerance;

    const result = solveThemes(sketch, {registry, ...solverOpts});

    // Merge emitter options: CLI flags > JS module > sketch `output` statement > defaults
    const mergedDoc = {...loaded.doc};
    if (flags.prefix !== undefined) mergedDoc.prefix = flags.prefix;
    if (flags.format !== undefined) mergedDoc.format = flags.format;
    if (flags.scope !== undefined) mergedDoc.scope = flags.scope;
    if (flags.switchMode !== undefined) mergedDoc.switchMode = flags.switchMode;
    if (flags.defaultTheme !== undefined) mergedDoc.defaultTheme = flags.defaultTheme;
    if (flags.fallback !== undefined) mergedDoc.fallback = flags.fallback;

    const cssOpts = resolveCssOptions(mergedDoc, sketch);
    const css = emitCSS(sketch, result, {...cssOpts, registry});
    const meta = themeMetadata(sketch);
    const stem = stemOf(loaded.inputSpec);

    const dryRun = inspectOnly || Boolean(flags.check);
    const filesWritten = [];

    if (!dryRun) {
        const cssRel = flags.out || loaded.output.css || loaded.doc.outputCssPath || meta.output.css || `${stem}-tokens.css`;
        if (flags.stdout && !flags.json) {
            process.stdout.write(css);
        } else if (!flags.stdout) {
            const cssPath = resolveOutPath(loaded.baseDir, cssRel);
            writeFileEnsuringDir(cssPath, css);
            filesWritten.push(cssPath);
        }

        const wantManifest = flags.manifest !== false && (!flags.stdout || Boolean(flags.manifest));
        if (wantManifest) {
            const manifestRel =
                typeof flags.manifest === 'string'
                    ? flags.manifest
                    : loaded.output.manifest || loaded.doc.outputManifestPath || meta.output.manifest || `${stem}-themes.js`;
            const manifestPath = resolveOutPath(loaded.baseDir, manifestRel);
            const manifestJs = emitManifestJS(sketch, result, {
                ...cssOpts,
                project: mergedDoc.project || meta.project || stem,
                cssFile: path.basename(cssRel),
                registry,
            });
            writeFileEnsuringDir(manifestPath, manifestJs);
            filesWritten.push(manifestPath);
        }

        const wantTokens = Boolean(flags.tokens) || Boolean(flags.all) || Boolean(loaded.output.tokens);
        if (wantTokens) {
            const tokRel =
                typeof flags.tokens === 'string'
                    ? flags.tokens
                    : loaded.output.tokens || loaded.doc.outputTokensPath || meta.output.tokens || `${stem}-tokens.json`;
            const tokPath = resolveOutPath(loaded.baseDir, tokRel);
            const tokJson = emitTokensString(sketch, result, {format: cssOpts.format, registry});
            writeFileEnsuringDir(tokPath, tokJson);
            filesWritten.push(tokPath);
        }

        const wantGuide = Boolean(flags.guide) || Boolean(flags.all) || Boolean(loaded.output.guide);
        if (wantGuide) {
            const guideRel =
                typeof flags.guide === 'string'
                    ? flags.guide
                    : loaded.output.guide || loaded.doc.outputGuidePath || meta.output.guide || `${stem}-integration.md`;
            const guidePath = resolveOutPath(loaded.baseDir, guideRel);
            const guideMd = emitGuide(sketch, result, mergedDoc, {
                script: loaded.pcad ?? emitPcad(sketch, {registry}),
                registry,
            });
            writeFileEnsuringDir(guidePath, guideMd);
            filesWritten.push(guidePath);
        }
    }

    const report = buildReport(loaded, sketch, result, cssOpts, filesWritten);

    if (flags.json) {
        console.log(JSON.stringify(report, null, 2));
    } else if (!flags.stdout) {
        const summary = [
            `ThemeCAD: ${report.project}`,
            `  solve: converged=${report.converged} iterations=${report.iterations} residual=${report.residualNorm.toExponential(3)} unmet=${report.unmetCount}`,
        ];
        for (const [themeName, info] of Object.entries(report.themes)) {
            summary.push(`  theme "${themeName}": ${Object.keys(info.tokens).length} tokens, ${info.unmetCount} unmet`);
            for (const u of info.unmet) {
                summary.push(`    ! ${u.type} ${u.points.join(' ')} (measure=${u.measure}, target=${u.target}, Δ=${u.residual})`);
            }
            if (inspectOnly) {
                for (const [tok, v] of Object.entries(info.tokens)) {
                    summary.push(`    ${v.property.padEnd(26)} ${String(v.value).padEnd(32)} ${v.hex}  (${v.role})`);
                }
            }
        }
        if (filesWritten.length) {
            summary.push('  wrote:');
            for (const f of filesWritten) summary.push(`    ${f}`);
        }
        console.log(summary.join('\n'));
    }

    if (flags.strict && report.unmetCount > 0) {
        process.exitCode = 1;
    }
}

const STARTER_PCAD = `space oklab
units none deg
gamut srgb

var stepL   = -0.04
var mutedC  = 4.5   locked
var accentC = 0.12  shared

# ---- inputs -------------------------------------------------------------
point canvas      at oklch(98% 0.005 90)   anchor
point brand       at #3b5bdb               anchor
point warmth      at oklch(70% 0.06 70)    orientation
point readingGray at oklch(50% 0.01 260)   orientation

# ---- outputs ------------------------------------------------------------
point surface1  at oklch(94% 0.006 88)  derived
point surface2  at oklch(90% 0.007 86)  derived
point text      at oklch(25% 0.01 260)  derived
point textMuted at oklch(45% 0.01 260)  derived
point border    at oklch(70% 0.01 260)  derived
point accent    at oklch(60% 0.12 80)   derived
point link      at oklch(45% 0.15 262)  derived

# surfaces
dL canvas surface1 = stepL
dL surface1 surface2 = stepL
lock H warmth surface1 surface2 weight 0.3
lock C surface1 surface2
dC canvas surface2 = 0.008

# reading family
lock H readingGray text textMuted border
lock C readingGray text textMuted border
contrast text canvas      >= 7
contrast textMuted canvas >= mutedC
contrast border canvas    >= 3
distance canvas text      -> min weight 0.05
distance canvas textMuted -> min weight 0.05
distance canvas border    -> min weight 0.05

# accents & links
dH brand accent = 180
lock L brand accent
C accent = accentC
contrast accent canvas >= 3
lock H brand link
contrast link canvas >= 4.5
distance link brand -> min

# ---- themes -------------------------------------------------------------
theme light {
  canvas at oklch(98% 0.005 90)
  brand  at #3b5bdb
}
theme dark {
  canvas      at oklch(16% 0.01 260)
  brand       at oklch(72% 0.14 262)
  warmth      at oklch(40% 0.03 260)
  readingGray at oklch(85% 0.01 260)
  var stepL = 0.035
  text      at oklch(92% 0.01 260)
  textMuted at oklch(75% 0.01 260)
  border    at oklch(42% 0.01 260)
  link      at oklch(80% 0.12 262)
}

solver gauss-newton iterations 200 tolerance 1e-6`;

function runInit(outArg, flags) {
    const outPath = path.resolve(process.cwd(), outArg || 'theme.themecad.js');
    const content = formatThemeModule(STARTER_PCAD, {
        project: 'My Site',
        outputCssPath: 'tokens.css',
        outputManifestPath: 'themes.js',
        prefix: 'color-',
        format: 'oklch',
        scope: ':root',
        switchMode: 'media,attribute',
        defaultTheme: 'light',
        preview: {
            html: `<h2>My Site</h2>\n<p>Body text on <code>canvas</code>. <span class="muted">Muted text.</span> <a href="#">Link</a>.</p>\n<div class="card"><b>surface1</b><div class="card"><b>surface2</b></div></div>\n<p><span class="btn">Accent</span></p>`,
            css: `body { margin: 0; padding: 20px; font: 14px/1.5 system-ui, sans-serif; background: var(--color-canvas); color: var(--color-text); }\n.muted { color: var(--color-text-muted); }\na { color: var(--color-link); }\n.card { background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: 8px; padding: 12px; margin: 12px 0; }\n.card .card { background: var(--color-surface-2); }\n.btn { display: inline-block; background: var(--color-accent); color: var(--color-canvas); border-radius: 6px; padding: 6px 12px; font-weight: 600; }`,
        },
    });
    writeFileEnsuringDir(outPath, content);
    if (flags.json) {
        console.log(JSON.stringify({ok: true, filesWritten: [outPath]}, null, 2));
    } else {
        console.log(`Created ${outPath}`);
    }
}

async function runConvert(inputSpec, outArg, flags) {
    const loaded = await loadInput(inputSpec);
    let pcad = loaded.pcad;
    let doc = {...loaded.doc};
    if (!pcad && loaded.sketch) {
        pcad = emitPcad(loaded.sketch, {registry});
    }
    if (pcad) {
        const parsed = parse(pcad, {registry});
        if (parsed.ok) {
            const meta = themeMetadata(parsed.sketch);
            if (!doc.project && meta.project) doc.project = meta.project;
            if (!doc.outputCssPath && meta.output.css) doc.outputCssPath = meta.output.css;
            if (!doc.outputManifestPath && meta.output.manifest) doc.outputManifestPath = meta.output.manifest;
            if (!doc.outputTokensPath && meta.output.tokens) doc.outputTokensPath = meta.output.tokens;
            if (!doc.outputGuidePath && meta.output.guide) doc.outputGuidePath = meta.output.guide;
            if (!doc.prefix && meta.output.prefix) doc.prefix = meta.output.prefix;
            if (!doc.format && meta.output.format) doc.format = meta.output.format;
            if (!doc.scope && meta.output.scope) doc.scope = meta.output.scope;
            if (!doc.switchMode && meta.output.switchMode) doc.switchMode = meta.output.switchMode;
            if (!doc.defaultTheme && meta.output.defaultTheme) doc.defaultTheme = meta.output.defaultTheme;
            if (doc.fallback === undefined && meta.output.fallback !== undefined) doc.fallback = meta.output.fallback;
            // Inline referenced template html/css if present next to the source file
            if (loaded.baseDir && !doc.preview?.html && meta.template.html) {
                const p = resolveOutPath(loaded.baseDir, meta.template.html);
                if (p && fs.existsSync(p)) doc.preview = {...(doc.preview ?? {}), html: fs.readFileSync(p, 'utf8')};
            }
            if (loaded.baseDir && !doc.preview?.css && meta.template.css) {
                const p = resolveOutPath(loaded.baseDir, meta.template.css);
                if (p && fs.existsSync(p)) doc.preview = {...(doc.preview ?? {}), css: fs.readFileSync(p, 'utf8')};
            }
        }
    }
    const outPath = path.resolve(
        process.cwd(),
        outArg || path.join(loaded.baseDir, `${stemOf(inputSpec)}.themecad.js`)
    );
    const content = formatThemeModule(pcad || '', doc);
    writeFileEnsuringDir(outPath, content);
    if (flags.json) {
        console.log(JSON.stringify({ok: true, input: inputSpec, filesWritten: [outPath]}, null, 2));
    } else {
        console.log(`Converted ${inputSpec} -> ${outPath}`);
    }
}

async function runInterpolate(inputSpec, flags) {
    const loaded = await loadInput(inputSpec);
    let sketch = loaded.sketch;
    if (!sketch) {
        const parsed = parse(loaded.pcad || '', {registry});
        if (!parsed.ok) {
            throw new Error(`Parse failed: ${parsed.errors.map((e) => e.message).join('; ')}`);
        }
        sketch = parsed.sketch;
    }

    let pathSpec;
    if (flags.path) {
        const declared = findPath(sketch, flags.path);
        if (!declared) throw new Error(`Unknown path '${flags.path}'`);
        pathSpec = {...declared};
        if (flags.closed) pathSpec.closed = true;
    } else if (flags.scenarios && flags.scenarios !== 'all') {
        pathSpec = {
            scenarios: String(flags.scenarios).split(',').map((s) => s.trim()).filter(Boolean),
            closed: Boolean(flags.closed),
        };
    } else if (sketch.paths?.length === 1) {
        pathSpec = {...sketch.paths[0]};
        if (flags.closed) pathSpec.closed = true;
    } else {
        const ids = (sketch.scenarios ?? []).map((s) => s.id);
        if (ids.length < 2) throw new Error('interpolate requires at least 2 themes/scenarios');
        pathSpec = {scenarios: ids, closed: Boolean(flags.closed)};
    }

    const opts = {};
    if (Number.isFinite(flags.tolerance)) opts.tolerance = flags.tolerance;
    if (Number.isFinite(flags.residualTolerance)) opts.residualTolerance = flags.residualTolerance;
    if (Number.isFinite(flags.maxDepth)) opts.maxDepth = flags.maxDepth;
    if (Number.isFinite(flags.maxKeyframes)) opts.maxKeyframes = flags.maxKeyframes;

    if (flags.allPairs) {
        const scenarioIds =
            flags.scenarios && flags.scenarios !== 'all'
                ? String(flags.scenarios).split(',').map((s) => s.trim()).filter(Boolean)
                : null;
        const graph = refineScenarioGraph(sketch, scenarioIds, registry, opts);
        const serialized = JSON.stringify(graph, null, 2) + '\n';
        const filesWritten = [];
        if (flags.out && !flags.check) {
            const outPath = path.isAbsolute(flags.out) ? flags.out : path.resolve(process.cwd(), flags.out);
            writeFileEnsuringDir(outPath, serialized);
            filesWritten.push(outPath);
        }
        if (flags.stdout) process.stdout.write(serialized);
        else if (flags.json) console.log(JSON.stringify({ok: graph.stats.allWithinTolerance, filesWritten, ...graph}, null, 2));
        else {
            const st = graph.stats;
            console.log(
                `Interpolated all-pairs theme grid (${graph.scenarios.join(', ')}): ${st.edgeCount} pairs (${st.validEdgeCount} valid), ${st.totalKeyframes} keyframes, max ΔE=${st.maxPointError.toExponential(3)}`
            );
        }
        if (flags.strict && !graph.stats.allWithinTolerance) process.exitCode = 1;
        return;
    }

    const pathResult = refinePath(sketch, pathSpec, registry, opts);
    const cssOpts = resolveCssOptions(sketch, loaded.doc ?? {}, flags);
    const css = emitPathKeyframesCSS(sketch, pathResult, {
        name: flags.keyframeName || (pathResult.id ? `theme-${kebab(pathResult.id)}` : 'theme-transition'),
        prefix: cssOpts.prefix,
        format: cssOpts.format,
        registry,
    });

    const filesWritten = [];
    if (flags.out && !flags.check) {
        const outPath = path.isAbsolute(flags.out) ? flags.out : path.resolve(process.cwd(), flags.out);
        const content = path.extname(outPath).toLowerCase() === '.json'
            ? JSON.stringify(pathResult, null, 2) + '\n'
            : css;
        writeFileEnsuringDir(outPath, content);
        filesWritten.push(outPath);
    }

    if (flags.stdout) {
        process.stdout.write(css);
    } else if (flags.json) {
        console.log(JSON.stringify({ok: pathResult.stats.allWithinTolerance, filesWritten, ...pathResult}, null, 2));
    } else {
        const st = pathResult.stats;
        console.log(
            `Interpolated theme path (${pathResult.scenarios.join(' -> ')}): ${st.keyframeCount} keyframes, ${st.solveCount} solves, max ΔE=${st.maxPointError.toExponential(3)}`
        );
        if (filesWritten.length) console.log(`  Wrote: ${filesWritten.join(', ')}`);
        else console.log('\n' + css);
    }
    if (flags.strict && !pathResult.stats.allWithinTolerance) {
        process.exitCode = 1;
    }
}

async function main() {
    const {args, flags} = parseArgs(process.argv.slice(2));
    if (flags.help || args.length === 0) {
        console.log(HELP);
        return;
    }

    const cmd = args[0];
    if (cmd === 'solve') {
        if (!args[1]) throw new Error('Usage: themecad solve <input> [options]');
        await runSolve(args[1], flags);
    } else if (cmd === 'interpolate' || cmd === 'path') {
        if (!args[1]) throw new Error('Usage: themecad interpolate <input> [options]');
        await runInterpolate(args[1], flags);
    } else if (cmd === 'inspect') {
        if (!args[1]) throw new Error('Usage: themecad inspect <input> [options]');
        await runSolve(args[1], flags, {inspectOnly: true});
    } else if (cmd === 'init') {
        runInit(args[1], flags);
    } else if (cmd === 'convert') {
        if (!args[1]) throw new Error('Usage: themecad convert <input> [output.themecad.js]');
        await runConvert(args[1], args[2], flags);
    } else {
        // Shorthand: `themecad theme.themecad.js [options]` -> `solve`
        await runSolve(cmd, flags);
    }
}

main().catch((err) => {
    console.error(`ThemeCAD CLI error: ${err?.message ?? err}`);
    process.exitCode = 1;
});
