// Adaptive parametric path interpolation between Point-CAD scenarios.
// Refines keyframes with warm-started continuation until every segment is
// linearly interpolable within state and/or constraint-residual tolerances.

import { buildProblem } from './problem.js';
import { registry as defaultRegistry } from './registry.js';
import { findPath, findPoint, findScenario, findVariable } from './model.js';

const EPS_U = 1e-12;
const DEFAULT_SEED_PERTURBATION = 1e-3;

/** Deterministic 32-bit FNV-1a hash for reproducible symmetry-breaking directions. */
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic unit vector in R^dim derived from `key`, non-zero on every axis. */
function symmetryBreakingDirection(key, dim) {
  let state = hashString(String(key)) || 1;
  const dir = new Array(dim);
  let normSq = 0;
  for (let k = 0; k < dim; k++) {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    const u = z / 0xffffffff;
    const sign = z & 1 ? 1 : -1;
    const mag = 0.2 + 0.8 * u;
    dir[k] = sign * mag;
    normSq += dir[k] * dir[k];
  }
  const inv = normSq > 0 ? 1 / Math.sqrt(normSq) : 1;
  for (let k = 0; k < dim; k++) dir[k] *= inv;
  return dir;
}

/**
 * Perturb free interpolated points by a deterministic vector whose magnitude is
 * `scale * space.distance(pA, pB)` to break symmetric constraint-violating saddles
 * (goes identically to 0 for stationary points where `distance(pA, pB) === 0`).
 */
export function perturbInterpolatedState(
  interpState,
  stateA,
  stateB,
  sketch,
  space,
  scale = DEFAULT_SEED_PERTURBATION
) {
  if (!interpState || !(scale > 0) || !Number.isFinite(scale)) return interpState;
  const points = { ...(interpState.points ?? {}) };
  let changed = false;

  for (const p of sketch.points ?? []) {
    if (p.fixed) continue;
    const pMid = points[p.id];
    const pA = stateA?.points?.[p.id];
    const pB = stateB?.points?.[p.id];
    if (!pMid || !pA || !pB) continue;
    const dist = space.distance(pA, pB);
    if (!(dist > 0) || !Number.isFinite(dist)) continue;
    const amp = scale * dist;
    const dir = symmetryBreakingDirection(p.id, pMid.length);
    const next = pMid.map((v, k) => v + amp * dir[k]);
    points[p.id] = typeof space.normalize === 'function' ? space.normalize(next) : next;
    changed = true;
  }

  return changed ? { ...interpState, points } : interpState;
}

/** Sensible default chord-error tolerance for a given space id. */
export function defaultPathTolerance(spaceId) {
  return spaceId === 'oklab' ? 0.005 : 0.1;
}

/** Small binary max-heap keyed by `item.priority`. */
class MaxHeap {
  constructor() {
    this._a = [];
  }
  get size() {
    return this._a.length;
  }
  push(item) {
    const a = this._a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].priority >= a[i].priority) break;
      const tmp = a[p];
      a[p] = a[i];
      a[i] = tmp;
      i = p;
    }
  }
  pop() {
    const a = this._a;
    if (a.length === 0) return null;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        const l = 2 * i + 1;
        const r = l + 1;
        let best = i;
        if (l < n && a[l].priority > a[best].priority) best = l;
        if (r < n && a[r].priority > a[best].priority) best = r;
        if (best === i) break;
        const tmp = a[i];
        a[i] = a[best];
        a[best] = tmp;
        i = best;
      }
    }
    return top;
  }
}

function lerpScalar(a, b, t, period = 0) {
  if (period > 0) {
    const diff = ((((b - a) % period) + 1.5 * period) % period) - 0.5 * period;
    return a + diff * t;
  }
  return a + (b - a) * t;
}

function resolveScenarioRef(sketch, ref) {
  if (ref && typeof ref === 'object') return ref;
  const s = findScenario(sketch, ref);
  if (!s) {
    console.error(`[interpolate] Unknown scenario '${ref}'`);
    throw new Error(`Unknown scenario '${ref}'`);
  }
  return s;
}

function resolveScenarioPoint(sketch, scenario, point) {
  const pts = scenario?.points ?? {};
  if (point.id in pts) return pts[point.id].map(Number);
  if (point.label && point.label in pts) return pts[point.label].map(Number);
  return point.seed.map(Number);
}

function resolveScenarioVar(sketch, scenario, variable) {
  const vars = scenario?.variables ?? {};
  if (variable.id in vars) return Number(vars[variable.id]);
  if (variable.name && variable.name in vars) return Number(vars[variable.name]);
  return Number(variable.value ?? 0);
}

function wrapPeriodFor(variable, wrapVariables) {
  if (!wrapVariables || typeof wrapVariables !== 'object') return 0;
  const p = wrapVariables[variable.id] ?? wrapVariables[variable.name];
  return Number.isFinite(p) && p > 0 ? p : 0;
}

/**
 * Build a synthetic scenario record by interpolating overrides between `s0`
 * and `s1` at local parameter `t` in [0, 1].
 */
export function interpolateScenarioParams(sketch, s0, s1, t, reg = defaultRegistry, options = {}) {
  if (!sketch) throw new Error('interpolateScenarioParams requires a sketch');
  const space = reg.getSpace(sketch.space);
  const sc0 = resolveScenarioRef(sketch, s0);
  const sc1 = resolveScenarioRef(sketch, s1);
  const wrapVariables = options.wrapVariables ?? null;
  const points = {};
  const variables = {};

  const touchedPoints = new Set();
  for (const ref of [...Object.keys(sc0.points ?? {}), ...Object.keys(sc1.points ?? {})]) {
    const p = findPoint(sketch, ref);
    if (p) touchedPoints.add(p);
  }
  for (const p of touchedPoints) {
    const c0 = resolveScenarioPoint(sketch, sc0, p);
    const c1 = resolveScenarioPoint(sketch, sc1, p);
    points[p.id] = space.interpolate(c0, c1, t);
  }

  const touchedVars = new Set();
  for (const ref of [...Object.keys(sc0.variables ?? {}), ...Object.keys(sc1.variables ?? {})]) {
    const v = findVariable(sketch, ref);
    if (v) touchedVars.add(v);
  }
  for (const v of touchedVars) {
    const v0 = resolveScenarioVar(sketch, sc0, v);
    const v1 = resolveScenarioVar(sketch, sc1, v);
    variables[v.id] = lerpScalar(v0, v1, t, wrapPeriodFor(v, wrapVariables));
  }

  return {
    id: `${sc0.id ?? 's0'}__${sc1.id ?? 's1'}@${Number(t.toFixed(6))}`,
    points,
    variables,
  };
}

/**
 * Linearly interpolate two solved states `{ points, variables }` at fraction
 * `alpha` in [0, 1].
 */
export function interpolateState(stateA, stateB, alpha, space) {
  if (!stateA || !stateB) {
    throw new TypeError('interpolateState requires two state objects');
  }
  const points = {};
  const variables = {};
  const aPts = stateA.points ?? {};
  const bPts = stateB.points ?? {};
  for (const id of Object.keys(aPts)) {
    const pA = aPts[id];
    const pB = bPts[id] ?? pA;
    points[id] = space.interpolate(pA, pB, alpha);
  }
  const aVars = stateA.variables ?? {};
  const bVars = stateB.variables ?? {};
  for (const id of Object.keys(aVars)) {
    const vA = aVars[id];
    const vB = id in bVars ? bVars[id] : vA;
    variables[id] = vA + (vB - vA) * alpha;
  }
  return { points, variables };
}

/**
 * Measure deviation between an interpolated state and a solved state.
 * Evaluates free points via `space.distance` and free variables by scalar difference.
 */
export function stateError(interpState, solvedState, sketch, space, options = {}) {
  const includeFixed = options.includeFixed ?? false;
  let maxPointError = 0;
  let maxPointId = null;
  let sumSq = 0;
  let ptCount = 0;

  for (const p of sketch.points) {
    if (!includeFixed && p.fixed) continue;
    const a = interpState.points?.[p.id];
    const b = solvedState.points?.[p.id];
    if (!a || !b) continue;
    const d = space.distance(a, b);
    if (d > maxPointError) {
      maxPointError = d;
      maxPointId = p.id;
    }
    sumSq += d * d;
    ptCount++;
  }

  let maxVarError = 0;
  let maxVarId = null;
  for (const v of sketch.variables) {
    if (!includeFixed && v.locked) continue;
    if (options.lockedSharedIds?.has(v.id)) continue;
    const a = interpState.variables?.[v.id];
    const b = solvedState.variables?.[v.id];
    if (a == null || b == null) continue;
    const d = Math.abs(a - b);
    if (d > maxVarError) {
      maxVarError = d;
      maxVarId = v.id;
    }
  }

  return {
    maxPointError,
    maxPointId,
    maxVarError,
    maxVarId,
    rmsPointError: ptCount > 0 ? Math.sqrt(sumSq / ptCount) : 0,
  };
}

/** Resolve pathSpec (string path id, string[] scenario ids, or { scenarios, closed, ... }). */
function normalizePathSpec(sketch, pathSpec) {
  if (typeof pathSpec === 'string') {
    const found = findPath(sketch, pathSpec);
    if (!found) {
      console.error(`[interpolate] Unknown path '${pathSpec}'`);
      throw new Error(`Unknown path '${pathSpec}'`);
    }
    return { ...found };
  }
  if (Array.isArray(pathSpec)) {
    return { id: null, scenarios: pathSpec.slice(), closed: false };
  }
  if (pathSpec && typeof pathSpec === 'object') {
    return {
      id: pathSpec.id ?? null,
      scenarios: Array.isArray(pathSpec.scenarios) ? pathSpec.scenarios.slice() : [],
      closed: Boolean(pathSpec.closed),
      tolerance: pathSpec.tolerance,
      variableTolerance: pathSpec.variableTolerance,
      residualTolerance: pathSpec.residualTolerance,
      maxDepth: pathSpec.maxDepth,
      maxKeyframes: pathSpec.maxKeyframes,
      sharedPolicy: pathSpec.sharedPolicy,
    };
  }
  throw new TypeError('pathSpec must be a path id, an array of scenario ids, or a path object');
}

/** Align `state.points` continuously onto `refState.points` via space.procrustesAlign. */
function alignStateToReference(state, refState, sketch, space, fixedPoints) {
  if (!refState || typeof space.procrustesAlign !== 'function') return state;
  const coords = sketch.points.map((p) => state.points[p.id]);
  const refCoords = sketch.points.map((p) => refState.points[p.id]);
  const pivot = fixedPoints.length === 1 ? state.points[fixedPoints[0].id] : null;
  const aligned = space.procrustesAlign(coords, refCoords, { pivot });
  const points = {};
  sketch.points.forEach((p, i) => {
    points[p.id] = aligned[i];
  });
  return { ...state, points };
}

/** Build a lightweight working sketch for single-frame solves along the path. */
function buildWorkingSketch(sketch, lockedSharedMap) {
  return {
    ...sketch,
    solver: { ...(sketch.solver ?? {}), frame: 'none' },
    variables: sketch.variables.map((v) =>
      lockedSharedMap.has(v.id)
        ? { ...v, locked: true, value: lockedSharedMap.get(v.id) }
        : { ...v }
    ),
  };
}

/** Construct unknown vector x from a state `{ points, variables }` for a single-scenario problem. */
function stateToVector(problem, state) {
  const x = Float64Array.from(problem.x0);
  for (const item of problem.layout) {
    if (item.kind === 'point') {
      const c = state.points?.[item.id];
      if (c) {
        for (let k = 0; k < problem.dim; k++) x[item.offset + k] = c[k];
      }
    } else if (item.kind === 'variable') {
      const val = state.variables?.[item.id];
      if (val != null && Number.isFinite(val)) x[item.offset] = val;
    }
  }
  return x;
}

/** True if a term depends on at least one free unknown (point or variable). */
function isControllableTerm(term, problem) {
  for (const pid of term.pointIds) {
    if (problem.pointOffset.has(`${term.scenarioIndex}:${pid}`)) return true;
  }
  const ref = term.constraint?.target?.ref;
  if (ref != null) {
    if (
      problem.varOffset.has(`*:${ref}`) ||
      problem.varOffset.has(`${term.scenarioIndex}:${ref}`)
    ) {
      return true;
    }
  }
  return false;
}

/** Max unweighted equality/inequality residual over controllable constraints. */
function maxConstraintResidual(problem, state) {
  const x = stateToVector(problem, state);
  const ms = problem.measures(x);
  let maxRes = 0;
  for (let i = 0; i < problem.terms.length; i++) {
    const t = problem.terms[i];
    if (!t.isEquality || !isControllableTerm(t, problem)) continue;
    const comps = Array.isArray(ms[i]) ? ms[i] : [ms[i]];
    for (let k = 0; k < comps.length; k++) {
      const r = Math.abs(t.residualOf(comps[k] ?? 0, x));
      if (r > maxRes) maxRes = r;
    }
  }
  return maxRes;
}

/** L2 norm of weighted equality residuals over controllable constraints only. */
function controllableEqualityNorm(problem, x) {
  const ms = problem.measures(x);
  let sumSq = 0;
  for (let i = 0; i < problem.terms.length; i++) {
    const t = problem.terms[i];
    if (!t.isEquality || !isControllableTerm(t, problem)) continue;
    const comps = Array.isArray(ms[i]) ? ms[i] : [ms[i]];
    for (let k = 0; k < comps.length; k++) {
      const r = t.w * t.residualOf(comps[k] ?? 0, x);
      sumSq += r * r;
    }
  }
  return Math.sqrt(sumSq);
}

/**
 * Create a stateful refinement session so both synchronous `refinePath` and
 * chunked async `refinePathAsync` share identical refinement logic.
 */
function createRefinementSession(sketch, pathSpec, reg = defaultRegistry, options = {}) {
  const t0Ms = Date.now();
  const spec = normalizePathSpec(sketch, pathSpec);
  const scenarioIds = spec.scenarios;
  if (!Array.isArray(scenarioIds) || scenarioIds.length < 2) {
    console.error('[interpolate] Path requires at least 2 scenarios:', scenarioIds);
    throw new Error('Path requires at least 2 scenarios');
  }

  const space = reg.getSpace(sketch.space);
  const solverId = sketch.solver?.method ?? 'gauss-newton';
  const solver = reg.getSolver(solverId);
  const defaultTol = sketch.space === 'oklab' ? 0.005 : 0.1;

  const opts = {
    tolerance: options.tolerance ?? spec.tolerance ?? defaultTol,
    variableTolerance:
      options.variableTolerance ??
      spec.variableTolerance ??
      options.tolerance ??
      spec.tolerance ??
      defaultTol,
    residualTolerance: options.residualTolerance ?? spec.residualTolerance ?? null,
    maxDepth: options.maxDepth ?? spec.maxDepth ?? 10,
    minStep: options.minStep ?? 1e-4,
    maxKeyframes: options.maxKeyframes ?? spec.maxKeyframes ?? 256,
    maxSolves: options.maxSolves ?? 512,
    minSubdivisions: Math.max(1, Math.floor(options.minSubdivisions ?? 1)),
    sharedPolicy: options.sharedPolicy ?? spec.sharedPolicy ?? 'lock',
    probeAlphas:
      Array.isArray(options.probeAlphas) && options.probeAlphas.length
        ? options.probeAlphas
        : [0.25, 0.5, 0.75],
    wrapVariables: options.wrapVariables ?? null,
    seedPerturbation:
      options.seedPerturbation != null
        ? Number(options.seedPerturbation)
        : DEFAULT_SEED_PERTURBATION,
    keepVerificationSamples: Boolean(options.keepVerificationSamples),
    solverOptions: {
      maxIterations: sketch.solver?.maxIterations ?? 200,
      tolerance: sketch.solver?.tolerance ?? 1e-6,
      ...(options.solverOptions ?? {}),
    },
    onProgress: typeof options.onProgress === 'function' ? options.onProgress : null,
    signal: options.signal ?? null,
  };

  if (!(opts.tolerance > 0) || !Number.isFinite(opts.tolerance)) {
    throw new Error(`Invalid tolerance: ${opts.tolerance}`);
  }
  if (!(opts.variableTolerance > 0) || !Number.isFinite(opts.variableTolerance)) {
    throw new Error(`Invalid variableTolerance: ${opts.variableTolerance}`);
  }
  if (
    opts.residualTolerance != null &&
    (!(opts.residualTolerance > 0) || !Number.isFinite(opts.residualTolerance))
  ) {
    throw new Error(`Invalid residualTolerance: ${opts.residualTolerance}`);
  }
  if (!(opts.seedPerturbation >= 0) || !Number.isFinite(opts.seedPerturbation)) {
    throw new Error(`Invalid seedPerturbation: ${opts.seedPerturbation}`);
  }

  const resolvedScenarios = scenarioIds.map((ref) => resolveScenarioRef(sketch, ref));
  const legs = [];
  for (let i = 0; i < resolvedScenarios.length - 1; i++) {
    legs.push({ index: i, s0: resolvedScenarios[i], s1: resolvedScenarios[i + 1] });
  }
  if (spec.closed) {
    legs.push({
      index: legs.length,
      s0: resolvedScenarios[resolvedScenarios.length - 1],
      s1: resolvedScenarios[0],
    });
  }
  const K = legs.length;

  const fixedPoints = sketch.points.filter((p) => p.fixed);
  const needsContinuousAlign =
    (sketch.solver?.frame ?? 'auto') !== 'none' &&
    fixedPoints.length <= 1 &&
    typeof space.procrustesAlign === 'function';

  // ---- Step 1: Solve endpoints (and resolve shared variables) ----------
  let solveCount = 0;
  const lockedSharedMap = new Map();
  const endpointStates = new Map(); // scenarioId -> state

  const uniqueScenarios = [];
  const seenIds = new Set();
  for (const s of resolvedScenarios) {
    if (!seenIds.has(s.id)) {
      seenIds.add(s.id);
      uniqueScenarios.push(s);
    }
  }

  const hasSharedVars = sketch.variables.some((v) => v.shared && !v.locked);
  if (hasSharedVars && opts.sharedPolicy === 'lock') {
    const stackedProblem = buildProblem(sketch, reg, {
      scenarios: uniqueScenarios.map((s) => s.id),
    });
    const stackedRes = solver.solve(stackedProblem, opts.solverOptions);
    solveCount++;
    for (const v of sketch.variables) {
      if (v.shared && !v.locked) {
        const firstSol = stackedRes.perScenario?.[uniqueScenarios[0].id];
        const val = firstSol?.variables?.[v.id];
        if (val != null && Number.isFinite(val)) lockedSharedMap.set(v.id, val);
      }
    }
    let prevAligned = null;
    for (const s of uniqueScenarios) {
      const sdata = stackedRes.perScenario?.[s.id];
      let st = {
        points: sdata.points,
        variables: sdata.variables,
        converged: stackedRes.converged,
        equalityNorm: stackedRes.equalityNorm,
        residualNorm: stackedRes.residualNorm,
        iterations: stackedRes.iterations,
      };
      if (needsContinuousAlign && prevAligned) {
        st = alignStateToReference(st, prevAligned, sketch, space, fixedPoints);
      }
      endpointStates.set(s.id, st);
      prevAligned = st;
    }
  } else {
    let prevAligned = null;
    for (const s of uniqueScenarios) {
      const epSketch =
        needsContinuousAlign && prevAligned
          ? { ...sketch, solver: { ...(sketch.solver ?? {}), frame: 'none' } }
          : sketch;
      const prob = buildProblem(epSketch, reg, { scenarios: s.id });
      if (prevAligned) {
        // Warm-start only free unknowns not explicitly overridden in this scenario
        const x0 = Float64Array.from(prob.x0);
        for (const item of prob.layout) {
          if (item.kind === 'point') {
            const p = findPoint(sketch, item.id);
            const hasOverride =
              s.points && (item.id in s.points || (p?.label && p.label in s.points));
            if (!hasOverride && prevAligned.points[item.id]) {
              for (let k = 0; k < prob.dim; k++)
                x0[item.offset + k] = prevAligned.points[item.id][k];
            }
          } else if (item.kind === 'variable') {
            const v = findVariable(sketch, item.id);
            const hasOverride =
              s.variables && (item.id in s.variables || (v?.name && v.name in s.variables));
            if (!hasOverride && prevAligned.variables[item.id] != null) {
              x0[item.offset] = prevAligned.variables[item.id];
            }
          }
        }
        prob.x0.set(x0);
      }
      const res = solver.solve(prob, opts.solverOptions);
      solveCount++;
      const sol = prob.solutionFor(res.x, 0);
      let st = {
        points: sol.points,
        variables: sol.variables,
        converged: res.converged,
        equalityNorm: res.equalityNorm,
        residualNorm: res.residualNorm,
        iterations: res.iterations,
      };
      if (needsContinuousAlign && prevAligned) {
        st = alignStateToReference(st, prevAligned, sketch, space, fixedPoints);
      }
      endpointStates.set(s.id, st);
      prevAligned = st;
    }
  }

  const workSketch = buildWorkingSketch(sketch, lockedSharedMap);
  const lockedSharedIds = new Set(lockedSharedMap.keys());

  /** Solve a single intermediate state at (leg, t) warm-started from `seedState`. */
  function solveAt(leg, t, seedState, fallbackSeedState = null, alignRefState = seedState) {
    const synth = interpolateScenarioParams(workSketch, leg.s0, leg.s1, t, reg, {
      wrapVariables: opts.wrapVariables,
    });
    const prob = buildProblem(workSketch, reg, { scenarios: [synth] });
    // Warm-start free unknowns from seedState
    const x0 = stateToVector(prob, seedState);
    prob.x0.set(x0);

    let res = solver.solve(prob, opts.solverOptions);
    solveCount++;
    const solverTol = opts.solverOptions.tolerance ?? 1e-6;
    let activeEqNorm = controllableEqualityNorm(prob, res.x);
    let converged = res.converged || activeEqNorm < Math.max(solverTol * 10, 1e-5);
    if (!converged && fallbackSeedState && solveCount < opts.maxSolves) {
      const fbProb = buildProblem(workSketch, reg, { scenarios: [synth] });
      fbProb.x0.set(stateToVector(fbProb, fallbackSeedState));
      const fbRes = solver.solve(fbProb, opts.solverOptions);
      solveCount++;
      const fbActiveEqNorm = controllableEqualityNorm(fbProb, fbRes.x);
      if (fbActiveEqNorm < activeEqNorm) {
        res = fbRes;
        activeEqNorm = fbActiveEqNorm;
        converged = fbRes.converged || activeEqNorm < Math.max(solverTol * 10, 1e-5);
      }
    }

    const sol = prob.solutionFor(res.x, 0);
    let st = {
      u: (leg.index + t) / K,
      leg: leg.index,
      t,
      scenario: null,
      points: sol.points,
      variables: sol.variables,
      converged,
      equalityNorm: activeEqNorm,
      residualNorm: res.residualNorm,
      iterations: res.iterations,
    };
    if (needsContinuousAlign) {
      st = alignStateToReference(st, alignRefState ?? seedState, sketch, space, fixedPoints);
    }
    return st;
  }

  /** Evaluate interval [kfA, kfB] on `leg` and return an interval descriptor. */
  function evaluateInterval(
    leg,
    kfA,
    kfB,
    depth,
    parentPointError = Infinity,
    nonShrinkStreak = 0
  ) {
    const tMid = 0.5 * (kfA.t + kfB.t);
    const interpMid = interpolateState(kfA, kfB, 0.5, space);

    // 1. Cheap constraint residual probes along chord
    let maxRes = 0;
    let resAtHalf = 0;
    let resAtQuarters = 0;
    for (const alpha of opts.probeAlphas) {
      const tProbe = kfA.t + (kfB.t - kfA.t) * alpha;
      const synthProbe = interpolateScenarioParams(workSketch, leg.s0, leg.s1, tProbe, reg, {
        wrapVariables: opts.wrapVariables,
      });
      const probeProb = buildProblem(workSketch, reg, { scenarios: [synthProbe] });
      const interpProbe = alpha === 0.5 ? interpMid : interpolateState(kfA, kfB, alpha, space);
      const r = maxConstraintResidual(probeProb, interpProbe);
      if (r > maxRes) maxRes = r;
      if (Math.abs(alpha - 0.5) < 1e-6) resAtHalf = r;
      else if (r > resAtQuarters) resAtQuarters = r;
    }

    // 2. Warm-started midpoint solve (with symmetry-breaking seed perturbation)
    const perturbedMid = perturbInterpolatedState(
      interpMid,
      kfA,
      kfB,
      sketch,
      space,
      opts.seedPerturbation
    );
    const midState = solveAt(leg, tMid, perturbedMid, kfA, interpMid);
    const err = stateError(interpMid, midState, sketch, space, { lockedSharedIds });

    const normPt = err.maxPointError / opts.tolerance;
    const normVar = err.maxVarError / opts.variableTolerance;
    const normRes = opts.residualTolerance != null ? maxRes / opts.residualTolerance : 0;

    let normalizedError = Math.max(normPt, normVar, normRes);

    // Inflection guard: if quarter-point residuals spike well above midpoint residual,
    // force at least one split even when residualTolerance is not explicitly set.
    const solverTol = opts.solverOptions.tolerance ?? 1e-6;
    if (
      opts.residualTolerance == null &&
      depth < 2 &&
      resAtQuarters > 2 * Math.max(resAtHalf, solverTol) &&
      resAtQuarters > Math.max(opts.tolerance, 1e-2)
    ) {
      normalizedError = Math.max(normalizedError, 1.05);
    }

    const nextStreak =
      Number.isFinite(parentPointError) &&
      err.maxPointError > opts.tolerance &&
      err.maxPointError > 0.85 * parentPointError
        ? nonShrinkStreak + 1
        : 0;

    return {
      leg,
      kfA,
      kfB,
      t0: kfA.t,
      t1: kfB.t,
      depth,
      midState,
      maxPointError: err.maxPointError,
      maxPointId: err.maxPointId,
      maxVarError: err.maxVarError,
      maxVarId: err.maxVarId,
      maxResidualError: maxRes,
      normalizedError,
      priority: normalizedError,
      nonShrinkStreak: nextStreak,
      status: 'pending',
    };
  }

  // ---- Step 2: Build initial keyframes and seed priority queue ----------
  const keyframes = [];
  const committedIntervals = [];
  const heap = new MaxHeap();
  const warnings = [];
  let maxDepthReached = 0;

  const legKeyframes = [];
  for (let li = 0; li < K; li++) {
    const leg = legs[li];
    const startEp = endpointStates.get(leg.s0.id);
    const endEp = endpointStates.get(leg.s1.id);

    const kfStart =
      li === 0
        ? {
            ...startEp,
            u: 0,
            leg: 0,
            t: 0,
            scenario: leg.s0.id,
          }
        : legKeyframes[li - 1][legKeyframes[li - 1].length - 1];

    // If li > 0, reuse the previous leg's end keyframe (but record local leg/t=0 for this leg)
    const localStart =
      li === 0
        ? kfStart
        : {
            ...kfStart,
            leg: li,
            t: 0,
          };

    if (li === 0) keyframes.push(kfStart);

    const legList = [localStart];
    const sub = opts.minSubdivisions;
    for (let s = 1; s < sub; s++) {
      const t = s / sub;
      const interp = interpolateState(startEp, endEp, t, space);
      const seed = perturbInterpolatedState(
        interp,
        startEp,
        endEp,
        sketch,
        space,
        opts.seedPerturbation
      );
      const midKf = solveAt(leg, t, seed, legList[legList.length - 1], interp);
      keyframes.push(midKf);
      legList.push(midKf);
    }

    let endState = endEp;
    if (needsContinuousAlign && li === K - 1 && spec.closed) {
      endState = alignStateToReference(
        endEp,
        legList[legList.length - 1],
        sketch,
        space,
        fixedPoints
      );
    }
    const kfEnd = {
      ...endState,
      u: (li + 1) / K,
      leg: li,
      t: 1,
      scenario: leg.s1.id,
    };
    keyframes.push(kfEnd);
    legList.push(kfEnd);
    legKeyframes.push(legList);

    for (let j = 0; j < legList.length - 1; j++) {
      const interval = evaluateInterval(leg, legList[j], legList[j + 1], 0);
      heap.push(interval);
    }
  }

  let done = false;
  let aborted = false;

  function step() {
    if (done) return false;
    if (opts.signal?.aborted) {
      aborted = true;
      done = true;
      return false;
    }
    if (heap.size === 0) {
      done = true;
      return false;
    }

    const iv = heap.pop();

    // All remaining intervals in max-heap have normalizedError <= iv.normalizedError
    const endpointFloor = Math.max(iv.kfA.equalityNorm ?? 0, iv.kfB.equalityNorm ?? 0, 1e-4);
    const midDegraded =
      !iv.midState.converged && iv.midState.equalityNorm > Math.max(endpointFloor * 5, 1e-2);

    if (iv.normalizedError <= 1.0 && !midDegraded) {
      iv.status = 'ok';
      committedIntervals.push(iv);
      if (opts.keepVerificationSamples && keyframes.length < opts.maxKeyframes) {
        keyframes.push(iv.midState);
      }
      // Drain remaining passing intervals
      while (heap.size > 0) {
        const rest = heap.pop();
        const rFloor = Math.max(rest.kfA.equalityNorm ?? 0, rest.kfB.equalityNorm ?? 0, 1e-4);
        const rDegraded =
          !rest.midState.converged && rest.midState.equalityNorm > Math.max(rFloor * 5, 1e-2);
        rest.status = rDegraded ? 'infeasible' : 'ok';
        committedIntervals.push(rest);
      }
      done = true;
      return false;
    }

    // Check budgets
    if (keyframes.length >= opts.maxKeyframes || solveCount + 2 > opts.maxSolves) {
      iv.status = !iv.midState.converged ? 'infeasible' : 'budget-limited';
      committedIntervals.push(iv);
      while (heap.size > 0) {
        const rest = heap.pop();
        rest.status =
          rest.normalizedError <= 1.0 && rest.midState.converged
            ? 'ok'
            : !rest.midState.converged
              ? 'infeasible'
              : 'budget-limited';
        committedIntervals.push(rest);
      }
      warnings.push(
        `Refinement hit budget limit (${keyframes.length} keyframes, ${solveCount} solves)`
      );
      done = true;
      return false;
    }

    const dt = iv.t1 - iv.t0;
    const nextDepth = iv.depth + 1;

    // Check infeasibility / discontinuity / depth limits
    if (midDegraded && iv.depth >= Math.min(opts.maxDepth, 4)) {
      iv.status = 'infeasible';
      committedIntervals.push(iv);
      warnings.push(
        `Infeasible interval on leg ${iv.leg.index} [${iv.t0.toFixed(4)}, ${iv.t1.toFixed(4)}]`
      );
      return true;
    }

    if (iv.nonShrinkStreak >= 2 && dt <= Math.max(opts.minStep * 8, 1e-3)) {
      iv.status = 'discontinuity';
      committedIntervals.push(iv);
      warnings.push(
        `Possible discontinuity/bifurcation on leg ${iv.leg.index} [${iv.t0.toFixed(4)}, ${iv.t1.toFixed(4)}] (error=${iv.maxPointError.toExponential(2)})`
      );
      return true;
    }

    if (nextDepth > opts.maxDepth || dt * 0.5 < opts.minStep) {
      iv.status = !iv.midState.converged ? 'infeasible' : 'depth-limited';
      committedIntervals.push(iv);
      warnings.push(
        `Max depth/minStep reached on leg ${iv.leg.index} [${iv.t0.toFixed(4)}, ${iv.t1.toFixed(4)}] (error=${iv.maxPointError.toExponential(2)})`
      );
      return true;
    }

    // Commit midpoint keyframe and push two children
    keyframes.push(iv.midState);
    if (nextDepth > maxDepthReached) maxDepthReached = nextDepth;

    const left = evaluateInterval(
      iv.leg,
      iv.kfA,
      iv.midState,
      nextDepth,
      iv.maxPointError,
      iv.nonShrinkStreak
    );
    const right = evaluateInterval(
      iv.leg,
      iv.midState,
      iv.kfB,
      nextDepth,
      iv.maxPointError,
      iv.nonShrinkStreak
    );
    heap.push(left);
    heap.push(right);

    if (opts.onProgress) {
      opts.onProgress({
        keyframeCount: keyframes.length,
        solveCount,
        pendingIntervals: heap.size,
        worstNormalizedError: Math.max(left.normalizedError, right.normalizedError),
      });
    }
    return true;
  }

  function finalize() {
    // Drain anything left if aborted early
    while (heap.size > 0) {
      const rest = heap.pop();
      rest.status = aborted
        ? 'aborted'
        : rest.normalizedError <= 1.0 && rest.midState.converged
          ? 'ok'
          : 'budget-limited';
      committedIntervals.push(rest);
    }

    // Sort keyframes by global u (deduplicating exact coincident u values)
    keyframes.sort((a, b) => a.u - b.u);
    const deduped = [];
    for (const kf of keyframes) {
      if (deduped.length === 0 || Math.abs(kf.u - deduped[deduped.length - 1].u) > EPS_U) {
        deduped.push(kf);
      }
    }

    // Map each committed interval to segment indices in deduped
    committedIntervals.sort((a, b) => a.kfA.u - b.kfA.u);
    const indexByU = (u) => {
      let lo = 0;
      let hi = deduped.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (deduped[mid].u < u - EPS_U) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };

    const segments = committedIntervals.map((iv) => ({
      fromIndex: indexByU(iv.kfA.u),
      toIndex: indexByU(iv.kfB.u),
      leg: iv.leg.index,
      u0: iv.kfA.u,
      u1: iv.kfB.u,
      t0: iv.t0,
      t1: iv.t1,
      maxPointError: iv.maxPointError,
      maxPointId: iv.maxPointId,
      maxVarError: iv.maxVarError,
      maxVarId: iv.maxVarId,
      maxResidualError: iv.maxResidualError,
      status: iv.status,
    }));

    let maxPointError = 0;
    let maxVarError = 0;
    let maxResidualError = 0;
    let allWithinTolerance = !aborted;
    for (const seg of segments) {
      if (seg.maxPointError > maxPointError) maxPointError = seg.maxPointError;
      if (seg.maxVarError > maxVarError) maxVarError = seg.maxVarError;
      if (seg.maxResidualError > maxResidualError) maxResidualError = seg.maxResidualError;
      if (seg.status !== 'ok') allWithinTolerance = false;
    }

    return {
      id: spec.id ?? null,
      scenarios: resolvedScenarios.map((s) => s.id),
      closed: Boolean(spec.closed),
      space: sketch.space,
      options: {
        tolerance: opts.tolerance,
        variableTolerance: opts.variableTolerance,
        residualTolerance: opts.residualTolerance,
        maxDepth: opts.maxDepth,
        minStep: opts.minStep,
        maxKeyframes: opts.maxKeyframes,
        maxSolves: opts.maxSolves,
        sharedPolicy: opts.sharedPolicy,
        seedPerturbation: opts.seedPerturbation,
      },
      sharedVariables: Object.fromEntries(lockedSharedMap),
      keyframes: deduped,
      segments,
      stats: {
        keyframeCount: deduped.length,
        segmentCount: segments.length,
        solveCount,
        maxPointError,
        maxVarError,
        maxResidualError,
        maxDepthReached,
        allWithinTolerance,
        aborted,
        warnings,
        durationMs: Date.now() - t0Ms,
      },
    };
  }

  return {
    get done() {
      return done;
    },
    step,
    finalize,
  };
}

/**
 * Synchronously refine a parametric path between scenarios until every segment
 * is linearly interpolable within tolerance.
 */
export function refinePath(sketch, pathSpec, reg = defaultRegistry, options = {}) {
  const session = createRefinementSession(sketch, pathSpec, reg, options);
  while (!session.done) session.step();
  return session.finalize();
}

/**
 * Asynchronous / chunked path refinement that yields to the event loop every
 * `chunkMs` (default 12 ms) so browser UIs stay responsive.
 */
export async function refinePathAsync(sketch, pathSpec, reg = defaultRegistry, options = {}) {
  const chunkMs = options.chunkMs ?? 12;
  const session = createRefinementSession(sketch, pathSpec, reg, options);
  while (!session.done) {
    const start = Date.now();
    while (!session.done && Date.now() - start < chunkMs) {
      session.step();
    }
    if (!session.done) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  return session.finalize();
}

/**
 * Sample a refined PathResult at global parameter `u` in [0, 1] in O(log N)
 * time using binary search + space-native linear interpolation.
 */
export function samplePath(pathResult, u, spaceOrRegistry = defaultRegistry) {
  if (!pathResult || !Array.isArray(pathResult.keyframes) || pathResult.keyframes.length === 0) {
    throw new TypeError('samplePath requires a PathResult with at least one keyframe');
  }
  const space =
    typeof spaceOrRegistry?.interpolate === 'function'
      ? spaceOrRegistry
      : spaceOrRegistry.getSpace(pathResult.space);

  const kfs = pathResult.keyframes;
  const clampedU = Math.max(0, Math.min(1, Number(u) || 0));

  if (kfs.length === 1 || clampedU <= kfs[0].u) {
    return {
      u: clampedU,
      leg: kfs[0].leg,
      t: kfs[0].t,
      points: Object.fromEntries(Object.entries(kfs[0].points).map(([k, v]) => [k, v.slice()])),
      variables: { ...kfs[0].variables },
      segmentIndex: 0,
      segmentStatus: pathResult.segments?.[0]?.status ?? 'ok',
    };
  }
  const last = kfs[kfs.length - 1];
  if (clampedU >= last.u) {
    const segIdx = Math.max(0, (pathResult.segments?.length ?? 1) - 1);
    return {
      u: clampedU,
      leg: last.leg,
      t: last.t,
      points: Object.fromEntries(Object.entries(last.points).map(([k, v]) => [k, v.slice()])),
      variables: { ...last.variables },
      segmentIndex: segIdx,
      segmentStatus: pathResult.segments?.[segIdx]?.status ?? 'ok',
    };
  }

  // Binary search for largest i with kfs[i].u <= clampedU
  let lo = 0;
  let hi = kfs.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (kfs[mid].u <= clampedU) lo = mid;
    else hi = mid;
  }

  const kfA = kfs[lo];
  const kfB = kfs[lo + 1];
  const span = kfB.u - kfA.u;
  const alpha = span > EPS_U ? (clampedU - kfA.u) / span : 0;
  const state = interpolateState(kfA, kfB, alpha, space);

  const K = Math.max(
    1,
    pathResult.closed ? pathResult.scenarios.length : pathResult.scenarios.length - 1
  );
  const scaled = clampedU * K;
  const leg = Math.min(K - 1, Math.floor(scaled));
  const t = scaled - leg;

  const seg = pathResult.segments?.[lo] ?? null;
  return {
    u: clampedU,
    leg,
    t,
    points: state.points,
    variables: state.variables,
    segmentIndex: lo,
    segmentStatus: seg?.status ?? 'ok',
  };
}

/**
 * Write a sampled path state into `sketch`'s `solved` point coordinates and
 * variable values (matching `problem.apply`).
 */
export function applyPathSample(sketch, sample) {
  if (!sketch || !sample) return sketch;
  for (const p of sketch.points) {
    if (sample.points?.[p.id]) p.solved = sample.points[p.id].slice();
  }
  for (const v of sketch.variables) {
    if (!v.locked && v.id in (sample.variables ?? {})) {
      v.solved = sample.variables[v.id];
    }
  }
  return sketch;
}

/** Canonical edge key for a directed pair of scenarios. */
export function edgeKey(fromId, toId) {
  return `${fromId}->${toId}`;
}

/** Look up an edge `(fromId, toId)` in a ScenarioGraphResult (supporting reverse traversal). */
export function getScenarioEdge(graph, fromId, toId) {
  if (!graph || !graph.edges) return null;
  const fwd = graph.edges[edgeKey(fromId, toId)];
  if (fwd) return { edge: fwd, reversed: false, key: edgeKey(fromId, toId) };
  const rev = graph.edges[edgeKey(toId, fromId)];
  if (rev) return { edge: rev, reversed: true, key: edgeKey(toId, fromId) };
  return null;
}

function buildScenarioGraphResult(sketch, scenarioIds, edgesMap, t0Ms, options, aborted) {
  const nodes = {};
  const adjacency = Object.fromEntries(scenarioIds.map((id) => [id, []]));
  const validAdjacency = Object.fromEntries(scenarioIds.map((id) => [id, []]));
  const warnings = [];
  let totalKeyframes = 0;
  let totalSolves = 0;
  let maxPointError = 0;
  let maxVarError = 0;
  let maxResidualError = 0;
  let allWithinTolerance = !aborted;
  let validEdgeCount = 0;

  for (const [key, edge] of Object.entries(edgesMap)) {
    const [a, b] = edge.scenarios;
    if (!nodes[a] && edge.keyframes[0]) nodes[a] = edge.keyframes[0];
    if (!nodes[b] && edge.keyframes.length) nodes[b] = edge.keyframes[edge.keyframes.length - 1];

    if (!adjacency[a].includes(b)) adjacency[a].push(b);
    if (!adjacency[b].includes(a)) adjacency[b].push(a);

    const isValid = !(edge.segments ?? []).some(
      (s) => s.status === 'infeasible' || s.status === 'discontinuity' || s.status === 'aborted'
    );
    edge.valid = isValid;
    if (isValid) {
      validEdgeCount++;
      if (!validAdjacency[a].includes(b)) validAdjacency[a].push(b);
      if (!validAdjacency[b].includes(a)) validAdjacency[b].push(a);
    }

    totalKeyframes += edge.stats?.keyframeCount ?? 0;
    totalSolves += edge.stats?.solveCount ?? 0;
    if ((edge.stats?.maxPointError ?? 0) > maxPointError) maxPointError = edge.stats.maxPointError;
    if ((edge.stats?.maxVarError ?? 0) > maxVarError) maxVarError = edge.stats.maxVarError;
    if ((edge.stats?.maxResidualError ?? 0) > maxResidualError)
      maxResidualError = edge.stats.maxResidualError;
    if (!edge.stats?.allWithinTolerance) allWithinTolerance = false;
    for (const w of edge.stats?.warnings ?? []) warnings.push(`[${key}] ${w}`);
  }

  return {
    kind: 'graph',
    scenarios: scenarioIds.slice(),
    space: sketch.space,
    options,
    nodes,
    edges: edgesMap,
    adjacency,
    validAdjacency,
    stats: {
      nodeCount: scenarioIds.length,
      edgeCount: Object.keys(edgesMap).length,
      validEdgeCount,
      totalKeyframes,
      totalSolves,
      maxPointError,
      maxVarError,
      maxResidualError,
      allWithinTolerance,
      aborted,
      warnings,
      durationMs: Date.now() - t0Ms,
    },
  };
}

function resolveGraphScenarioIds(sketch, scenarioIds) {
  const list =
    Array.isArray(scenarioIds) && scenarioIds.length
      ? scenarioIds
      : (sketch.scenarios ?? []).map((s) => s.id);
  const unique = [...new Set(list)];
  if (unique.length < 2) {
    throw new Error('Scenario graph requires at least 2 distinct scenarios');
  }
  for (const id of unique) resolveScenarioRef(sketch, id);
  return unique;
}

/**
 * Synchronously refine all pairwise transitions between the given scenarios
 * (complete state graph) so any pair `(A, B)` can be linearly mixed within tolerance.
 */
export function refineScenarioGraph(
  sketch,
  scenarioIds = null,
  reg = defaultRegistry,
  options = {}
) {
  const t0Ms = Date.now();
  const ids = resolveGraphScenarioIds(sketch, scenarioIds);
  const pairs = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]]);
  }

  const edges = {};
  let aborted = false;
  for (let idx = 0; idx < pairs.length; idx++) {
    if (options.signal?.aborted) {
      aborted = true;
      break;
    }
    const [a, b] = pairs[idx];
    const edge = refinePath(sketch, { scenarios: [a, b], closed: false }, reg, options);
    edges[edgeKey(a, b)] = edge;
    if (edge.stats?.aborted) {
      aborted = true;
      break;
    }
  }
  return buildScenarioGraphResult(sketch, ids, edges, t0Ms, options, aborted);
}

/**
 * Asynchronously refine all pairwise transitions between the given scenarios,
 * yielding cleanly between chunks so browser UIs remain responsive.
 */
export async function refineScenarioGraphAsync(
  sketch,
  scenarioIds = null,
  reg = defaultRegistry,
  options = {}
) {
  const t0Ms = Date.now();
  const ids = resolveGraphScenarioIds(sketch, scenarioIds);
  const pairs = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]]);
  }

  const edges = {};
  let aborted = false;
  let totalSolves = 0;
  let totalKeyframes = 0;

  for (let idx = 0; idx < pairs.length; idx++) {
    if (options.signal?.aborted) {
      aborted = true;
      break;
    }
    const [a, b] = pairs[idx];
    const edge = await refinePathAsync(sketch, { scenarios: [a, b], closed: false }, reg, {
      ...options,
      onProgress: (p) => {
        if (typeof options.onProgress === 'function') {
          options.onProgress({
            edgeIndex: idx,
            totalEdges: pairs.length,
            from: a,
            to: b,
            keyframeCount: totalKeyframes + p.keyframeCount,
            solveCount: totalSolves + p.solveCount,
          });
        }
      },
    });
    edges[edgeKey(a, b)] = edge;
    totalSolves += edge.stats?.solveCount ?? 0;
    totalKeyframes += edge.stats?.keyframeCount ?? 0;
    if (edge.stats?.aborted) {
      aborted = true;
      break;
    }
  }
  return buildScenarioGraphResult(sketch, ids, edges, t0Ms, options, aborted);
}

/**
 * Linearly mix any pair of scenarios `(fromId, toId)` in a refined ScenarioGraphResult
 * at mixing factor `t` in [0, 1] using O(log N) piecewise-linear sampling.
 */
export function sampleScenarioPair(graph, fromId, toId, t, spaceOrRegistry = defaultRegistry) {
  if (!graph || graph.kind !== 'graph') {
    throw new TypeError('sampleScenarioPair requires a ScenarioGraphResult');
  }
  const clampedT = Math.max(0, Math.min(1, Number(t) || 0));
  if (fromId === toId) {
    const node = graph.nodes?.[fromId];
    if (!node) throw new Error(`Unknown scenario '${fromId}' in scenario graph`);
    return {
      from: fromId,
      to: toId,
      u: clampedT,
      t: clampedT,
      points: Object.fromEntries(Object.entries(node.points).map(([k, v]) => [k, v.slice()])),
      variables: { ...node.variables },
      segmentIndex: 0,
      segmentStatus: 'ok',
    };
  }
  const found = getScenarioEdge(graph, fromId, toId);
  if (!found) {
    throw new Error(`No refined transition between '${fromId}' and '${toId}'`);
  }
  const u = found.reversed ? 1 - clampedT : clampedT;
  const sample = samplePath(found.edge, u, spaceOrRegistry);
  return {
    ...sample,
    from: fromId,
    to: toId,
    t: clampedT,
    reversed: found.reversed,
    edgeKey: found.key,
  };
}

/**
 * Choose the next random target scenario from `currentId` along valid edges of
 * a ScenarioGraphResult, avoiding immediate backtracking to `prevId` when possible.
 */
export function chooseNextWalkTarget(graph, currentId, prevId = null, rng = Math.random) {
  if (!graph || graph.kind !== 'graph') return null;
  const validNeighbors = graph.validAdjacency?.[currentId] ?? [];
  const allNeighbors = graph.adjacency?.[currentId] ?? [];
  const pool = validNeighbors.length > 0 ? validNeighbors : allNeighbors;
  if (pool.length === 0) return null;
  const preferred = prevId != null && pool.length > 1 ? pool.filter((id) => id !== prevId) : pool;
  const idx = Math.floor(rng() * preferred.length);
  return preferred[Math.min(preferred.length - 1, Math.max(0, idx))];
}
