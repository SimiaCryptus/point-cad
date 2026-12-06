import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  registry,
  buildProblem,
  gaussNewtonSolver,
  euclidean3,
  validateSketch,
  findPoint,
  refinePath,
  samplePath,
} from '../core/index.js';
import { parse, emit } from '../lang/index.js';

describe('compound measure expressions (expr)', () => {
  it('solves dist A B + dist B C == 120 (routed string / ellipse locus)', () => {
    const src = `
      space euclidean3
      units mm deg
      point A at (-40, 0, 0) fixed
      point C at (40, 0, 0)  fixed
      point Z at (-40, 0, 100) fixed
      point B at (0, 30, 0)
      angle Z A B = 90
      dist A B + dist B C == 120
      distance A B = distance B C
      solver gauss-newton iterations 200 tolerance 1e-7 frame none
    `;
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
    assert.equal(validateSketch(parsed.sketch, registry).length, 0);

    const prob = buildProblem(parsed.sketch, registry);
    const res = gaussNewtonSolver.solve(prob, { maxIterations: 200, tolerance: 1e-7 });
    assert.equal(res.converged, true);

    const idOf = (name) => findPoint(parsed.sketch, name).id;
    const sol = prob.solutionFor(res.x, 0);
    const dAB = euclidean3.distance(sol.points[idOf('A')], sol.points[idOf('B')]);
    const dBC = euclidean3.distance(sol.points[idOf('B')], sol.points[idOf('C')]);
    assert.ok(Math.abs(dAB + dBC - 120) < 1e-5, `sum=${dAB + dBC}`);
    assert.ok(Math.abs(dAB - dBC) < 1e-5, `diff=${dAB - dBC}`);
    // B should sit at (0, sqrt(60^2 - 40^2), 0) = (0, 44.72136, 0)
    assert.ok(Math.abs(sol.points[idOf('B')][1] - Math.sqrt(60 * 60 - 40 * 40)) < 1e-4);
  });

  it('supports scaled pulley ratios (2 * distance A B - distance B C = 0) and round-trips through emit', () => {
    const src = `
      space euclidean3
      units mm deg
      point A at (0, 0, 0) fixed
      point C at (90, 0, 0) fixed
      point Z at (0, 0, 100) fixed
      point Y at (0, 100, 0) fixed
      point B at (25, 0, 0)
      angle Z A B = 90
      angle Y A B = 90
      2 * distance A B - distance B C = 0
      solver gauss-newton iterations 200 tolerance 1e-7 frame none
    `;
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));

    const emitted = emit(parsed.sketch, { registry });
    assert.ok(emitted.includes('2 * distance A B - distance B C = 0'), emitted);

    const reparsed = parse(emitted, { registry });
    assert.equal(reparsed.ok, true, JSON.stringify(reparsed.errors));

    const prob = buildProblem(reparsed.sketch, registry);
    const res = gaussNewtonSolver.solve(prob, { maxIterations: 200, tolerance: 1e-7 });
    assert.equal(res.converged, true);
    const bId = findPoint(reparsed.sketch, 'B').id;
    const sol = prob.solutionFor(res.x, 0);
    // 2 * x = 90 - x => x = 30
    assert.ok(Math.abs(sol.points[bId][0] - 30) < 1e-4, `B.x=${sol.points[bId][0]}`);
  });

  it('supports routed tendon variable targets across scenarios with adaptive path refinement', () => {
    const src = `
      space euclidean3
      units mm deg
      var ropeLen = 110 locked
      point A at (-40, 0, 0) fixed
      point C at (40, 0, 0)  fixed
      point Z at (-40, 0, 100) fixed
      point B at (0, 35, 0)
      angle Z A B = 90
      distance A B + distance B C = ropeLen
      distance A B - distance B C = 0
      scenario tight {
        var ropeLen = 92
      }
      scenario slack {
        var ropeLen = 150
      }
      path pull tight -> slack closed tolerance 0.2
      solver gauss-newton iterations 200 tolerance 1e-7 frame none
    `;
    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));

    const pathRes = refinePath(parsed.sketch, 'pull', registry);
    assert.equal(pathRes.stats.allWithinTolerance, true);
    assert.ok(pathRes.stats.keyframeCount > 3, 'nonlinear height curve should refine');

    // Verify at u = 0.25 (midpoint of tight -> slack, ropeLen = 121)
    const idOf = (name) => findPoint(parsed.sketch, name).id;
    const sample = samplePath(pathRes, 0.25, registry);
    const total =
      euclidean3.distance(sample.points[idOf('A')], sample.points[idOf('B')]) +
      euclidean3.distance(sample.points[idOf('B')], sample.points[idOf('C')]);
    assert.ok(Math.abs(total - 121) < 0.35, `interpolated rope length=${total}`);
  });
});
