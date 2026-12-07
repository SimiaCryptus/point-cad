import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  registry,
  createSketch,
  addPoint,
  addVariable,
  addConstraint,
  defineScenario,
  definePath,
  findPoint,
  validateSketch,
  euclidean3,
  interpolateState,
  perturbInterpolatedState,
  refinePath,
  refinePathAsync,
  refineScenarioGraph,
  refineScenarioGraphAsync,
  samplePath,
  sampleScenarioPair,
  chooseNextWalkTarget,
  evaluateConstraints,
} from '../core/index.js';
import { parse, emit } from '../lang/index.js';
import '../extensions/theme/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESIGNER_DIR = path.resolve(__dirname, '..');

describe('euclidean3.procrustesAlign', () => {
  it('recovers exact 90-degree rotation around Z without reflection', () => {
    const ref = [
      [1, 0, 0],
      [0, 2, 0],
      [0, 0, 3],
      [-1, 1, 0.5],
    ];
    // Rotate ref by -90 deg around Z and translate by (10, -5, 2)
    const moved = ref.map(([x, y, z]) => [y + 10, -x - 5, z + 2]);
    const aligned = euclidean3.procrustesAlign(moved, ref);
    for (let i = 0; i < ref.length; i++) {
      assert.ok(
        euclidean3.distance(aligned[i], ref[i]) < 1e-9,
        `point ${i} mismatch: ${aligned[i]} vs ${ref[i]}`
      );
    }
  });
});

describe('refinePath — core interpolation engine', () => {
  it('terminates with exactly 2 keyframes on a strictly linear path', () => {
    const sketch = createSketch({
      space: 'euclidean3',
      solver: { frame: 'none', tolerance: 1e-8 },
    });
    const A = addPoint(sketch, { id: 'A', seed: [0, 0, 0], fixed: true });
    const B = addPoint(sketch, { id: 'B', seed: [10, 0, 0], fixed: true });
    const M = addPoint(sketch, { id: 'M', seed: [5, 0, 0], fixed: false });
    // Pin M to midpoint of A and B on the X axis
    const dHalf = addVariable(sketch, { id: 'dHalf', name: 'dHalf', value: 5, locked: true });
    const Z = addPoint(sketch, { id: 'Z', seed: [0, 0, 10], fixed: true });
    const Y = addPoint(sketch, { id: 'Y', seed: [0, 10, 0], fixed: true });
    addConstraint(sketch, { type: 'distance', points: [A.id, M.id], target: { kind: 'variable', ref: dHalf.id } });
    addConstraint(sketch, { type: 'distance', points: [B.id, M.id], target: { kind: 'variable', ref: dHalf.id } });
    addConstraint(sketch, { type: 'angle', points: [Z.id, A.id, M.id], target: { kind: 'value', value: 90 } });
    addConstraint(sketch, { type: 'angle', points: [Y.id, A.id, M.id], target: { kind: 'value', value: 90 } });

    defineScenario(sketch, { id: 's0', points: { B: [10, 0, 0] }, variables: { dHalf: 5 } });
    defineScenario(sketch, { id: 's1', points: { B: [30, 0, 0] }, variables: { dHalf: 15 } });

    const result = refinePath(sketch, ['s0', 's1'], registry, { tolerance: 1e-4 });
    assert.equal(result.stats.keyframeCount, 2);
    assert.equal(result.stats.allWithinTolerance, true);
    assert.ok(result.stats.maxPointError < 1e-6);

    const mid = samplePath(result, 0.5, registry);
    assert.ok(Math.abs(mid.points.M[0] - 10) < 1e-5);
  });

  it('refines an analytic circular arc within tolerance everywhere', () => {
    const R = 100;
    const sketch = createSketch({
      space: 'euclidean3',
      solver: { frame: 'none', tolerance: 1e-8 },
    });
    const O = addPoint(sketch, { id: 'O', seed: [0, 0, 0], fixed: true });
    const X = addPoint(sketch, { id: 'X', seed: [100, 0, 0], fixed: true });
    const Z = addPoint(sketch, { id: 'Z', seed: [0, 0, 100], fixed: true });
    const P = addPoint(sketch, { id: 'P', seed: [98, 17, 0], fixed: false });
    const theta = addVariable(sketch, { id: 'theta', name: 'theta', value: 10, locked: true });

    addConstraint(sketch, { type: 'distance', points: [O.id, P.id], target: { kind: 'value', value: R } });
    addConstraint(sketch, { type: 'angle', points: [X.id, O.id, P.id], target: { kind: 'variable', ref: theta.id } });
    addConstraint(sketch, { type: 'angle', points: [Z.id, O.id, P.id], target: { kind: 'value', value: 90 } });

    defineScenario(sketch, { id: 'a10', variables: { theta: 10 } });
    defineScenario(sketch, { id: 'a80', variables: { theta: 80 } });

    const tol = 0.25;
    const coarse = refinePath(sketch, ['a10', 'a80'], registry, { tolerance: tol });
    const fine = refinePath(sketch, ['a10', 'a80'], registry, { tolerance: tol / 4 });

    assert.equal(coarse.stats.allWithinTolerance, true);
    assert.ok(coarse.stats.keyframeCount > 2, 'curved arc must subdivide');
    assert.ok(fine.stats.keyframeCount > coarse.stats.keyframeCount, 'tighter tolerance needs more keyframes');

    // Verify dense samples against exact analytic circle
    for (let i = 0; i <= 100; i++) {
      const u = i / 100;
      const sample = samplePath(coarse, u, registry);
      const deg = 10 + 70 * u;
      const rad = (deg * Math.PI) / 180;
      const exact = [R * Math.cos(rad), R * Math.sin(rad), 0];
      const err = euclidean3.distance(sample.points.P, exact);
      assert.ok(err <= tol * 1.15, `at u=${u}, err=${err} exceeded tol=${tol}`);
    }
  });

  it('refines four-bar.pcad linkage across crank0 -> crank60 -> crank120', () => {
    const src = fs.readFileSync(path.join(DESIGNER_DIR, 'samples/four-bar.pcad'), 'utf8');
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true);

    const tol = 0.2;
    const result = refinePath(parsed.sketch, ['crank0', 'crank60', 'crank120'], registry, {
      tolerance: tol,
      residualTolerance: 0.25,
    });

    assert.equal(result.stats.allWithinTolerance, true);
    assert.ok(result.stats.keyframeCount >= 4);
    assert.ok(result.stats.maxPointError <= tol);

    // Sample 50 intermediate states and verify rocker link length O4-B == 80
    for (let i = 0; i <= 50; i++) {
      const u = i / 50;
      const s = samplePath(result, u, registry);
      const rockerLen = euclidean3.distance(s.points.O4, s.points.B);
      assert.ok(
        Math.abs(rockerLen - 80) <= 0.35,
        `rocker length drift at u=${u}: ${rockerLen}`
      );
      // Verify branch continuity: B stays in +Y half-plane
      assert.ok(s.points.B[1] > 0, `rocker pin flipped branch at u=${u}: y=${s.points.B[1]}`);
    }
  });

  it('refines theme.tcad OKLab dark -> light transition', () => {
    const src = fs.readFileSync(path.join(DESIGNER_DIR, 'theme.tcad'), 'utf8');
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true);

    const result = refinePath(parsed.sketch, ['dark', 'light'], registry, {
      tolerance: 0.05,
      maxKeyframes: 32,
      maxDepth: 3,
    });

    assert.ok(result.stats.keyframeCount > 2, 'nonlinear dark->light transition should refine');
    // Endpoints should match dark and light themes
    const canvasId = findPoint(parsed.sketch, 'canvas').id;
    const first = samplePath(result, 0, registry);
    const last = samplePath(result, 1, registry);
    assert.ok(first.points[canvasId][0] < 0.3, 'dark canvas should have low L');
    assert.ok(last.points[canvasId][0] > 0.8, 'light canvas should have high L');

    // Midpoint sample should produce valid finite OKLab coordinates for all points
    const mid = samplePath(result, 0.5, registry);
    for (const [id, coords] of Object.entries(mid.points)) {
      assert.equal(coords.length, 3, `point ${id} should have 3 coords`);
      assert.ok(coords.every(Number.isFinite), `point ${id} coords must be finite`);
    }
  });

  it('prevents rigid-body sign flips on unanchored frame: auto sketches via Procrustes alignment', () => {
    const sketch = createSketch({
      space: 'euclidean3',
      solver: { frame: 'auto', tolerance: 1e-7 },
    });
    // Rectangle whose width transitions across height (crossing isotropic square!)
    const A = addPoint(sketch, { id: 'A', seed: [0, 0, 0] });
    const B = addPoint(sketch, { id: 'B', seed: [20, 0, 0] });
    const C = addPoint(sketch, { id: 'C', seed: [20, 10, 0] });
    const D = addPoint(sketch, { id: 'D', seed: [0, 10, 0] });
    const w = addVariable(sketch, { id: 'w', name: 'w', value: 20, locked: true });
    const h = addVariable(sketch, { id: 'h', name: 'h', value: 10, locked: true });

    addConstraint(sketch, { type: 'distance', points: [A.id, B.id], target: { kind: 'variable', ref: w.id } });
    addConstraint(sketch, { type: 'distance', points: [C.id, D.id], target: { kind: 'variable', ref: w.id } });
    addConstraint(sketch, { type: 'distance', points: [B.id, C.id], target: { kind: 'variable', ref: h.id } });
    addConstraint(sketch, { type: 'distance', points: [D.id, A.id], target: { kind: 'variable', ref: h.id } });
    addConstraint(sketch, { type: 'angle', points: [D.id, A.id, B.id], target: { kind: 'value', value: 90 } });
    addConstraint(sketch, { type: 'angle', points: [A.id, B.id, C.id], target: { kind: 'value', value: 90 } });

    // Wide rectangle -> tall rectangle (crosses 15x15 square at t=0.5!)
    defineScenario(sketch, { id: 'wide', variables: { w: 20, h: 10 } });
    defineScenario(sketch, { id: 'tall', variables: { w: 10, h: 20 } });

    const result = refinePath(sketch, ['wide', 'tall'], registry, { tolerance: 0.05 });
    assert.equal(result.stats.allWithinTolerance, true);
    // Without Procrustes, alignFrame rotates 90 deg at t=0.5 and explodes keyframes;
    // with Procrustes, the transition is completely linear -> 2 keyframes!
    assert.ok(
      result.stats.keyframeCount <= 4,
      `expected smooth low keyframe count, got ${result.stats.keyframeCount}`
    );
  });

  it('detects infeasible intermediate regions without infinite loops', () => {
    const sketch = createSketch({
      space: 'euclidean3',
      solver: { frame: 'none', tolerance: 1e-6, maxIterations: 80 },
    });
    const A = addPoint(sketch, { id: 'A', seed: [0, 0, 0], fixed: true });
    const B = addPoint(sketch, { id: 'B', seed: [10, 0, 0], fixed: true });
    const C = addPoint(sketch, { id: 'C', seed: [5, 5, 0], fixed: false });
    const r = addVariable(sketch, { id: 'r', name: 'r', value: 8, locked: true });
    addConstraint(sketch, { type: 'distance', points: [A.id, C.id], target: { kind: 'variable', ref: r.id } });
    addConstraint(sketch, { type: 'distance', points: [B.id, C.id], target: { kind: 'variable', ref: r.id } });

    // Endpoints are feasible (B at 10, r=8 -> 2*8 > 10), but r=2 at B=10 is infeasible
    defineScenario(sketch, { id: 'ok1', variables: { r: 8 } });
    defineScenario(sketch, { id: 'bad', variables: { r: 2 } });

    const result = refinePath(sketch, ['ok1', 'bad'], registry, {
      tolerance: 0.1,
      maxDepth: 5,
      maxKeyframes: 32,
    });
    assert.equal(result.stats.allWithinTolerance, false);
    assert.ok(result.segments.some((s) => s.status === 'infeasible' || s.status === 'depth-limited'));
  });

  it('respects maxKeyframes budget and supports async refinement + AbortSignal', async () => {
    const src = fs.readFileSync(path.join(DESIGNER_DIR, 'samples/four-bar.pcad'), 'utf8');
    const parsed = parse(src, { registry });

    const budgeted = refinePath(parsed.sketch, ['crank0', 'crank60', 'crank120'], registry, {
      tolerance: 1e-4,
      maxKeyframes: 5,
    });
    assert.ok(budgeted.stats.keyframeCount <= 5);
    assert.equal(budgeted.stats.allWithinTolerance, false);

    let progressCalls = 0;
    const asyncRes = await refinePathAsync(
      parsed.sketch,
      ['crank0', 'crank60', 'crank120'],
      registry,
      {
        tolerance: 0.5,
        onProgress: () => {
          progressCalls++;
        },
      }
    );
    assert.equal(asyncRes.stats.allWithinTolerance, true);
    assert.ok(progressCalls > 0);

    const ac = new AbortController();
    ac.abort();
    const abortedRes = await refinePathAsync(
      parsed.sketch,
      ['crank0', 'crank60', 'crank120'],
      registry,
      { tolerance: 1e-4, signal: ac.signal }
    );
    assert.equal(abortedRes.stats.aborted, true);
  });

  it('validates sketch.paths via definePath and validateSketch', () => {
    const sketch = createSketch({ space: 'euclidean3' });
    addPoint(sketch, { id: 'A', seed: [0, 0, 0], fixed: true });
    defineScenario(sketch, { id: 's0', points: { A: [0, 0, 0] } });
    defineScenario(sketch, { id: 's1', points: { A: [10, 0, 0] } });
    definePath(sketch, { id: 'p1', scenarios: ['s0', 's1'], tolerance: 0.1 });

    assert.equal(validateSketch(sketch, registry).length, 0);

    // Invalid scenario ref should fail validation
    definePath(sketch, { id: 'p2', scenarios: ['s0', 'missing'], tolerance: 0.1 });
    const errs = validateSketch(sketch, registry);
    assert.ok(errs.some((e) => e.path.includes('paths[1].scenarios')));
  });

  it('round-trips path statements through PCS parse and emit and refines by path id', () => {
    const src = fs.readFileSync(path.join(DESIGNER_DIR, 'samples/four-bar.pcad'), 'utf8') +
      '\npath stroke crank0 -> crank60 -> crank120 tolerance 0.25 residual-tolerance 0.3 max-depth 8 max-keyframes 64 shared lock\n' +
      'path cycle crank0 -> crank60 -> crank120 closed tolerance 0.5\n';

    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
    assert.equal(parsed.sketch.paths.length, 2);
    assert.deepEqual(parsed.sketch.paths[0].scenarios, ['crank0', 'crank60', 'crank120']);
    assert.equal(parsed.sketch.paths[0].tolerance, 0.25);
    assert.equal(parsed.sketch.paths[0].residualTolerance, 0.3);
    assert.equal(parsed.sketch.paths[0].maxDepth, 8);
    assert.equal(parsed.sketch.paths[0].maxKeyframes, 64);
    assert.equal(parsed.sketch.paths[0].sharedPolicy, 'lock');
    assert.equal(parsed.sketch.paths[1].closed, true);

    const emitted = emit(parsed.sketch, { registry });
    assert.ok(emitted.includes('path stroke crank0 -> crank60 -> crank120'));
    assert.ok(emitted.includes('path cycle crank0 -> crank60 -> crank120 closed'));

    const reparsed = parse(emitted, { registry });
    assert.equal(reparsed.ok, true, JSON.stringify(reparsed.errors));
    assert.deepEqual(reparsed.sketch.paths, parsed.sketch.paths);

    // Refine directly by path id!
    const res = refinePath(reparsed.sketch, 'stroke', registry);
    assert.equal(res.id, 'stroke');
    assert.equal(res.stats.allWithinTolerance, true);
    assert.ok(res.stats.maxPointError <= 0.25);
  });

  it('closes the end -> start transition loop seamlessly when closed: true', () => {
    const src = fs.readFileSync(path.join(DESIGNER_DIR, 'samples/four-bar.pcad'), 'utf8');
    const parsed = parse(src, { registry });

    const res = refinePath(
      parsed.sketch,
      { scenarios: ['crank0', 'crank60', 'crank120'], closed: true },
      registry,
      { tolerance: 0.25 }
    );
    assert.equal(res.closed, true);
    assert.equal(res.stats.allWithinTolerance, true);

    const start = samplePath(res, 0, registry);
    const end = samplePath(res, 1, registry);
    assert.ok(
      euclidean3.distance(start.points.B, end.points.B) < 1e-4,
      'closed loop must return to start state at u=1'
    );

    // Verify return leg (leg 2: crank120 -> crank0, u in [2/3, 1]) keeps rocker length == 80
    const retMid = samplePath(res, 5 / 6, registry);
    assert.equal(retMid.leg, 2);
    const rockerLen = euclidean3.distance(retMid.points.O4, retMid.points.B);
    assert.ok(Math.abs(rockerLen - 80) <= 0.35, `return leg rocker length drift: ${rockerLen}`);
  });

  it('refines all pairwise transitions, supports symmetric pair mixing, and walks valid state grid', async () => {
    const src = fs.readFileSync(path.join(DESIGNER_DIR, 'samples/four-bar.pcad'), 'utf8');
    const parsed = parse(src, { registry });

    const graph = await refineScenarioGraphAsync(parsed.sketch, null, registry, {
      tolerance: 0.25,
    });
    assert.equal(graph.kind, 'graph');
    assert.equal(graph.stats.nodeCount, 3);
    assert.equal(graph.stats.edgeCount, 3); // C(3, 2) = 3 pairs
    assert.equal(graph.stats.validEdgeCount, 3);
    assert.equal(graph.stats.allWithinTolerance, true);

    // Symmetric forward & reverse linear mixing on non-adjacent pair (crank0 <-> crank120)
    const fwd = sampleScenarioPair(graph, 'crank0', 'crank120', 0.3, registry);
    const rev = sampleScenarioPair(graph, 'crank120', 'crank0', 0.7, registry);
    assert.ok(euclidean3.distance(fwd.points.B, rev.points.B) < 1e-9);
    assert.ok(Math.abs(euclidean3.distance(fwd.points.O4, fwd.points.B) - 80) <= 0.35);

    // Self-mix returns exact node state
    const selfMix = sampleScenarioPair(graph, 'crank60', 'crank60', 0.5, registry);
    assert.ok(euclidean3.distance(selfMix.points.B, graph.nodes.crank60.points.B) < 1e-12);

    // Random walk avoids immediate backtracking when degree >= 2
    const next = chooseNextWalkTarget(graph, 'crank60', 'crank0', () => 0.42);
    assert.equal(next, 'crank120');
  });

  it('perturbInterpolatedState scales proportionally to interval distance and vanishes for stationary points', () => {
    const sketch = createSketch({ space: 'euclidean3' });
    addPoint(sketch, { id: 'F', seed: [0, 0, 0], fixed: true });
    addPoint(sketch, { id: 'S', seed: [3, 4, 5], fixed: false });
    addPoint(sketch, { id: 'M', seed: [10, 0, 0], fixed: false });

    const stateA = { points: { F: [0, 0, 0], S: [3, 4, 5], M: [10, 0, 0] }, variables: {} };
    const stateB = { points: { F: [5, 0, 0], S: [3, 4, 5], M: [-10, 0, 0] }, variables: {} };
    const mid = interpolateState(stateA, stateB, 0.5, euclidean3);

    const scale = 1e-3;
    const p1 = perturbInterpolatedState(mid, stateA, stateB, sketch, euclidean3, scale);
    const p2 = perturbInterpolatedState(mid, stateA, stateB, sketch, euclidean3, scale);

    // Deterministic
    assert.deepEqual(p1.points.M, p2.points.M);
    // Fixed and stationary points are unperturbed
    assert.deepEqual(p1.points.F, mid.points.F);
    assert.deepEqual(p1.points.S, mid.points.S);
    // Moving point perturbation magnitude equals scale * distance(M_A, M_B) = 0.001 * 20 = 0.02
    const delta = euclidean3.distance(p1.points.M, mid.points.M);
    assert.ok(Math.abs(delta - scale * 20) < 1e-12, `expected ${scale * 20}, got ${delta}`);

    // Halving interval distance halves the perturbation
    const stateBHalf = { points: { F: [5, 0, 0], S: [3, 4, 5], M: [0, 0, 0] }, variables: {} };
    const midHalf = interpolateState(stateA, stateBHalf, 0.5, euclidean3);
    const pHalf = perturbInterpolatedState(midHalf, stateA, stateBHalf, sketch, euclidean3, scale);
    const deltaHalf = euclidean3.distance(pHalf.points.M, midHalf.points.M);
    assert.ok(Math.abs(deltaHalf - scale * 10) < 1e-12, `expected ${scale * 10}, got ${deltaHalf}`);

    // scale = 0 disables perturbation
    const pZero = perturbInterpolatedState(mid, stateA, stateB, sketch, euclidean3, 0);
    assert.deepEqual(pZero.points.M, mid.points.M);
  });

  it('breaks symmetric constraint-violating midpoints so antipodal paths stay on the manifold', () => {
    const sketch = createSketch({
      space: 'euclidean3',
      solver: { frame: 'none', tolerance: 1e-8 },
    });
    const O = addPoint(sketch, { id: 'O', seed: [0, 0, 0], fixed: true });
    const X = addPoint(sketch, { id: 'X', seed: [10, 0, 0], fixed: true });
    const Z = addPoint(sketch, { id: 'Z', seed: [0, 0, 10], fixed: true });
    const P = addPoint(sketch, { id: 'P', seed: [10, 0.1, 0], fixed: false });
    const theta = addVariable(sketch, { id: 'theta', name: 'theta', value: 0, locked: true });
    addConstraint(sketch, { type: 'distance', points: [O.id, P.id], target: { kind: 'value', value: 10 } });
    addConstraint(sketch, { type: 'angle', points: [X.id, O.id, P.id], target: { kind: 'variable', ref: theta.id } });
    addConstraint(sketch, { type: 'angle', points: [Z.id, O.id, P.id], target: { kind: 'value', value: 90 } });

    // Antipodal 0° -> 180° endpoints whose linear midpoint lands squarely on the singular origin [0, 0, 0]
    defineScenario(sketch, { id: 'a0', points: { P: [10, 0, 0] }, variables: { theta: 0 } });
    defineScenario(sketch, { id: 'a180', points: { P: [-10, 0, 0] }, variables: { theta: 180 } });

    const unperturbed = refinePath(sketch, ['a0', 'a180'], registry, {
      tolerance: 0.1,
      seedPerturbation: 0,
    });
    assert.equal(unperturbed.stats.allWithinTolerance, false);

    const result = refinePath(sketch, ['a0', 'a180'], registry, {
      tolerance: 0.1,
    });
    assert.equal(result.stats.allWithinTolerance, true);
    assert.ok(result.stats.keyframeCount > 2, 'antipodal path must arc around origin');
    assert.equal(result.stats.warnings.length, 0);
    for (const kf of result.keyframes) {
      const r = euclidean3.distance(kf.points.O, kf.points.P);
      assert.ok(Math.abs(r - 10) < 1e-4, `keyframe at u=${kf.u} drifted off circle: r=${r}`);
    }
    const mid = samplePath(result, 0.5, registry);
    assert.ok(Math.abs(euclidean3.distance(mid.points.O, mid.points.P) - 10) < 1e-4);
    assert.ok(Math.abs(mid.points.P[0]) < 1e-4 && Math.abs(Math.abs(mid.points.P[1]) - 10) < 1e-4);
  });
});
