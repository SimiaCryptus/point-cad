#!/usr/bin/env node
// Point-CAD Node.js CLI — parse, validate, solve, inspect, and convert
// general Point-CAD sketches (.pcad, .pointcad, .tcad, .json) in Euclidean 3D
// or any registered space.
//
// Zero external dependencies; runs on Node.js 18+.

import fs from 'node:fs';
import path from 'node:path';

import {
    registry,
    buildProblem,
    evaluateConstraints,
    fromJSON,
    toJSONString,
    sniffFormat,
    adoptSolution,
    setVariable,
    movePoint,
    findPoint,
    findVariable,
    findPath,
    pointPosition,
    refinePath,
    refineScenarioGraph,
} from './core/index.js';
import {parse, emit as emitPcad} from './lang/index.js';
// Also register the OKLab / theme extension so `space oklab` sketches work seamlessly.
import './extensions/theme/index.js';

const HELP = `Point-CAD CLI — parametric constraint solver for 3D geometry & general point spaces

Usage:
  pointcad solve <input> [options]        Parse, solve, and report or emit solved sketch (default)
  pointcad interpolate <input> [options]  Adaptively interpolate a path between scenarios
  pointcad inspect <input> [options]      Show detailed points, variables, and constraint residuals
  pointcad validate <input> [options]  Parse and validate syntax/references without solving
  pointcad convert <input> [output]    Convert between .pcad (PCS), .json, and .csv
  pointcad init [file.pcad]            Scaffold a starter 3D Euclidean .pcad sketch

Input:
  <input> may be a local file (.pcad, .pointcad, .tcad, .json), an http(s):// URL,
  or "-" to read from stdin.

Options:
  -o, --out <path>          Write solved/converted output to <path>
  --format <fmt>            Output format for -o / --stdout: pcad | json | csv
  --stdout                  Print emitted pcad/json/csv to stdout (suppresses summary)
  --set <name=val>          Override a variable value before solving (repeatable)
  --move <pt=x,y,z>         Override a point's seed coordinates before solving (repeatable)
  --scenario <id|all>       Solve a specific scenario id or "all" (default: all if defined)
  --scenarios <s0,s1,...>   (interpolate) Ordered comma-separated scenario ids or "all"
  --path <id>               (interpolate) Declared path id from the sketch
  --closed                  (interpolate) Close the path from last scenario back to first
  --all-pairs               (interpolate) Refine all pairwise transitions between scenarios (state grid)
  --var-tolerance <n>       (interpolate) Max free-variable linear interpolation error
  --residual-tolerance <n>  (interpolate) Max constraint residual at interpolated probes
  --max-depth <n>           (interpolate) Max bisection depth per leg (default: 10)
  --max-keyframes <n>       (interpolate) Max total keyframes (default: 256)
  --shared <policy>         (interpolate) Shared variable policy: lock | interpolate | free
  --primary <id>            Scenario applied to top-level output when solving multiple scenarios
  --no-adopt                Keep original seeds when emitting solved .pcad / .json
  --frame <auto|none>       Override rigid-body gauge-fix alignment (default: sketch setting)
  --max-iterations <n>      Override solver iteration limit
  --tolerance <n>           Override solver convergence tolerance
  --objective-scale <n>     Override solver objective weight scale
  --no-solve                (inspect) Evaluate constraints at current seeds without solving
  --json                    Print structured JSON report to stdout (agent-friendly)
  --check, --dry-run        Solve and report without writing any files
  --strict                  Exit with code 1 if any constraint is unmet (status === "bad")
  -h, --help                Show this help
`;

function parseArgs(argv) {
    const args = [];
    const flags = {
        sets: [],
        moves: [],
    };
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
        } else if (a === '--adopt') {
            flags.adopt = true;
        } else if (a === '--no-adopt') {
            flags.adopt = false;
        } else if (a === '--no-solve') {
            flags.noSolve = true;
        } else if (a === '--closed') {
            flags.closed = true;
        } else if (a === '--all-pairs') {
            flags.allPairs = true;
        } else if (a === '--path') {
            flags.path = argv[++i];
        } else if (a === '--scenarios') {
            flags.scenarios = argv[++i];
        } else if (a === '--var-tolerance') {
            flags.varTolerance = Number(argv[++i]);
        } else if (a === '--residual-tolerance') {
            flags.residualTolerance = Number(argv[++i]);
        } else if (a === '--max-depth') {
            flags.maxDepth = Number(argv[++i]);
        } else if (a === '--max-keyframes') {
            flags.maxKeyframes = Number(argv[++i]);
        } else if (a === '--shared') {
            flags.sharedPolicy = argv[++i];
        } else if (a === '-o' || a === '--out') {
            flags.out = argv[++i];
        } else if (a === '--format') {
            flags.format = argv[++i];
        } else if (a === '--set') {
            flags.sets.push(argv[++i]);
        } else if (a === '--move') {
            flags.moves.push(argv[++i]);
        } else if (a === '--scenario') {
            flags.scenario = argv[++i];
        } else if (a === '--primary') {
            flags.primary = argv[++i];
        } else if (a === '--frame') {
            flags.frame = argv[++i];
        } else if (a === '--max-iterations') {
            flags.maxIterations = Number(argv[++i]);
        } else if (a === '--tolerance') {
            flags.tolerance = Number(argv[++i]);
        } else if (a === '--objective-scale') {
            flags.objectiveScale = Number(argv[++i]);
        } else if (a.startsWith('--')) {
            const eq = a.indexOf('=');
            if (eq !== -1) {
                const key = a.slice(2, eq);
                const val = a.slice(eq + 1);
                if (key === 'set') flags.sets.push(val);
                else if (key === 'move') flags.moves.push(val);
                else if (key === 'max-iterations') flags.maxIterations = Number(val);
                else if (key === 'tolerance') flags.tolerance = Number(val);
                else if (key === 'objective-scale') flags.objectiveScale = Number(val);
                else if (key === 'out') flags.out = val;
                else if (key === 'format') flags.format = val;
                else if (key === 'scenario') flags.scenario = val;
                else if (key === 'scenarios') flags.scenarios = val;
                else if (key === 'path') flags.path = val;
                else if (key === 'var-tolerance') flags.varTolerance = Number(val);
                else if (key === 'residual-tolerance') flags.residualTolerance = Number(val);
                else if (key === 'max-depth') flags.maxDepth = Number(val);
                else if (key === 'max-keyframes') flags.maxKeyframes = Number(val);
                else if (key === 'shared') flags.sharedPolicy = val;
                else if (key === 'primary') flags.primary = val;
                else if (key === 'frame') flags.frame = val;
                else throw new Error(`Unknown option: --${key}`);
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

function readStdin() {
    return fs.readFileSync(0, 'utf8');
}

async function loadInput(inputSpec) {
    let text = null;
    let absPath = null;
    let baseDir = process.cwd();

    if (inputSpec === '-') {
        text = readStdin();
    } else if (isUrl(inputSpec)) {
        const resp = await fetch(inputSpec);
        if (!resp.ok) throw new Error(`Failed to fetch ${inputSpec}: ${resp.status} ${resp.statusText}`);
        text = await resp.text();
    } else {
        absPath = path.resolve(process.cwd(), inputSpec);
        if (!fs.existsSync(absPath)) {
            throw new Error(`Input file not found: ${absPath}`);
        }
        baseDir = path.dirname(absPath);
        text = fs.readFileSync(absPath, 'utf8');
    }

    const fmt = sniffFormat(text);
    if (fmt === 'json') {
        const obj = JSON.parse(text);
        if ('pcad' in obj && typeof obj.pcad === 'string') {
            return {kind: 'pcad', inputSpec, absPath, baseDir, pcad: obj.pcad, sketch: null};
        }
        return {kind: 'json', inputSpec, absPath, baseDir, pcad: null, sketch: fromJSON(obj)};
    }

    return {kind: 'pcad', inputSpec, absPath, baseDir, pcad: text, sketch: null};
}

function parseLoaded(loaded) {
    if (loaded.sketch) return {ok: true, sketch: loaded.sketch, errors: []};
    return parse(loaded.pcad, {registry});
}

function applyOverrides(sketch, flags) {
    for (const spec of flags.sets) {
        const eq = String(spec).indexOf('=');
        if (eq === -1) throw new Error(`Invalid --set "${spec}": expected name=number`);
        const name = spec.slice(0, eq).trim();
        const val = Number(spec.slice(eq + 1).trim());
        if (!Number.isFinite(val)) throw new Error(`Invalid numeric value in --set "${spec}"`);
        const v = findVariable(sketch, name);
        if (!v) throw new Error(`Unknown variable "${name}" in --set`);
        setVariable(sketch, v.id, val);
    }
    for (const spec of flags.moves) {
        const eq = String(spec).indexOf('=');
        if (eq === -1) throw new Error(`Invalid --move "${spec}": expected point=x,y,z`);
        const name = spec.slice(0, eq).trim();
        const coords = spec
            .slice(eq + 1)
            .split(',')
            .map((s) => Number(s.trim()));
        if (coords.some((c) => !Number.isFinite(c))) {
            throw new Error(`Invalid coordinates in --move "${spec}"`);
        }
        const p = findPoint(sketch, name);
        if (!p) throw new Error(`Unknown point "${name}" in --move`);
        const space = registry.getSpace(sketch.space);
        if (coords.length !== space.dim) {
            throw new Error(`Point "${name}" requires ${space.dim} coordinates for space "${sketch.space}", got ${coords.length}`);
        }
        movePoint(sketch, p.id, coords);
    }
}

function inferFormat(outPath, formatFlag) {
    if (formatFlag) {
        const f = String(formatFlag).toLowerCase();
        if (!['pcad', 'json', 'csv'].includes(f)) {
            throw new Error(`Unsupported --format "${formatFlag}": expected pcad, json, or csv`);
        }
        return f;
    }
    if (outPath) {
        const ext = path.extname(outPath).toLowerCase();
        if (ext === '.json') return 'json';
        if (ext === '.csv') return 'csv';
    }
    return 'pcad';
}

function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function emitCSV(sketch, result) {
    const space = registry.getSpace(sketch.space);
    const axes = space.axes ?? (space.dim === 3 ? ['x', 'y', 'z'] : Array.from({length: space.dim}, (_, i) => `c${i}`));
    const hasScenarios = Boolean(result?.perScenario);
    const header = hasScenarios
        ? ['scenario', 'id', 'label', ...axes, 'fixed']
        : ['id', 'label', ...axes, 'fixed'];
    const rows = [header.join(',')];

    if (hasScenarios) {
        for (const [sid, sdata] of Object.entries(result.perScenario)) {
            for (const p of sketch.points) {
                const pos = sdata.points[p.id] ?? pointPosition(p);
                rows.push(
                    [sid, p.id, p.label ?? '', ...pos.map((n) => Number(n.toFixed(9))), Boolean(p.fixed)]
                        .map(csvEscape)
                        .join(',')
                );
            }
        }
    } else {
        for (const p of sketch.points) {
            const pos = pointPosition(p);
            rows.push(
                [p.id, p.label ?? '', ...pos.map((n) => Number(n.toFixed(9))), Boolean(p.fixed)]
                    .map(csvEscape)
                    .join(',')
            );
        }
    }
    return rows.join('\n') + '\n';
}

function serializeOutput(sketch, result, format, {adopt = true} = {}) {
    if (format === 'csv') return emitCSV(sketch, result);
    const outSketch = adopt && result ? adoptSolution(structuredClone(sketch)) : sketch;
    if (format === 'json') return toJSONString(outSketch, 2) + '\n';
    return emitPcad(outSketch, {registry}) + '\n';
}

function writeFileEnsuringDir(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), {recursive: true});
    fs.writeFileSync(filePath, content, 'utf8');
}

function fmtCoord(c) {
    return '(' + c.map((n) => Number(n.toFixed(6))).join(', ') + ')';
}

function fmtNum(n) {
    if (n == null) return 'null';
    if (Array.isArray(n)) return '[' + n.map((x) => Number(x.toFixed(6))).join(', ') + ']';
    return String(Number(n.toFixed(6)));
}

function buildReport(loaded, sketch, result, filesWritten) {
    const labelById = new Map(sketch.points.map((p) => [p.id, p.label || p.id]));
    const constraints = (result.perConstraint ?? []).map((c) => ({
        id: c.id,
        type: c.type,
        points: (c.points ?? []).map((pid) => labelById.get(pid) ?? pid),
        scenario: c.scenario ?? null,
        implicit: Boolean(c.implicit),
        measure: c.measure,
        target: c.target,
        targetKind: c.targetKind,
        residual: c.residual,
        status: c.status,
    }));
    const unmet = constraints.filter((c) => c.status === 'bad');

    const points = {};
    for (const p of sketch.points) {
        const key = p.label || p.id;
        points[key] = {
            id: p.id,
            label: p.label ?? null,
            fixed: Boolean(p.fixed),
            seed: p.seed,
            solved: p.solved ?? p.seed,
        };
    }

    const variables = {};
    for (const v of sketch.variables) {
        variables[v.name || v.id] = {
            id: v.id,
            locked: Boolean(v.locked),
            shared: Boolean(v.shared),
            value: v.value,
            solved: v.solved ?? v.value,
        };
    }

    let scenarios = null;
    if (result.perScenario) {
        scenarios = {};
        for (const [sid, sdata] of Object.entries(result.perScenario)) {
            const sPts = {};
            for (const p of sketch.points) {
                sPts[p.label || p.id] = sdata.points[p.id];
            }
            const sVars = {};
            for (const v of sketch.variables) {
                sVars[v.name || v.id] = sdata.variables[v.id];
            }
            const sUnmet = (sdata.residuals ?? []).filter((r) => r.status === 'bad').length;
            scenarios[sid] = {
                unmetCount: sUnmet,
                points: sPts,
                variables: sVars,
            };
        }
    }

    return {
        ok: true,
        input: loaded.absPath || loaded.inputSpec,
        kind: loaded.kind,
        space: sketch.space,
        units: sketch.units,
        solver: result.solver ?? null,
        converged: result.converged ?? null,
        stalled: result.stalled ?? null,
        overConstrained: result.overConstrained ?? null,
        underConstrained: result.underConstrained ?? null,
        gaugeFixed: result.gaugeFixed ?? null,
        iterations: result.iterations ?? 0,
        residualNorm: result.residualNorm ?? null,
        equalityNorm: result.equalityNorm ?? null,
        objective: result.objective ?? null,
        unknowns: result.unknowns ?? null,
        equations: result.equations ?? null,
        rank: result.rank ?? null,
        dof: result.dof ?? null,
        unmetCount: unmet.length,
        unmet,
        points,
        variables,
        constraints,
        ...(scenarios ? {scenarios} : {}),
        filesWritten,
    };
}

function formatHumanSummary(report, {detailed = false} = {}) {
    const lines = [
        `Point-CAD (${report.space}, units: ${report.units.length} / ${report.units.angle})`,
    ];
    if (report.solver) {
        const dofStr = report.dof
            ? `dof={total:${report.dof.total}, rigid:${report.dof.rigid}, real:${report.dof.real}}`
            : '';
        lines.push(
            `  solve: converged=${report.converged} iterations=${report.iterations} residual=${report.residualNorm.toExponential(3)} unmet=${report.unmetCount} ${dofStr}`.trim()
        );
    } else {
        lines.push(`  evaluated at seeds: unmet=${report.unmetCount}`);
    }

    if (report.unmet.length) {
        lines.push('  unmet constraints:');
        for (const u of report.unmet) {
            const sc = u.scenario ? `[${u.scenario}] ` : '';
            lines.push(
                `    ! ${sc}${u.type} ${u.points.join(' ')} (measure=${fmtNum(u.measure)}, target=${fmtNum(u.target)}, residual=${fmtNum(u.residual)})`
            );
        }
    }

    if (detailed || !report.filesWritten.length) {
        const varEntries = Object.entries(report.variables);
        if (varEntries.length) {
            lines.push('  variables:');
            for (const [name, v] of varEntries) {
                const tags = [v.locked ? 'locked' : 'free', v.shared ? 'shared' : null].filter(Boolean).join(', ');
                lines.push(`    ${name.padEnd(18)} = ${fmtNum(v.solved)}  (${tags})`);
            }
        }
        const ptEntries = Object.entries(report.points);
        if (ptEntries.length) {
            lines.push('  points:');
            for (const [name, p] of ptEntries) {
                const tag = p.fixed ? 'fixed' : 'free';
                lines.push(`    ${name.padEnd(18)} ${fmtCoord(p.solved).padEnd(32)} (${tag})`);
            }
        }
        if (detailed && report.constraints.length) {
            lines.push('  constraints:');
            for (const c of report.constraints) {
                const sc = c.scenario ? `[${c.scenario}] ` : '';
                lines.push(
                    `    ${(sc + c.type + ' ' + c.points.join(' ')).padEnd(34)} measure=${fmtNum(c.measure)} target=${fmtNum(c.target)} (${c.status})`
                );
            }
        }
    }

    if (report.filesWritten.length) {
        lines.push('  wrote:');
        for (const f of report.filesWritten) lines.push(`    ${f}`);
    }
    return lines.join('\n');
}

function reportParseErrors(inputSpec, errors, flags) {
    if (flags.json) {
        console.log(JSON.stringify({ok: false, input: inputSpec, errors}, null, 2));
    } else {
        console.error(`Parse failed for ${inputSpec} (${errors.length} error(s)):`);
        for (const e of errors) {
            console.error(`  line ${e.line ?? '?'}:${e.col ?? '?'} — ${e.message}`);
        }
    }
    process.exitCode = 1;
}

async function runSolve(inputSpec, flags, {inspectOnly = false} = {}) {
    const loaded = await loadInput(inputSpec);
    const parsed = parseLoaded(loaded);
    if (!parsed.ok) {
        reportParseErrors(inputSpec, parsed.errors, flags);
        return;
    }
    const sketch = parsed.sketch;
    applyOverrides(sketch, flags);

    let result;
    if (inspectOnly && flags.noSolve) {
        const evalRows = evaluateConstraints(sketch, registry);
        result = {
            solver: null,
            converged: null,
            perConstraint: evalRows,
            perScenario: null,
        };
    } else {
        const scenarioSpec =
            flags.scenario !== undefined
                ? flags.scenario
                : sketch.scenarios?.length
                  ? 'all'
                  : undefined;
        const problemOpts = {
            scenarios: scenarioSpec,
            primary: flags.primary,
            frame: flags.frame ?? sketch.solver?.frame,
            objectiveScale: Number.isFinite(flags.objectiveScale)
                ? flags.objectiveScale
                : sketch.solver?.objectiveScale,
        };
        const problem = buildProblem(sketch, registry, problemOpts);
        const solverId = sketch.solver?.method || 'gauss-newton';
        const solver = registry.getSolver(solverId);
        const solverOpts = {
            maxIterations: Number.isFinite(flags.maxIterations)
                ? flags.maxIterations
                : sketch.solver?.maxIterations,
            tolerance: Number.isFinite(flags.tolerance)
                ? flags.tolerance
                : sketch.solver?.tolerance,
        };
        result = solver.solve(problem, solverOpts);
    }

    const dryRun = inspectOnly || Boolean(flags.check);
    const filesWritten = [];
    const adopt = flags.adopt !== false;

    if (!dryRun && flags.out) {
        const outPath = path.isAbsolute(flags.out) ? flags.out : path.resolve(process.cwd(), flags.out);
        const fmt = inferFormat(outPath, flags.format);
        const content = serializeOutput(sketch, result, fmt, {adopt});
        writeFileEnsuringDir(outPath, content);
        filesWritten.push(outPath);
    }

    const report = buildReport(loaded, sketch, result, filesWritten);

    if (flags.stdout && !flags.json) {
        const fmt = inferFormat(flags.out, flags.format);
        process.stdout.write(serializeOutput(sketch, result, fmt, {adopt}));
    } else if (flags.json) {
        console.log(JSON.stringify(report, null, 2));
    } else {
        console.log(formatHumanSummary(report, {detailed: inspectOnly}));
    }

    if (flags.strict && report.unmetCount > 0) {
        process.exitCode = 1;
    }
}

async function runValidate(inputSpec, flags) {
    const loaded = await loadInput(inputSpec);
    const parsed = parseLoaded(loaded);
    if (!parsed.ok) {
        reportParseErrors(inputSpec, parsed.errors, flags);
        return;
    }
    const sketch = parsed.sketch;
    const summary = {
        ok: true,
        input: loaded.absPath || loaded.inputSpec,
        space: sketch.space,
        points: sketch.points.length,
        variables: sketch.variables.length,
        constraints: sketch.constraints.length,
        scenarios: sketch.scenarios?.length ?? 0,
    };
    if (flags.json) {
        console.log(JSON.stringify(summary, null, 2));
    } else {
        console.log(
            `Valid Point-CAD sketch (${summary.space}): ${summary.points} points, ${summary.variables} variables, ${summary.constraints} constraints, ${summary.scenarios} scenarios`
        );
    }
}

async function runConvert(inputSpec, outArg, flags) {
    const loaded = await loadInput(inputSpec);
    const parsed = parseLoaded(loaded);
    if (!parsed.ok) {
        reportParseErrors(inputSpec, parsed.errors, flags);
        return;
    }
    const sketch = parsed.sketch;
    const targetFormat = inferFormat(outArg, flags.format || (loaded.kind === 'json' ? 'pcad' : 'json'));
    const content = serializeOutput(sketch, null, targetFormat, {adopt: false});

    if (flags.stdout || !outArg) {
        if (flags.stdout) {
            process.stdout.write(content);
            return;
        }
        const stem = path.basename(inputSpec).replace(/\.(pcad|pointcad|tcad|json)$/i, '') || 'sketch';
        outArg = path.join(loaded.baseDir, `${stem}.${targetFormat}`);
    }

    const outPath = path.isAbsolute(outArg) ? outArg : path.resolve(process.cwd(), outArg);
    writeFileEnsuringDir(outPath, content);
    if (flags.json) {
        console.log(JSON.stringify({ok: true, input: inputSpec, format: targetFormat, filesWritten: [outPath]}, null, 2));
    } else {
        console.log(`Converted ${inputSpec} -> ${outPath} (${targetFormat})`);
    }
}

const STARTER_PCAD = `# Parametric 3D triangle / bracket sketch in Euclidean R^3
space euclidean3
units mm deg

var span   = 100 locked
var height = 60  locked
var pitch  = 35          # free variable solved from geometry

point A at (0, 0, 0) fixed
point B at (100, 0, 0) fixed
point C at (50, 60, 0) label "apex"

distance A B = span
distance A C = 80
distance B C = 80
angle B A C = pitch
distance C A >= height

solver gauss-newton iterations 200 tolerance 1e-6
`;

function runInit(outArg, flags) {
    const outPath = path.resolve(process.cwd(), outArg || 'sketch.pcad');
    writeFileEnsuringDir(outPath, STARTER_PCAD);
    if (flags.json) {
        console.log(JSON.stringify({ok: true, filesWritten: [outPath]}, null, 2));
    } else {
        console.log(`Created ${outPath}`);
    }
}

function emitPathCSV(sketch, pathResult) {
    const space = registry.getSpace(sketch.space);
    const axes = space.axes ?? (space.dim === 3 ? ['x', 'y', 'z'] : Array.from({length: space.dim}, (_, i) => `c${i}`));
    const header = ['u', 'leg', 't', 'scenario', 'id', 'label', ...axes, 'fixed'];
    const rows = [header.join(',')];
    for (const kf of pathResult.keyframes) {
        for (const p of sketch.points) {
            const pos = kf.points[p.id] ?? pointPosition(p);
            rows.push(
                [
                    Number(kf.u.toFixed(9)),
                    kf.leg,
                    Number(kf.t.toFixed(9)),
                    kf.scenario ?? '',
                    p.id,
                    p.label ?? '',
                    ...pos.map((n) => Number(n.toFixed(9))),
                    Boolean(p.fixed),
                ]
                    .map(csvEscape)
                    .join(',')
            );
        }
    }
    return rows.join('\n') + '\n';
}

async function runInterpolate(inputSpec, flags) {
    const loaded = await loadInput(inputSpec);
    const parsed = parseLoaded(loaded);
    if (!parsed.ok) {
        reportParseErrors(inputSpec, parsed.errors, flags);
        return;
    }
    const sketch = parsed.sketch;
    applyOverrides(sketch, flags);
    if (flags.frame) sketch.solver.frame = flags.frame;
    if (Number.isFinite(flags.maxIterations)) sketch.solver.maxIterations = flags.maxIterations;

    let pathSpec;
    if (flags.path) {
        const declared = findPath(sketch, flags.path);
        if (!declared) throw new Error(`Unknown path '${flags.path}'`);
        pathSpec = {...declared};
        if (flags.closed) pathSpec.closed = true;
    } else if (flags.scenarios && flags.scenarios !== 'all') {
        const list = flags.scenarios
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        pathSpec = {scenarios: list, closed: Boolean(flags.closed)};
    } else if (!flags.scenarios && sketch.paths?.length === 1) {
        pathSpec = {...sketch.paths[0]};
        if (flags.closed) pathSpec.closed = true;
    } else {
        const allIds = (sketch.scenarios ?? []).map((s) => s.id);
        if (allIds.length < 2) {
            throw new Error('interpolate requires at least 2 scenarios (pass --scenarios s0,s1,... or declare a path)');
        }
        pathSpec = {scenarios: allIds, closed: Boolean(flags.closed)};
    }

    const opts = {};
    if (Number.isFinite(flags.tolerance)) opts.tolerance = flags.tolerance;
    if (Number.isFinite(flags.varTolerance)) opts.variableTolerance = flags.varTolerance;
    if (Number.isFinite(flags.residualTolerance)) opts.residualTolerance = flags.residualTolerance;
    if (Number.isFinite(flags.maxDepth)) opts.maxDepth = flags.maxDepth;
    if (Number.isFinite(flags.maxKeyframes)) opts.maxKeyframes = flags.maxKeyframes;
    if (flags.sharedPolicy) opts.sharedPolicy = flags.sharedPolicy;

    if (flags.allPairs) {
        const scenarioIds =
            flags.scenarios && flags.scenarios !== 'all'
                ? flags.scenarios.split(',').map((s) => s.trim()).filter(Boolean)
                : null;
        const graph = refineScenarioGraph(sketch, scenarioIds, registry, opts);
        const serialized = JSON.stringify(graph, null, 2) + '\n';
        const filesWritten = [];
        if (flags.out && !flags.check) {
            const outPath = path.isAbsolute(flags.out) ? flags.out : path.resolve(process.cwd(), flags.out);
            writeFileEnsuringDir(outPath, serialized);
            filesWritten.push(outPath);
        }
        if (flags.stdout) {
            process.stdout.write(serialized);
        } else if (flags.json) {
            console.log(JSON.stringify({ok: graph.stats.allWithinTolerance, input: loaded.absPath || loaded.inputSpec, filesWritten, ...graph}, null, 2));
        } else {
            const st = graph.stats;
            console.log(
                `Interpolated all-pairs state grid (${graph.scenarios.join(', ')}): ${st.edgeCount} pairs (${st.validEdgeCount} valid), ${st.totalKeyframes} keyframes, ${st.totalSolves} solves, ${st.durationMs}ms`
            );
            console.log(`  Max point error: ${st.maxPointError.toExponential(3)}, max var error: ${st.maxVarError.toExponential(3)}`);
            if (filesWritten.length) console.log(`  Wrote: ${filesWritten.join(', ')}`);
        }
        if (flags.strict && !graph.stats.allWithinTolerance) process.exitCode = 1;
        return;
    }

    const pathResult = refinePath(sketch, pathSpec, registry, opts);
    const fmt = flags.format
        ? String(flags.format).toLowerCase()
        : flags.out && path.extname(flags.out).toLowerCase() === '.csv'
            ? 'csv'
            : 'json';

    const serialized =
        fmt === 'csv' ? emitPathCSV(sketch, pathResult) : JSON.stringify(pathResult, null, 2) + '\n';

    const filesWritten = [];
    if (flags.out && !flags.check) {
        const outPath = path.isAbsolute(flags.out) ? flags.out : path.resolve(process.cwd(), flags.out);
        writeFileEnsuringDir(outPath, serialized);
        filesWritten.push(outPath);
    }

    if (flags.stdout) {
        process.stdout.write(serialized);
    } else if (flags.json) {
        console.log(
            JSON.stringify(
                {
                    ok: pathResult.stats.allWithinTolerance,
                    input: loaded.absPath || loaded.inputSpec,
                    filesWritten,
                    ...pathResult,
                },
                null,
                2
            )
        );
    } else {
        const st = pathResult.stats;
        const seq = pathResult.scenarios.join(' -> ') + (pathResult.closed ? ` -> ${pathResult.scenarios[0]}` : '');
        console.log(
            `Interpolated path (${seq}) in ${pathResult.space}: ${st.keyframeCount} keyframes (${st.segmentCount} segments), ${st.solveCount} solves, ${st.durationMs}ms`
        );
        console.log(
            `  Max point error: ${st.maxPointError.toExponential(3)} (tol ${pathResult.options.tolerance}), max var error: ${st.maxVarError.toExponential(3)}, max residual: ${st.maxResidualError.toExponential(3)}`
        );
        console.log(`  Status: ${st.allWithinTolerance ? 'all segments within tolerance' : 'some segments exceeded tolerance'}`);
        for (const w of st.warnings) console.log(`  Warning: ${w}`);
        if (filesWritten.length) console.log(`  Wrote: ${filesWritten.join(', ')}`);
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
        if (!args[1]) throw new Error('Usage: pointcad solve <input> [options]');
        await runSolve(args[1], flags);
    } else if (cmd === 'interpolate' || cmd === 'path') {
        if (!args[1]) throw new Error('Usage: pointcad interpolate <input> [options]');
        await runInterpolate(args[1], flags);
    } else if (cmd === 'inspect') {
        if (!args[1]) throw new Error('Usage: pointcad inspect <input> [options]');
        await runSolve(args[1], flags, {inspectOnly: true});
    } else if (cmd === 'validate' || cmd === 'check') {
        if (!args[1]) throw new Error('Usage: pointcad validate <input> [options]');
        await runValidate(args[1], flags);
    } else if (cmd === 'convert') {
        if (!args[1]) throw new Error('Usage: pointcad convert <input> [output] [options]');
        await runConvert(args[1], args[2], flags);
    } else if (cmd === 'init') {
        runInit(args[1], flags);
    } else {
        // Shorthand: `pointcad sketch.pcad [options]` -> `solve`
        await runSolve(cmd, flags);
    }
}

main().catch((err) => {
    console.error(`Point-CAD CLI error: ${err?.message ?? err}`);
    process.exitCode = 1;
});
