// Sketch document: schemas, creation, lookup and editing helpers.
import { arityText } from './registry.js';

export const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const TARGET_KINDS = ['value', 'variable', 'minimize', 'maximize', 'atLeast', 'atMost'];

export function cloneDeep(v) {
  try {
    return typeof structuredClone === 'function'
      ? structuredClone(v)
      : JSON.parse(JSON.stringify(v));
  } catch (err) {
    console.error('[model] cloneDeep failed to clone value:', err);
    throw err;
  }
}

export function defaultView() {
  return {
    camera: {
      position: [300, 250, 400],
      target: [50, 40, 20],
      up: [0, 0, 1],
      projection: 'perspective',
      fov: 45,
    },
    grid: 'xy',
    showSeeds: true,
    showLabels: true,
    showAxes: true,
  };
}

export function defaultSolverSettings() {
  return {
    method: 'gauss-newton',
    maxIterations: 200,
    tolerance: 1e-6,
    objectiveScale: 0.001,
    frame: 'auto',
  };
}

/** Build a normalized sketch document from a partial one. */
export function createSketch(partial = {}) {
  const src = cloneDeep(partial ?? {});
  const view = defaultView();
  const sketch = {
    version: 1,
    space: src.space ?? 'euclidean3',
    units: { length: 'mm', angle: 'deg', ...(src.units ?? {}) },
    variables: [],
    points: [],
    constraints: [],
    entities: Array.isArray(src.entities) ? src.entities : [],
    macros: Array.isArray(src.macros) ? src.macros : [],
    macroCalls: Array.isArray(src.macroCalls) ? src.macroCalls : [],
    scenarios: Array.isArray(src.scenarios)
      ? src.scenarios.map((s) => ({
          id: s.id,
          points: { ...(s.points ?? {}) },
          variables: { ...(s.variables ?? {}) },
        }))
      : [],
    paths: Array.isArray(src.paths) ? src.paths.map((p) => normalizePathRecord(p)) : [],
    extensions: src.extensions && typeof src.extensions === 'object' ? src.extensions : {}, // free-form settings bag for extensions
    solver: { ...defaultSolverSettings(), ...(src.solver ?? {}) },
    view: { ...view, ...(src.view ?? {}), camera: { ...view.camera, ...(src.view?.camera ?? {}) } },
  };
  for (const v of src.variables ?? []) addVariable(sketch, v);
  for (const p of src.points ?? []) addPoint(sketch, p);
  for (const c of src.constraints ?? []) addConstraint(sketch, c);
  return sketch;
}

export function cloneSketch(sketch) {
  return cloneDeep(sketch);
}

// ---- ids & lookup -----------------------------------------------------

function takenNames(sketch) {
  const taken = new Set();
  for (const v of sketch.variables) {
    taken.add(v.id);
    taken.add(v.name);
  }
  for (const p of sketch.points) {
    taken.add(p.id);
    taken.add(p.label);
  }
  for (const c of sketch.constraints) taken.add(c.id);
  for (const e of sketch.entities) taken.add(e.id);
  for (const m of sketch.macroCalls) taken.add(m.id);
  for (const s of sketch.scenarios ?? []) taken.add(s.id);
  for (const p of sketch.paths ?? []) taken.add(p.id);
  return taken;
}

export function nextId(sketch, prefix) {
  const taken = takenNames(sketch);
  let n = 1;
  while (taken.has(prefix + n)) n++;
  return prefix + n;
}

export function uniqueName(sketch, base) {
  const taken = takenNames(sketch);
  if (!taken.has(base)) return base;
  let n = 1;
  while (taken.has(base + n)) n++;
  return base + n;
}

export function findPoint(sketch, ref) {
  return (
    sketch.points.find((p) => p.id === ref) ?? sketch.points.find((p) => p.label === ref) ?? null
  );
}

export function findVariable(sketch, ref) {
  return (
    sketch.variables.find((v) => v.id === ref) ??
    sketch.variables.find((v) => v.name === ref) ??
    null
  );
}

export function findConstraint(sketch, ref) {
  return sketch.constraints.find((c) => c.id === ref) ?? null;
}

export function findMacroCall(sketch, ref) {
  return sketch.macroCalls.find((m) => m.id === ref) ?? null;
}

export function findScenario(sketch, ref) {
  return (sketch.scenarios ?? []).find((s) => s.id === ref) ?? null;
}

export function findPath(sketch, ref) {
  return (sketch.paths ?? []).find((p) => p.id === ref) ?? null;
}

export function pointPosition(point) {
  if (!point) {
    console.warn('[model] pointPosition called with null or undefined point');
    return null;
  }
  return point.solved ?? point.seed;
}

export function sameCoords(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-12) return false;
  return true;
}

// ---- editing ----------------------------------------------------------

export function addVariable(sketch, spec = {}) {
  const id = spec.id ?? nextId(sketch, 'V');
  if (sketch.variables.some((v) => v.id === id)) {
    console.error(`[model] addVariable: Duplicate variable id '${id}'`);
    throw new Error(`Duplicate variable id '${id}'`);
  }
  const v = {
    id,
    name: spec.name ?? id,
    value: Number.isFinite(spec.value) ? spec.value : 0,
    unit: spec.unit,
    locked: spec.locked ?? false,
  };
  if (spec.solved != null) v.solved = spec.solved;
  if (spec.macro) v.macro = spec.macro;
  if (spec.shared) v.shared = true; // one unknown across all scenarios
  sketch.variables.push(v);
  return v;
}

export function addPoint(sketch, spec = {}) {
  const id = spec.id ?? nextId(sketch, 'P');
  if (sketch.points.some((p) => p.id === id)) {
    console.error(`[model] addPoint: Duplicate point id '${id}'`);
    throw new Error(`Duplicate point id '${id}'`);
  }
  const p = {
    id,
    label: spec.label ?? id,
    seed: Array.isArray(spec.seed) ? spec.seed.map(Number) : [0, 0, 0],
    fixed: spec.fixed ?? false,
  };
  if (Array.isArray(spec.solved)) p.solved = spec.solved.slice();
  if (spec.macro) p.macro = spec.macro;
  if (spec.role) p.role = spec.role; // registry point role (extension-defined preset)
  if (spec.export === false) p.export = false; // exported unless explicitly hidden
  sketch.points.push(p);
  return p;
}

export function addConstraint(sketch, spec = {}) {
  if (typeof spec.type !== 'string') {
    console.error('[model] addConstraint: Constraint needs a type', spec);
    throw new Error('Constraint needs a type');
  }
  if (!Array.isArray(spec.points)) {
    console.error(`[model] addConstraint: Constraint '${spec.type}' needs a points array`, spec);
    throw new Error(`Constraint '${spec.type}' needs a points array`);
  }
  const id = spec.id ?? nextId(sketch, 'C');
  if (sketch.constraints.some((c) => c.id === id)) {
    console.error(`[model] addConstraint: Duplicate constraint id '${id}'`);
    throw new Error(`Duplicate constraint id '${id}'`);
  }
  const c = {
    id,
    type: spec.type,
    points: spec.points.slice(),
    target: spec.target ? { ...spec.target } : { kind: 'value', value: 0 },
    weight: Number.isFinite(spec.weight) ? spec.weight : 1,
    enabled: spec.enabled ?? true,
  };
  if (spec.note) c.note = spec.note;
  if (spec.macro) c.macro = spec.macro;
  if (spec.params && Object.keys(spec.params).length) c.params = { ...spec.params };
  sketch.constraints.push(c);
  return c;
}

/** Stable structural identity of a constraint (type + ordered points). */
export function constraintKey(c) {
  if (!c || !c.type || !Array.isArray(c.points)) {
    console.warn('[model] constraintKey: Invalid constraint object', c);
    return '';
  }
  return `${c.type}|${c.points.join(',')}`;
}

/**
 * Remove a point, variable, constraint, macro instance or scenario by
 * id/label/name.
 * Removing a point cascades to its constraints; removing a variable freezes
 * dependent targets to its current value. Returns the removed record or null.
 */
export function removeEntity(sketch, ref) {
  const p = findPoint(sketch, ref);
  if (p) {
    sketch.points = sketch.points.filter((x) => x !== p);
    sketch.constraints = sketch.constraints.filter((c) => !c.points.includes(p.id));
    for (const s of sketch.scenarios ?? []) {
      delete s.points?.[p.id];
      delete s.points?.[p.label];
    }
    return { kind: 'point', item: p };
  }
  const v = findVariable(sketch, ref);
  if (v) {
    for (const c of sketch.constraints) {
      if (c.target?.ref !== v.id) continue;
      c.target = { kind: c.target.kind === 'variable' ? 'value' : c.target.kind, value: v.value };
    }
    sketch.variables = sketch.variables.filter((x) => x !== v);
    for (const s of sketch.scenarios ?? []) {
      delete s.variables?.[v.id];
      delete s.variables?.[v.name];
    }
    return { kind: 'variable', item: v };
  }
  const c = findConstraint(sketch, ref);
  if (c) {
    sketch.constraints = sketch.constraints.filter((x) => x !== c);
    return { kind: 'constraint', item: c };
  }
  const m = findMacroCall(sketch, ref);
  if (m) {
    sketch.macroCalls = sketch.macroCalls.filter((x) => x !== m);
    sketch.points = sketch.points.filter((x) => x.macro !== m.id);
    sketch.variables = sketch.variables.filter((x) => x.macro !== m.id);
    sketch.constraints = sketch.constraints.filter((x) => x.macro !== m.id);
    return { kind: 'macroCall', item: m };
  }
  const s = findScenario(sketch, ref);
  if (s) {
    sketch.scenarios = sketch.scenarios.filter((x) => x !== s);
    sketch.paths = (sketch.paths ?? []).filter(
      (p) => !Array.isArray(p.scenarios) || !p.scenarios.includes(s.id)
    );
    return { kind: 'scenario', item: s };
  }
  const pathRec = findPath(sketch, ref);
  if (pathRec) {
    sketch.paths = sketch.paths.filter((x) => x !== pathRec);
    return { kind: 'path', item: pathRec };
  }
  console.warn(`[model] removeEntity: Entity not found for reference '${ref}'`);
  return null;
}

// ---- scenarios --------------------------------------------------------
/**
 * Define (or replace) a scenario: a named set of overrides on point
 * positions (`points[idOrLabel] = coords`) and variable values
 * (`variables[idOrName] = number`) that a stacked solve applies per block.
 */
export function defineScenario(sketch, spec = {}) {
  if (typeof spec.id !== 'string' || !spec.id) {
    console.error('[model] defineScenario: Scenario needs a valid non-empty string id', spec);
    throw new Error('Scenario needs an id');
  }
  const record = {
    id: spec.id,
    points: { ...(spec.points ?? {}) },
    variables: { ...(spec.variables ?? {}) },
  };
  if (!Array.isArray(sketch.scenarios)) sketch.scenarios = [];
  const i = sketch.scenarios.findIndex((s) => s.id === spec.id);
  if (i >= 0) sketch.scenarios[i] = record;
  else sketch.scenarios.push(record);
  return record;
}

// ---- paths ------------------------------------------------------------
function normalizePathRecord(spec = {}) {
  const record = {
    id: spec.id,
    scenarios: Array.isArray(spec.scenarios) ? spec.scenarios.slice() : [],
  };
  if (spec.closed) record.closed = true;
  if (spec.tolerance != null && Number.isFinite(Number(spec.tolerance)))
    record.tolerance = Number(spec.tolerance);
  if (spec.variableTolerance != null && Number.isFinite(Number(spec.variableTolerance)))
    record.variableTolerance = Number(spec.variableTolerance);
  if (spec.residualTolerance != null && Number.isFinite(Number(spec.residualTolerance)))
    record.residualTolerance = Number(spec.residualTolerance);
  if (spec.maxDepth != null && Number.isFinite(Number(spec.maxDepth)))
    record.maxDepth = Math.floor(Number(spec.maxDepth));
  if (spec.maxKeyframes != null && Number.isFinite(Number(spec.maxKeyframes)))
    record.maxKeyframes = Math.floor(Number(spec.maxKeyframes));
  if (spec.sharedPolicy) record.sharedPolicy = spec.sharedPolicy;
  return record;
}

/**
 * Define (or replace) a named parametric interpolation path connecting two or
 * more scenarios.
 */
export function definePath(sketch, spec = {}) {
  if (typeof spec.id !== 'string' || !spec.id) {
    console.error('[model] definePath: Path needs a valid non-empty string id', spec);
    throw new Error('Path needs an id');
  }
  if (!Array.isArray(spec.scenarios) || spec.scenarios.length < 2) {
    console.error('[model] definePath: Path needs at least 2 scenarios', spec);
    throw new Error('Path needs at least 2 scenarios');
  }
  const record = normalizePathRecord(spec);
  if (!Array.isArray(sketch.paths)) sketch.paths = [];
  const i = sketch.paths.findIndex((p) => p.id === spec.id);
  if (i >= 0) sketch.paths[i] = record;
  else sketch.paths.push(record);
  return record;
}

/** Clone a sketch with a scenario's overrides written into seeds and values. */
export function applyScenario(sketch, scenario) {
  const out = cloneSketch(sketch);
  const s = typeof scenario === 'string' ? findScenario(out, scenario) : scenario;
  if (!s) {
    console.error(`[model] applyScenario: Unknown scenario '${scenario}'`);
    throw new Error(`Unknown scenario '${scenario}'`);
  }
  for (const [ref, coords] of Object.entries(s.points ?? {})) {
    const p = findPoint(out, ref);
    if (p) {
      p.seed = coords.map(Number);
      delete p.solved;
    } else {
      console.warn(
        `[model] applyScenario: Point '${ref}' referenced in scenario '${s.id}' not found`
      );
    }
  }
  for (const [ref, value] of Object.entries(s.variables ?? {})) {
    const v = findVariable(out, ref);
    if (v) {
      v.value = Number(value);
      delete v.solved;
    } else {
      console.warn(
        `[model] applyScenario: Variable '${ref}' referenced in scenario '${s.id}' not found`
      );
    }
  }
  return out;
}

export function setVariable(sketch, ref, value) {
  const v = findVariable(sketch, ref);
  if (!v) {
    console.error(`[model] setVariable: Unknown variable '${ref}'`);
    throw new Error(`Unknown variable '${ref}'`);
  }
  v.value = Number(value);
  delete v.solved;
  return v;
}

export function movePoint(sketch, ref, seed) {
  const p = findPoint(sketch, ref);
  if (!p) {
    console.error(`[model] movePoint: Unknown point '${ref}'`);
    throw new Error(`Unknown point '${ref}'`);
  }
  if (!Array.isArray(seed)) {
    console.error(`[model] movePoint: Expected array for seed, received:`, seed);
    throw new Error(`Invalid seed for point '${ref}': expected array`);
  }
  p.seed = seed.map(Number);
  delete p.solved;
  return p;
}

/** Discard the solution; points fall back to their seeds. */
export function resetSolution(sketch) {
  if (!sketch || !Array.isArray(sketch.points) || !Array.isArray(sketch.variables)) {
    console.warn('[model] resetSolution: Invalid sketch object provided', sketch);
    return sketch;
  }
  for (const p of sketch.points) delete p.solved;
  for (const v of sketch.variables) delete v.solved;
  return sketch;
}

/** Copy solved positions / values into seeds / values. */
export function adoptSolution(sketch) {
  if (!sketch || !Array.isArray(sketch.points) || !Array.isArray(sketch.variables)) {
    console.warn('[model] adoptSolution: Invalid sketch object provided', sketch);
    return sketch;
  }
  for (const p of sketch.points) {
    if (p.solved) p.seed = p.solved.slice();
    delete p.solved;
  }
  for (const v of sketch.variables) {
    if (v.solved != null) v.value = v.solved;
    delete v.solved;
  }
  return sketch;
}

// ---- validation -------------------------------------------------------

export function validateSketch(sketch, registry) {
  const errors = [];
  if (!registry) {
    console.error('[model] validateSketch: registry is required for validation');
    throw new Error('Registry is required for sketch validation');
  }
  if (!sketch) {
    console.error('[model] validateSketch: sketch document is required');
    throw new Error('Sketch document is required for validation');
  }
  const err = (path, message) => errors.push({ path, message });
  if (!registry.hasSpace(sketch.space)) err('space', `Unknown space '${sketch.space}'`);
  const dim = registry.hasSpace(sketch.space) ? registry.getSpace(sketch.space).dim : null;

  const ids = new Set();
  const dup = (id, path) => {
    if (ids.has(id)) err(path, `Duplicate id '${id}'`);
    ids.add(id);
  };
  sketch.variables.forEach((v, i) => {
    dup(v.id, `variables[${i}]`);
    if (!Number.isFinite(v.value)) err(`variables[${i}].value`, 'Value must be a finite number');
  });
  sketch.points.forEach((p, i) => {
    dup(p.id, `points[${i}]`);
    if (!Array.isArray(p.seed) || (dim && p.seed.length !== dim))
      err(`points[${i}].seed`, `Seed must have ${dim} coordinates`);
    else if (p.seed.some((x) => !Number.isFinite(x)))
      err(`points[${i}].seed`, 'Seed coordinates must be finite');
  });
  sketch.constraints.forEach((c, i) => {
    dup(c.id, `constraints[${i}]`);
    if (!registry.hasConstraintKind(c.type))
      return err(`constraints[${i}].type`, `Unknown constraint kind '${c.type}'`);
    const kind = registry.getConstraintKind(c.type);
    if (!registry.kindSupportsSpace(kind, sketch.space))
      err(`constraints[${i}].type`, `'${c.type}' is not available in space '${sketch.space}'`);
    if (!registry.kindAccepts(kind, c.points.length))
      err(`constraints[${i}].points`, `'${c.type}' needs ${arityText(kind)} points`);
    for (const id of c.points)
      if (!sketch.points.some((p) => p.id === id))
        err(`constraints[${i}].points`, `Unknown point '${id}'`);
    for (const prm of kind.params ?? []) {
      if (c.params?.[prm.name] === undefined)
        err(`constraints[${i}].params`, `'${c.type}' needs parameter '${prm.name}'`);
      else if (Array.isArray(prm.values) && !prm.values.includes(c.params[prm.name]))
        err(`constraints[${i}].params`, `'${prm.name}' must be one of ${prm.values.join(', ')}`);
    }
    if (c.type === 'expr') {
      const terms = c.params?.terms;
      if (!Array.isArray(terms) || terms.length === 0) {
        err(`constraints[${i}].params.terms`, 'Compound expr constraint needs at least 1 term');
      } else {
        terms.forEach((term, ti) => {
          if (!registry.hasConstraintKind(term.type)) {
            err(`constraints[${i}].params.terms[${ti}]`, `Unknown measure kind '${term.type}'`);
          }
          if (
            !Array.isArray(term.indices) ||
            term.indices.some((idx) => idx < 0 || idx >= c.points.length)
          ) {
            err(`constraints[${i}].params.terms[${ti}]`, 'Invalid point index in expr term');
          }
        });
      }
    }
    const t = c.target ?? kind.defaultTarget ?? { kind: 'value', value: 0 };
    if (!TARGET_KINDS.includes(t.kind))
      err(`constraints[${i}].target`, `Unknown target kind '${t.kind}'`);
    if ((t.kind === 'variable' || t.ref != null) && !sketch.variables.some((v) => v.id === t.ref))
      err(`constraints[${i}].target`, `Unknown variable '${t.ref}'`);
  });
  (sketch.scenarios ?? []).forEach((s, i) => {
    if (typeof s.id !== 'string' || !IDENT_RE.test(s.id))
      err(`scenarios[${i}].id`, 'Scenario id must be an identifier');
    for (const [ref, coords] of Object.entries(s.points ?? {})) {
      if (!findPoint(sketch, ref)) err(`scenarios[${i}].points`, `Unknown point '${ref}'`);
      if (!Array.isArray(coords) || (dim && coords.length !== dim))
        err(`scenarios[${i}].points.${ref}`, `Override must have ${dim} coordinates`);
    }
    for (const [ref, value] of Object.entries(s.variables ?? {})) {
      if (!findVariable(sketch, ref)) err(`scenarios[${i}].variables`, `Unknown variable '${ref}'`);
      if (!Number.isFinite(Number(value)))
        err(`scenarios[${i}].variables.${ref}`, 'Value must be a finite number');
    }
  });
  (sketch.paths ?? []).forEach((pathRec, i) => {
    if (typeof pathRec.id !== 'string' || !IDENT_RE.test(pathRec.id))
      err(`paths[${i}].id`, 'Path id must be an identifier');
    if (!Array.isArray(pathRec.scenarios) || pathRec.scenarios.length < 2)
      err(`paths[${i}].scenarios`, 'Path must reference at least 2 scenarios');
    else {
      for (const sid of pathRec.scenarios) {
        if (!findScenario(sketch, sid)) err(`paths[${i}].scenarios`, `Unknown scenario '${sid}'`);
      }
    }
    if (pathRec.tolerance != null && !(Number(pathRec.tolerance) > 0))
      err(`paths[${i}].tolerance`, 'Path tolerance must be a positive number');
    if (pathRec.variableTolerance != null && !(Number(pathRec.variableTolerance) > 0))
      err(`paths[${i}].variableTolerance`, 'Path variableTolerance must be a positive number');
    if (pathRec.residualTolerance != null && !(Number(pathRec.residualTolerance) > 0))
      err(`paths[${i}].residualTolerance`, 'Path residualTolerance must be a positive number');
    if (pathRec.maxDepth != null && !(Number(pathRec.maxDepth) >= 1))
      err(`paths[${i}].maxDepth`, 'Path maxDepth must be >= 1');
    if (pathRec.maxKeyframes != null && !(Number(pathRec.maxKeyframes) >= 2))
      err(`paths[${i}].maxKeyframes`, 'Path maxKeyframes must be >= 2');
    if (
      pathRec.sharedPolicy != null &&
      !['lock', 'interpolate', 'free'].includes(pathRec.sharedPolicy)
    )
      err(`paths[${i}].sharedPolicy`, "Path sharedPolicy must be 'lock', 'interpolate', or 'free'");
  });
  if (errors.length > 0) {
    console.warn(`[model] validateSketch found ${errors.length} validation error(s):`, errors);
  }
  return errors;
}

// ---- built-in entity kind ---------------------------------------------

export const pointEntityKind = {
  id: 'point',
  schema: { id: 'string', label: 'string', seed: 'number[dim]', fixed: 'boolean' },
  unknowns(entity, space) {
    return entity.fixed
      ? []
      : Array.from({ length: space.dim }, (_, k) => ({ entity: entity.id, index: k }));
  },
};
