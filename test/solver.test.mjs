import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  registry,
  buildProblem,
  gaussNewtonSolver,
  solveLinear,
  matrixRank,
  euclidean3,
  validateSketch,
  findPoint,
  toJSON,
  fromJSON,
} from '../theme-designer/core/index.js';
import { parse, emit } from '../theme-designer/lang/index.js';

describe('core linear algebra & solver', () => {
  it('solveLinear solves a 3x3 linear system accurately', () => {
    const A = new Float64Array([
      2, 1, -1,
      -3, -1, 2,
      -2, 1, 2,
    ]);
    const b = new Float64Array([8, -11, -3]);
    const x = solveLinear(A, b, 3);
    assert.ok(x !== null);
    assert.ok(Math.abs(x[0] - 2) < 1e-10);
    assert.ok(Math.abs(x[1] - 3) < 1e-10);
    assert.ok(Math.abs(x[2] - -1) < 1e-10);
  });

  it('solveLinear returns null for singular matrices', () => {
    const A = new Float64Array([1, 2, 2, 4]);
    const b = new Float64Array([3, 6]);
    assert.equal(solveLinear(A, b, 2), null);
  });

  it('matrixRank identifies rank-deficient matrices', () => {
    const J = new Float64Array([
      1, 2, 3,
      2, 4, 6,
      0, 1, 1,
    ]);
    assert.equal(matrixRank(J, 3, 3), 2);
  });

  it('solves a 3-4-5 right triangle with distance and angle constraints', () => {
    const src = `
      space euclidean3
      units mm deg
      point A at (0, 0, 0) fixed
      point B at (30, 0, 0) fixed
      point C at (15, 35, 0)
      distance A C = 40
      distance B C = 50
      angle B A C = 90
      solver gauss-newton iterations 200 tolerance 1e-7 frame none
    `;
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
    assert.equal(validateSketch(parsed.sketch, registry).length, 0);

    const prob = buildProblem(parsed.sketch, registry);
    const res = gaussNewtonSolver.solve(prob, { maxIterations: 200, tolerance: 1e-7 });
    assert.equal(res.converged, true);
    assert.ok(res.residualNorm < 1e-5);

    const idOf = (name) => findPoint(parsed.sketch, name).id;
    const sol = prob.solutionFor(res.x, 0);
    const dAC = euclidean3.distance(sol.points[idOf('A')], sol.points[idOf('C')]);
    const dBC = euclidean3.distance(sol.points[idOf('B')], sol.points[idOf('C')]);
    assert.ok(Math.abs(dAC - 40) < 1e-4, `dAC=${dAC}`);
    assert.ok(Math.abs(dBC - 50) < 1e-4, `dBC=${dBC}`);
  });

  it('enforces inequality constraints (distance >= target)', () => {
    const src = `
      space euclidean3
      units mm deg
      point A at (0, 0, 0) fixed
      point B at (5, 0, 0)
      distance A B >= 20
      solver gauss-newton iterations 200 tolerance 1e-7 frame none
    `;
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));

    const prob = buildProblem(parsed.sketch, registry);
    const res = gaussNewtonSolver.solve(prob, { maxIterations: 200, tolerance: 1e-7 });
    assert.equal(res.converged, true);

    const sol = prob.solutionFor(res.x, 0);
    const dAB = euclidean3.distance(
      sol.points[findPoint(parsed.sketch, 'A').id],
      sol.points[findPoint(parsed.sketch, 'B').id]
    );
    assert.ok(dAB >= 19.999, `dAB=${dAB}`);
  });

  it('round-trips sketches through JSON and PCS emit', () => {
    const src = `
      space euclidean3
      units mm deg
      var edge = 50 locked
      point A at (0, 0, 0) fixed
      point B at (50, 0, 0)
      distance A B = edge
    `;
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true);

    const json = toJSON(parsed.sketch);
    const restored = fromJSON(json);
    assert.equal(restored.points.length, 2);
    assert.equal(restored.constraints.length, 1);

    const emitted = emit(restored, { registry });
    const reparsed = parse(emitted, { registry });
    assert.equal(reparsed.ok, true, JSON.stringify(reparsed.errors));
    assert.equal(reparsed.sketch.points.length, 2);
  });

  it('solveAsync matches synchronous solve, reports progress, and supports AbortSignal', async () => {
    const src = `
      space euclidean3
      units mm deg
      point A at (0, 0, 0) fixed
      point B at (30, 0, 0) fixed
      point C at (15, 35, 0)
      distance A C = 40
      distance B C = 50
      angle B A C = 90
      solver gauss-newton iterations 200 tolerance 1e-7 frame none
    `;
    const parsedSync = parse(src, { registry });
    const parsedAsync = parse(src, { registry });
    const probSync = buildProblem(parsedSync.sketch, registry);
    const probAsync = buildProblem(parsedAsync.sketch, registry);

    const syncRes = gaussNewtonSolver.solve(probSync, { maxIterations: 200, tolerance: 1e-7 });
    const progressEvents = [];
    const asyncRes = await gaussNewtonSolver.solveAsync(probAsync, {
      maxIterations: 200,
      tolerance: 1e-7,
      yieldIntervalMs: 0,
      onProgress: (p) => progressEvents.push(p),
    });

    assert.equal(asyncRes.converged, true);
    assert.equal(asyncRes.iterations, syncRes.iterations);
    assert.ok(Math.abs(asyncRes.residualNorm - syncRes.residualNorm) < 1e-12);
    assert.ok(progressEvents.length >= 2);
    assert.equal(progressEvents[0].iteration, 0);
    assert.equal(progressEvents[progressEvents.length - 1].iteration, asyncRes.iterations);

    const ctrl = new AbortController();
    ctrl.abort();
    await assert.rejects(
      () => gaussNewtonSolver.solveAsync(probAsync, { signal: ctrl.signal }),
      (err) => err?.name === 'AbortError'
    );
  });
});
