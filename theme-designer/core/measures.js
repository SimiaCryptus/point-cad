// Built-in constraint kinds. `measure(coords, space)` receives the
// coordinate arrays of the constrained points (in constraint order) and the
// active space; it never touches coordinates directly.
import { registry as defaultRegistry } from './registry.js';

/**
 * Built-in distance constraint kind.
 * Measures geodesic distance between two points in the given space.
 */
export const distanceKind = {
  id: 'distance',
  arity: { points: 2 },
  spaces: '*',
  unit: 'length',
  syntax: 'distance <A> <B>',
  description: 'Geodesic distance between two points',
  measure(coords, space) {
    if (!space || typeof space.distance !== 'function') {
      const err = new TypeError(
        'Invalid space: active space must provide a distance(p1, p2) method.'
      );
      console.error('[measures:distanceKind] Invalid space parameter:', space);
      throw err;
    }

    if (!Array.isArray(coords) || coords.length < 2 || coords[0] == null || coords[1] == null) {
      const err = new Error(
        `distanceKind requires coordinate arrays for 2 points, but received: ${coords ? coords.length : 'non-array'}`
      );
      console.error('[measures:distanceKind] Invalid coords array:', coords);
      throw err;
    }

    try {
      const d = space.distance(coords[0], coords[1]);
      if (typeof d !== 'number' || Number.isNaN(d) || !Number.isFinite(d)) {
        console.warn('[measures:distanceKind] Non-finite distance calculated:', {
          coords,
          space,
          result: d,
        });
      }
      return d;
    } catch (e) {
      console.error('[measures:distanceKind] Exception while computing distance:', e);
      throw e;
    }
  },
};

/**
 * Built-in angle constraint kind.
 * Measures interior angle at middle point B of triplet A, B, C in the given space.
 */
export const angleKind = {
  id: 'angle',
  arity: { points: 3 },
  spaces: '*',
  unit: 'angle',
  syntax: 'angle <A> <B> <C>',
  description: 'Interior angle at the middle point B of the triplet A B C',
  measure(coords, space) {
    if (!space || typeof space.angle !== 'function') {
      const err = new TypeError(
        'Invalid space: active space must provide an angle(p1, p2, p3) method.'
      );
      console.error('[measures:angleKind] Invalid space parameter:', space);
      throw err;
    }

    if (
      !Array.isArray(coords) ||
      coords.length < 3 ||
      coords[0] == null ||
      coords[1] == null ||
      coords[2] == null
    ) {
      const err = new Error(
        `angleKind requires coordinate arrays for 3 points, but received: ${coords ? coords.length : 'non-array'}`
      );
      console.error('[measures:angleKind] Invalid coords array:', coords);
      throw err;
    }

    try {
      const theta = space.angle(coords[0], coords[1], coords[2]);
      if (typeof theta !== 'number' || Number.isNaN(theta) || !Number.isFinite(theta)) {
        console.warn('[measures:angleKind] Non-finite angle calculated:', {
          coords,
          space,
          result: theta,
        });
      }
      return theta;
    } catch (e) {
      console.error('[measures:angleKind] Exception while computing angle:', e);
      throw e;
    }
  },
};

/**
 * Built-in compound linear-combination constraint kind (`expr`).
 * Evaluates sum_k(coeff_k * measure_k(subCoords)) across any registered scalar
 * measures — e.g. routed multi-segment tendons `distance A B + distance B C = L`,
 * pulley ratios `2 * distance A B + distance B C = L`, or differential lengths
 * `distance A B - distance C D = 0`.
 */
export const exprKind = {
  id: 'expr',
  arity: { points: '1+' },
  spaces: '*',
  unit: 'none',
  params: [{ name: 'terms' }],
  syntax: '<coeff>*<measure> <points…> (+|-) <coeff>*<measure> <points…>',
  description: 'Linear combination of scalar measures (e.g. routed tendon length sum)',
  measure(coords, space, params, constraint) {
    const terms = params?.terms;
    if (!Array.isArray(terms) || terms.length === 0) {
      console.error('[measures:exprKind] Missing or empty params.terms:', params);
      throw new Error('expr constraint requires a non-empty params.terms array');
    }
    let total = 0;
    for (const term of terms) {
      const kind =
        defaultRegistry.hasConstraintKind(term.type)
          ? defaultRegistry.getConstraintKind(term.type)
          : getConstraintKind(term.type);
      if (!kind) {
        console.error(`[measures:exprKind] Unknown sub-measure '${term.type}'`);
        throw new Error(`Unknown sub-measure '${term.type}' in compound expression`);
      }
      const subCoords = term.indices.map((idx) => coords[idx]);
      let val = kind.measure(subCoords, space, term.params ?? {}, constraint);
      if (Array.isArray(val)) val = Math.hypot(...val);
      total += (term.coeff ?? 1) * val;
    }
    return total;
  },
  glyph({ g, coords, constraint, evaluation, viewport, frame, svgEl, cls }) {
    const terms = constraint?.params?.terms;
    if (!Array.isArray(terms) || terms.length === 0) return;
    const distTerms = [];
    for (const term of terms) {
      const subCoords = term.indices.map((idx) => coords[idx]).filter(Boolean);
      if (term.type === 'distance' && subCoords.length === 2) {
        distTerms.push({ term, a: subCoords[0], b: subCoords[1] });
      } else if (term.type === 'angle' && subCoords.length === 3) {
        viewport.drawAngle(g, frame, subCoords, '', cls);
      }
    }
    const midIdx = Math.floor(distTerms.length / 2);
    distTerms.forEach((dt, i) => {
      const seg = viewport.segment(dt.a, dt.b, frame);
      if (!seg) return;
      g.append(
        svgEl('line', {
          x1: seg[0].x,
          y1: seg[0].y,
          x2: seg[1].x,
          y2: seg[1].y,
          class: `pc-glyph pc-tendon ${cls}`,
        })
      );
      if (i === midIdx && evaluation?.measure != null) {
        const mx = (seg[0].x + seg[1].x) / 2;
        const my = (seg[0].y + seg[1].y) / 2 - 6;
        const val =
          typeof evaluation.measure === 'number'
            ? String(Math.round(evaluation.measure * 100) / 100)
            : '';
        if (val) {
          g.append(svgEl('text', { x: mx, y: my, class: `pc-glyph-label ${cls}` }, val));
        }
      }
    });
  },
};

export const builtinConstraintKinds = [distanceKind, angleKind, exprKind];

const constraintKindRegistry = new Map(builtinConstraintKinds.map((kind) => [kind.id, kind]));

/**
 * Retrieves a constraint kind definition by identifier.
 * @param {string} id - The constraint kind id.
 * @returns {object|undefined} The constraint kind definition or undefined if not found.
 */
export function getConstraintKind(id) {
  if (typeof id !== 'string') {
    console.warn('[measures:getConstraintKind] Expected string id, received:', id);
    return undefined;
  }
  return constraintKindRegistry.get(id);
}

/**
 * Registers a new constraint kind definition or overrides an existing one.
 * @param {object} kind - Constraint kind definition.
 */
export function registerConstraintKind(kind) {
  if (!kind || typeof kind.id !== 'string' || typeof kind.measure !== 'function') {
    const err = new TypeError(
      'Constraint kind must be an object with string "id" and "measure(coords, space)" method.'
    );
    console.error('[measures:registerConstraintKind] Invalid kind definition:', kind);
    throw err;
  }
  if (constraintKindRegistry.has(kind.id)) {
    console.warn(
      `[measures:registerConstraintKind] Overriding existing constraint kind "${kind.id}".`
    );
  }
  constraintKindRegistry.set(kind.id, kind);
}
