// Default solver: damped Gauss-Newton / Levenberg-Marquardt with numerical
// Jacobians. Dense linear algebra, no dependencies.
import { statusFor } from './problem.js';

const sq = (v) => {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  return s;
};

function jacobian(problem, x) {
  const n = x.length;
  const m = problem.m;
  const J = new Float64Array(m * n);
  const xp = Float64Array.from(x);
  for (let j = 0; j < n; j++) {
    const h = 1e-6 * Math.max(1, Math.abs(x[j]));
    xp[j] = x[j] + h;
    const rp = problem.residuals(xp);
    xp[j] = x[j] - h;
    const rm = problem.residuals(xp);
    xp[j] = x[j];
    for (let i = 0; i < m; i++) J[i * n + j] = (rp[i] - rm[i]) / (2 * h);
  }
  return J;
}

function normalEquations(J, r, m, n) {
  const JtJ = new Float64Array(n * n);
  const Jtr = new Float64Array(n);
  for (let i = 0; i < m; i++) {
    const row = i * n;
    for (let a = 0; a < n; a++) {
      const ja = J[row + a];
      if (ja === 0) continue;
      Jtr[a] += ja * r[i];
      for (let b = a; b < n; b++) JtJ[a * n + b] += ja * J[row + b];
    }
  }
  for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) JtJ[a * n + b] = JtJ[b * n + a];
  return { JtJ, Jtr };
}

/** Solve A x = b (A: n×n row-major) by Gaussian elimination with pivoting. */
export function solveLinear(A, b, n) {
  const M = Float64Array.from(A);
  const v = Float64Array.from(b);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(M[r * n + col]) > Math.abs(M[piv * n + col])) piv = r;
    const pv = M[piv * n + col];
    if (Math.abs(pv) < 1e-14) return null;
    if (piv !== col) {
      for (let k = 0; k < n; k++) {
        const t = M[col * n + k];
        M[col * n + k] = M[piv * n + k];
        M[piv * n + k] = t;
      }
      const t = v[col];
      v[col] = v[piv];
      v[piv] = t;
    }
    for (let r = col + 1; r < n; r++) {
      const f = M[r * n + col] / pv;
      if (f === 0) continue;
      for (let k = col; k < n; k++) M[r * n + k] -= f * M[col * n + k];
      v[r] -= f * v[col];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = v[r];
    for (let k = r + 1; k < n; k++) s -= M[r * n + k] * x[k];
    x[r] = s / M[r * n + r];
  }
  return x;
}

/** Numerical rank of an m×n row-major matrix. */
export function matrixRank(J, m, n) {
  if (m === 0 || n === 0) return 0;
  const M = Float64Array.from(J);
  let maxAbs = 0;
  for (let i = 0; i < M.length; i++) maxAbs = Math.max(maxAbs, Math.abs(M[i]));
  if (maxAbs === 0) return 0;
  const tol = 1e-7 * maxAbs;
  let rank = 0;
  let row = 0;
  for (let col = 0; col < n && row < m; col++) {
    let piv = row;
    for (let r = row + 1; r < m; r++)
      if (Math.abs(M[r * n + col]) > Math.abs(M[piv * n + col])) piv = r;
    if (Math.abs(M[piv * n + col]) <= tol) continue;
    if (piv !== row) {
      for (let k = 0; k < n; k++) {
        const t = M[row * n + k];
        M[row * n + k] = M[piv * n + k];
        M[piv * n + k] = t;
      }
    }
    for (let r = row + 1; r < m; r++) {
      const f = M[r * n + col] / M[row * n + col];
      if (f === 0) continue;
      for (let k = col; k < n; k++) M[r * n + k] -= f * M[row * n + k];
    }
    row++;
    rank++;
  }
  return rank;
}

/**
 * Rigid-body freedom of the whole problem. Spaces whose axes are absolute
 * (colour spaces) expose `rigidDof(fixedCount, dim)` and return 0.
 */
function rigidBodyDof(problem) {
  const dim = problem.dim;
  if (problem.pointOffset.size === 0) return 0;
  const f = problem.fixedPointCount;
  const S = problem.scenarioCount ?? 1;
  if (typeof problem.space?.rigidDof === 'function') return S * problem.space.rigidDof(f, dim);
  let per;
  if (dim === 3) per = f === 0 ? 6 : f === 1 ? 3 : f === 2 ? 1 : 0;
  else {
    // generic: translations + rotations, minus what fixed points remove
    const full = dim + (dim * (dim - 1)) / 2;
    per = f === 0 ? full : Math.max(0, full - dim - (f - 1) * (dim - 1));
  }
  return S * per;
}

function initSolveState(problem, options = {}) {
  const maxIterations = options.maxIterations ?? 200;
  const tolerance = options.tolerance ?? 1e-6;
  const n = problem.n;
  const m = problem.m;
  const x = Float64Array.from(problem.x0);
  const r = problem.residuals(x);
  const cost = sq(r);
  const lambda = options.lambda ?? 1e-3;
  const hasObjective = problem.terms.some((t) => !t.isEquality);

  const eqNorm = (res) => {
    let s = 0;
    for (let i = 0; i < m; i++) if (problem.rows[i].term.isEquality) s += res[i] * res[i];
    return Math.sqrt(s);
  };

  return {
    problem,
    maxIterations,
    tolerance,
    n,
    m,
    x,
    r,
    cost,
    lambda,
    iterations: 0,
    stalled: false,
    hasObjective,
    eqNorm,
    satisfied() {
      return eqNorm(this.r) < tolerance && !hasObjective;
    },
    canContinue() {
      return (
        n > 0 && m > 0 && this.iterations < maxIterations && !this.stalled && !this.satisfied()
      );
    },
  };
}

function stepSolveState(state) {
  const { problem, n, m } = state;
  state.iterations++;
  const J = jacobian(problem, state.x);
  const { JtJ, Jtr } = normalEquations(J, state.r, m, n);
  let accepted = false;
  for (let attempt = 0; attempt < 12 && !accepted; attempt++) {
    const A = Float64Array.from(JtJ);
    for (let i = 0; i < n; i++) A[i * n + i] += state.lambda * Math.max(JtJ[i * n + i], 1e-9);
    const delta = solveLinear(
      A,
      Jtr.map((v) => -v),
      n
    );
    if (!delta) {
      state.lambda *= 10;
      continue;
    }
    const xn = Float64Array.from(state.x);
    for (let i = 0; i < n; i++) xn[i] += delta[i];
    problem.normalize(xn);
    const rn = problem.residuals(xn);
    const cn = sq(rn);
    if (cn <= state.cost) {
      const decrease = state.cost - cn;
      const stepNorm = Math.sqrt(sq(delta));
      state.x = xn;
      state.r = rn;
      state.cost = cn;
      state.lambda = Math.max(state.lambda / 3, 1e-12);
      accepted = true;
      if (stepNorm < 1e-10 * (1 + Math.sqrt(sq(state.x))) || decrease < 1e-16 * (1 + state.cost))
        state.stalled = true;
    } else {
      state.lambda *= 4;
    }
  }
  if (!accepted) state.stalled = true;
}

function finalizeSolveState(state, solverId) {
  const { problem, n, m, tolerance, hasObjective, eqNorm } = state;
  let { x, r, cost } = state;

  // Gauge fix: an unanchored sketch is only defined up to a rigid motion.
  // Re-centre and align it so the free frame is deterministic and is not
  // mistaken for under-constraint. Residuals are invariant, but recompute
  // them anyway so the report matches the reported positions exactly.
  const gaugeFixed = typeof problem.alignFrame === 'function' && problem.alignFrame(x);
  if (gaugeFixed) {
    r = problem.residuals(x);
    cost = sq(r);
  }

  const residualNorm = Math.sqrt(cost);
  const equalityNorm = eqNorm(r);
  const converged = equalityNorm < tolerance;

  const Jfinal = n > 0 && m > 0 ? jacobian(problem, x) : new Float64Array(0);
  const rank = matrixRank(Jfinal, m, n);
  const total = Math.max(0, n - rank);
  const rigid = Math.min(rigidBodyDof(problem), total);

  problem.apply(x);

  const ms = problem.measures(x);
  const perConstraint = problem.terms.map((t, i) => {
    const comps = Array.isArray(ms[i]) ? ms[i] : [ms[i]];
    const target = t.targetFn ? t.targetFn(x) : null;
    let residual = null;
    if (t.isEquality) {
      const res = comps.map((mm) => t.residualOf(mm, x));
      residual = res.length === 1 ? res[0] : Math.max(...res.map(Math.abs));
    }
    let weighted = r[t.row];
    if (t.size > 1) {
      let s = 0;
      for (let k = 0; k < t.size; k++) s += r[t.row + k] * r[t.row + k];
      weighted = Math.sqrt(s);
    }
    return {
      id: t.constraint.id,
      type: t.constraint.type,
      points: t.constraint.points.slice(),
      scenario: t.scenario,
      implicit: !!t.constraint.implicit,
      measure: comps.length === 1 ? comps[0] : comps,
      target,
      targetKind: t.targetKind,
      residual,
      weighted,
      violated: t.isInequality ? residual > tolerance : undefined,
      status: t.isEquality ? statusFor(residual) : 'objective',
    };
  });
  const perScenario =
    problem.scenarios[0] != null
      ? Object.fromEntries(
          problem.scenarios.map((id, si) => [
            id,
            {
              ...problem.solutionFor(x, si),
              residuals: perConstraint.filter((pc) => pc.scenario === id),
            },
          ])
        )
      : null;

  return {
    solver: solverId,
    converged,
    stalled: state.stalled,
    overConstrained: !converged && state.stalled,
    underConstrained: total - rigid > 0,
    gaugeFixed: !!gaugeFixed,
    iterations: state.iterations,
    residualNorm,
    equalityNorm,
    objective: hasObjective ? Math.sqrt(Math.max(0, cost - equalityNorm * equalityNorm)) : 0,
    unknowns: n,
    equations: m,
    rank,
    dof: { total, rigid, real: total - rigid },
    perConstraint,
    perScenario,
    scenarios: problem.scenarios,
    x: Array.from(x),
  };
}

const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeAbortError() {
  const err = new Error('Solve cancelled');
  err.name = 'AbortError';
  return err;
}

export const gaussNewtonSolver = {
  id: 'gauss-newton',
  name: 'Damped Gauss-Newton (LM)',

  solve(problem, options = {}) {
    const state = initSolveState(problem, options);
    while (state.canContinue()) stepSolveState(state);
    return finalizeSolveState(state, this.id);
  },

  /**
   * Asynchronous, non-blocking solve that yields periodically to the event
   * loop so browser UIs can paint spinners/progress and handle cancellation.
   */
  async solveAsync(problem, options = {}) {
    const { signal, onProgress, yieldIntervalMs = 16 } = options;
    if (signal?.aborted) throw makeAbortError();
    const state = initSolveState(problem, options);
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const report = () => {
      onProgress?.({
        iteration: state.iterations,
        maxIterations: state.maxIterations,
        residualNorm: Math.sqrt(state.cost),
        equalityNorm: state.eqNorm(state.r),
        unknowns: state.n,
        scenarios: problem.scenarios,
      });
    };
    report();
    // Yield once before heavy work so callers can paint a spinner / splash immediately.
    await yieldFrame();
    if (signal?.aborted) throw makeAbortError();

    let lastYield = now();
    while (state.canContinue()) {
      stepSolveState(state);
      if (now() - lastYield >= yieldIntervalMs) {
        report();
        await yieldFrame();
        if (signal?.aborted) throw makeAbortError();
        lastYield = now();
      }
    }
    report();
    if (now() - lastYield >= yieldIntervalMs) {
      await yieldFrame();
      if (signal?.aborted) throw makeAbortError();
    }
    return finalizeSolveState(state, this.id);
  },
};
