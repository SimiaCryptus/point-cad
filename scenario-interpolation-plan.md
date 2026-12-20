# Feature Plan: Adaptive Parametric Scenario Path Interpolation

_Continuously interpolate between Point-CAD scenarios, automatically refining keyframes until every segment is linearly interpolable within a given tolerance._

---

## 1. Overview & Motivation

Point-CAD currently supports **scenarios** (`sketch.scenarios`) — named overrides on point coordinates and variable values solved over a shared constraint model (e.g., `crank0`, `crank60`, `crank120` in [four-bar.pcad](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/samples/four-bar.pcad), or `dark` and `light` themes in [theme.tcad](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/theme.tcad)). Today, scenarios are discrete states: you can solve them jointly and switch between them, but there is no built-in way to move smoothly _between_ them.

Simply interpolating the solved endpoints linearly fails because the constraint manifold is generally **nonlinear**:

- **3D Mechanisms (`euclidean3`)**: As a crank rotates or an actuator extends between scenarios, coupler pins and links trace curved trajectories. Linearly interpolating solved endpoints stretches rigid links and violates angle/distance constraints.
- **Colour Themes (`oklab`)**: Linearly interpolating solved colours between `dark` and `light` passes through mid-lightness regions where text/background WCAG contrast ratios drop below legal minimums, or where colours drift out of the sRGB gamut.

Re-running the Gauss-Newton solver on every animation frame or UI slider tick is too slow and non-deterministic for interactive scrubbing, CSS export, or downstream consumers. Instead, this feature introduces **adaptive path refinement**:

1. Define a parametric path connecting an ordered sequence of scenarios $S_0 \to S_1 \to \dots \to S_K$.
2. Solve the endpoints and adaptively subdivide intervals using warm-started continuation until the **linear interpolation** between every adjacent pair of solved keyframes stays within a specified tolerance of the true optimized manifold (in both state space and constraint residuals).
3. Emit a minimal **piecewise-linear (PWL) keyframe table** that can be evaluated at any parameter $u \in [0, 1]$ in $O(\log N)$ time with zero solver overhead and a guaranteed accuracy bound.

---

## 2. Goals & Non-Goals

### Goals

- **Space-agnostic core**: Works identically for `euclidean3`, `oklab`, and any future registered `Space` via `space.interpolate` and `space.distance`.
- **Guaranteed linear interpolability**: Every output segment $[t_i, t_{i+1}]$ is verified so that linear interpolation of points and free variables stays within user-specified state and/or residual tolerances.
- **Minimal, adaptive keyframe density**: Concentrate keyframes where curvature, constraint nonlinearity, or inequality transitions (e.g., contrast thresholds) are high; emit only the two endpoints where the path is already linear.
- **Branch continuity via continuation**: Warm-start each midpoint solve from the interpolated neighbor states so mechanisms stay on the same assembly branch.
- **Graceful handling of pathologies**: Detect and report non-convergent (infeasible) intermediate regions, bifurcations/branch jumps, and rigid-body frame flips instead of silently exhausting iteration budgets.
- **First-class integration**: Expose through core JS API, `.pcad`/`.tcad` language syntax, `pointcad` / `themecad` CLIs, and an interactive scrubber + trajectory overlay in the browser UI.

### Non-Goals (v1)

- **Higher-order spline fitting** (cubic Hermite / Bézier / NURBS output). v1 targets piecewise-linear tables because linear interpolation is universally supported (CSS, shaders, G-code, simple scrubbers) and directly matches the linear-interpolability requirement.
- **Multi-dimensional parameter surfaces** (e.g., 2D grids over $(u, v)$). v1 covers 1D paths through an ordered sequence of scenarios; the refinement architecture can later generalize to quadtrees/simplices.
- **Automatic obstacle avoidance or path planning** around infeasible regions in parameter space. Infeasible intervals are diagnosed and reported, not rerouted.
- **Global bifurcation tracking** (enumerating all assembly branches at a singular point).

---

## 3. Mathematical & Algorithmic Design

### 3.1 Parametric Path Definition

A path connects an ordered list of $K + 1 \ge 2$ scenarios $[S_0, S_1, \dots, S_K]$ (optionally `closed: true`, appending $S_K \to S_0$). Each leg $k \in \{0, \dots, K - 1\}$ is parameterized by local $t \in [0, 1]$ (mapped to a global parameter $u = (k + t) / K \in [0, 1]$).

For a leg $(S_a, S_b)$, the **effective override value** of any point or variable at an endpoint follows `buildProblem`'s existing fallback rules in [problem.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/core/problem.js):

- Point $p$: `scenario.points[p.id] ?? scenario.points[p.label] ?? p.seed`
- Variable $v$: `scenario.variables[v.id] ?? scenario.variables[v.name] ?? v.value`

At parameter $t \in [0, 1]$, synthetic scenario overrides $P(t)$ are constructed for the union of overridden points and variables across $(S_a, S_b)$:

- **Overridden points** (typically `fixed: true` anchors, or seed overrides):
  $$p_{\text{in}}(t) = \text{space.interpolate}(p_a, p_b, t)$$
- **Overridden variables** (typically `locked: true` drivers):
  $$v_{\text{in}}(t) = (1 - t)\,v_a + t\,v_b$$

#### Handling `shared` Variables

In Point-CAD, variables marked `shared: true` take a single unknown value across a stacked multi-scenario solve. During path refinement, we support a configurable `sharedPolicy`:

- **`'lock'` (default)**: First run a stacked solve across all scenarios in the path (or use an already-computed multi-scenario `SolveResult`) to obtain the shared variables' optimal values, then lock them at those solved values for every intermediate solve along the path. This guarantees the interpolated states are consistent with the joint multi-scenario solution.
- **`'interpolate'`**: Solve endpoints independently and linearly interpolate shared variables as inputs.
- **`'free'`**: Leave shared variables free at every intermediate $t$ (useful when exploring unconstrained trade-offs).

### 3.2 Optimized State & Linear Interpolation

A solved state at parameter $t$ is the plain snapshot already produced by `problem.solutionFor(x, 0)`:

```js
{
  t,                    // local parameter in [0, 1] (and global u)
  points: { [id]: number[] },     // all points (fixed + free)
  variables: { [id]: number },    // all variables (locked + free)
  residualNorm: number,
  equalityNorm: number,
  converged: boolean,
  iterations: number,
}
```

Given two solved states $X_a = X(t_a)$ and $X_b = X(t_b)$, the **linearly interpolated state** at fraction $\alpha = \frac{t - t_a}{t_b - t_a} \in [0, 1]$ is:
$$\hat{X}(\alpha) = \begin{cases} \hat{p}_i(\alpha) = \text{space.interpolate}\big(X_a.\text{points}[i],\; X_b.\text{points}[i],\; \alpha\big) \\ \hat{v}_j(\alpha) = (1 - \alpha)\,X_a.\text{variables}[j] + \alpha\,X_b.\text{variables}[j] \end{cases}$$

_(In both `euclidean3` and `oklab`, `space.interpolate` is Cartesian linear interpolation, so $\hat{X}(\alpha)$ is literally linear in coordinates while remaining extensible to curved spaces like $S^2$.)_

### 3.3 Linear Interpolability Error Metrics

An interval $[t_a, t_b]$ is **linearly interpolable within tolerance** when the interpolated chord $\hat{X}(\alpha)$ matches the true optimized manifold $X^*(t)$ within both state-space and constraint-residual bounds.

1. **State-Space Deviation (Chord Error)** at midpoint $t_m = \frac{t_a + t_b}{2}$:
   Warm-start a solve at $P(t_m)$ using $\hat{X}(0.5)$ as the initial seed to obtain $X^*(t_m)$. Compute:
   $$e_{\text{point}} = \max_{p \in \text{free points}} \text{space.distance}\big(\hat{p}(0.5),\; p^*(t_m)\big)$$
   $$e_{\text{var}} = \max_{v \in \text{free vars}} \left|\hat{v}(0.5) - v^*(t_m)\right|$$
   - Default norm: $L_\infty$ (`max`) — directly interpretable in sketch units (e.g., `0.5 mm` in `euclidean3`, or `0.005` $\Delta E$ in `oklab`). Optionally support RMS (`l2`) or per-entity weights.
   - Configurable tolerances:
     - `tolerance` ($\varepsilon_p$): maximum allowed point distance error (space-dependent defaults: e.g., `1e-1` in `euclidean3`, `5e-3` in `oklab`, or explicit user value).
     - `variableTolerance` ($\varepsilon_v$): defaults to `tolerance` (or scaled independently when variables have different units like degrees vs. mm).

2. **Constraint Residual Error (Manifold Adherence)** at probe fractions $\alpha \in \{0.25, 0.5, 0.75\}$:
   Evaluate `problem(P(t)).residuals(\hat{X}(\alpha))` **without solving** ($O(m)$ cost):
   $$e_{\text{res}} = \max_{\alpha \in \{0.25, 0.5, 0.75\}} \max_{c \in \text{equality/ineq constraints}} \left|r_c\big(\hat{X}(\alpha);\; P(t_\alpha)\big)\right|$$
   Checking $\alpha \in \{0.25, 0.75\}$ in addition to $0.5$ serves two crucial purposes:
   - **Catches S-curve inflection points** where the true curve crosses the linear chord near $\alpha = 0.5$ (making $e_{\text{point}}(0.5) \approx 0$ even though the quarters deviate significantly).
   - **Guards stiff / inequality constraints** (such as WCAG contrast $\ge 4.5$ or gamut bounds) where a tiny coordinate error can still violate a hard constraint.

An interval $[t_a, t_b]$ **passes** iff:
$$e_{\text{point}} \le \varepsilon_p \quad \land \quad e_{\text{var}} \le \varepsilon_v \quad \land \quad e_{\text{res}} \le \varepsilon_r$$
(where $\varepsilon_r$ is `residualTolerance`, defaulting to `null` / optional or `10 * solver.tolerance` when enabled).

### 3.4 Adaptive Refinement Algorithm (Best-First Priority Queue)

Rather than naive depth-first recursion, refinement uses a **max-priority queue** keyed by normalized interval error $E = \max(e_{\text{point}}/\varepsilon_p,\; e_{\text{var}}/\varepsilon_v,\; e_{\text{res}}/\varepsilon_r)$. This ensures that if a `maxKeyframes` or `maxSolves` budget is reached, the budget is always spent on the worst-error segments first.

```text
1. Endpoint Setup:
   - If sketch has shared variables and sharedPolicy === 'lock', run a stacked solve
     for [S_0, ..., S_K] via buildProblem + gaussNewtonSolver and record shared values.
   - Obtain solved endpoint states X*(S_0), ..., X*(S_K).
     (If an endpoint is not yet solved, solve it; for leg k > 0, optionally warm-start
      from the previous endpoint if no explicit scenario seed is provided.)

2. Initial Interval Seeding (per leg k):
   - Evaluate the initial interval [0, 1] (or `minSubdivisions` uniform intervals):
     a. Compute interpolated midpoint X_hat(0.5).
     b. Evaluate cheap probe residuals at alpha in {0.25, 0.5, 0.75}.
     c. Solve at P(0.5) warm-started from X_hat(0.5) -> X*(0.5).
     d. Compute error E(0, 1).
     e. Push interval record { a, b, midState: X*(0.5), error: E, depth: 0 } into max-heap.

3. Refinement Loop:
   While heap is non-empty AND keyframes.length < maxKeyframes AND solves < maxSolves:
     Pop interval I = [t_a, t_b] with largest E.
     If E <= 1.0:
       // Because heap is max-ordered, all remaining intervals also pass!
       Break.
     If depth >= maxDepth OR (t_b - t_a) <= minStep:
       Mark I as 'depth-limited' (diagnostic) and continue.
     If discontinuityDetected(I):
       Mark I as 'discontinuity' (diagnostic) and continue.

     // Accept I.midState as a committed keyframe at t_m = (t_a + t_b) / 2
     Insert keyframe(t_m, I.midState).
     Evaluate & push child intervals [t_a, t_m] and [t_m, t_b] (depth + 1).

4. Finalization:
   - Sort committed keyframes by global u in [0, 1].
   - (Note: midpoints solved solely to verify a passing interval are NOT committed
     unless `keepVerificationSamples: true`, keeping the keyframe table minimal.)
   - Attach per-segment error bounds and diagnostic flags.
```

> [!TIP]
> Because `I.midState` is already computed when evaluating whether interval `[t_a, t_b]` passes, splitting `I` reuses `I.midState` with **zero wasted solves** on split intervals. The only extra solves are the leaf verification solves that confirm convergence.

### 3.5 Subtle Numerical Issues & Mitigations

#### 1. Rigid-Body Gauge-Fix Sign Flips (`euclidean3` with `frame: 'auto'`)

In [space-euclid3.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/core/space-euclid3.js), `alignFrame` centers an unanchored point cloud and rotates it onto its principal axes. Along a continuous path, two eigenvalues of the covariance matrix can cross or an eigenvector can flip sign ($v \to -v$), causing a $180^\circ$ jump between adjacent keyframes. Linearly interpolating across a $180^\circ$ flip collapses the shape through the origin and triggers infinite refinement.

**Mitigation**:

- When `frame === 'auto'` and `fixedPoints.length <= 1`:
  - Align the initial endpoint $S_0$ with `space.alignFrame` as usual.
  - For all subsequent solves along the path, run the solver with `frame: 'none'` (warm-started from the previous aligned frame), and apply an optional **Kabsch / Procrustes rigid alignment** to minimize $\sum_i \|R p_i + \tau - p_{i,\text{ref}}\|^2$ against the parent/neighbor keyframe (preserving any single fixed pivot). This guarantees a $C^\infty$-smooth rigid frame along the entire path.

#### 2. Branch Jumps, Bifurcations & Dead-Center Singularities

Mechanisms (like a four-bar linkage passing through a toggle position) can hit singular Jacobians or jump to a mirrored assembly branch.

- **Detection**: Track the error contraction ratio $\rho = E_{\text{child}} / E_{\text{parent}}$. For a smooth $C^2$ curve, chord error scales as $O(h^2)$, so bisecting an interval reduces error by roughly $4\times$ ($\rho \approx 0.25$). If $\rho > 0.85$ for 2+ consecutive depths while $e_{\text{point}} > \varepsilon_p$, flag the interval as a **`discontinuity` / `bifurcation`** and stop subdividing once `t_b - t_a <= discontinuityStep` (preventing runaway refinement).
- **Continuation fallback**: If a warm-started midpoint solve fails to converge (`!res.converged`), retry once from the closer endpoint's state, and if still non-convergent, mark the keyframe `converged: false` and flag the surrounding segment as **`infeasible`**.

#### 3. Inequality Constraints & Non-Smooth Corners

When an inequality constraint (`atLeast` / `atMost`, such as `contrast text canvas >= 7` or a mechanical stop) transitions from inactive to active at some $t^* \in (t_a, t_b)$, the optimal trajectory $x^_(t)$ has a $C^0$ corner (kink) at $t^_$.

- Chord error near a kink scales as $O(h)$ instead of $O(h^2)$.
- Adaptive bisection naturally narrows in on $t^*$ until the kink's chord error drops below $\varepsilon_p$ — no special-case code is needed, and the non-smooth contraction ratio ($\rho \approx 0.5$) stays safely below the $0.85$ discontinuity threshold!

#### 4. Angular / Circular Overrides (e.g., Hue in OKLab/OKLCH)

In [theme.tcad](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/theme.tcad), hue variables like `brandH` are scalar numbers in degrees (`0..360`). Interpolating from `350°` to `10°` linearly passes through `180°` unless shortest-arc wrap is requested.

- **Mitigation**: Keep linear interpolation as the default for plain variables, and allow an optional per-variable hint in path options (e.g., `wrap: { brandH: 360 }`) or respect `variable.unit === 'deg'` when shortest-arc mode is enabled.

---

## 4. Architecture & API Design

### 4.1 Core Module: `theme-designer/core/interpolate.js`

A new zero-dependency module exported from [core/index.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/core/index.js):

```js
/**
 * Build a synthetic scenario record by interpolating overrides between s0 and s1.
 */
export function interpolateScenarioParams(sketch, s0, s1, t, reg = defaultRegistry, options = {})

/**
 * Linearly interpolate two solved states `{ points, variables }` at fraction alpha in [0, 1].
 */
export function interpolateState(stateA, stateB, alpha, space)

/**
 * Measure deviation between an interpolated state and a solved state.
 * Returns { maxPointError, maxPointId, maxVarError, maxVarId, rmsPointError }.
 */
export function stateError(interpState, solvedState, sketch, space)

/**
 * Adaptively refine a parametric path between scenarios.
 *
 * @param {object} sketch
 * @param {object} pathSpec - { scenarios: string[], closed?: boolean }
 * @param {Registry} [reg=defaultRegistry]
 * @param {object} [options] - {
 *   tolerance: number,            // state point distance tolerance
 *   variableTolerance?: number,   // free variable tolerance (default: tolerance)
 *   residualTolerance?: number,   // max constraint residual at interpolated probes
 *   maxDepth?: number,            // max bisection depth per leg (default: 10)
 *   minStep?: number,             // minimum dt per leg (default: 1e-4)
 *   maxKeyframes?: number,        // total keyframe cap (default: 256)
 *   maxSolves?: number,           // total solver call cap (default: 512)
 *   minSubdivisions?: number,     // initial uniform splits per leg (default: 1)
 *   sharedPolicy?: 'lock'|'interpolate'|'free',
 *   probeAlphas?: number[],       // residual check points (default: [0.25, 0.5, 0.75])
 *   solverOptions?: object,       // overrides for gaussNewtonSolver
 *   wrapVariables?: Record<string, number>,
 *   onProgress?: (info) => void,  // optional progress callback
 *   signal?: AbortSignal,         // optional cancellation for UI responsiveness
 * }
 * @returns {PathResult}
 */
export function refinePath(sketch, pathSpec, reg = defaultRegistry, options = {})

/**
 * Evaluate a refined PathResult at global parameter u in [0, 1] via binary search + lerp.
 * Returns `{ u, leg, t, points, variables, segmentIndex, segmentStatus }`.
 */
export function samplePath(pathResult, u, space)
```

#### `PathResult` Schema

```js
{
  scenarios: ['crank0', 'crank60', 'crank120'],
  closed: false,
  space: 'euclidean3',
  options: { tolerance, variableTolerance, residualTolerance, maxDepth, maxKeyframes, ... },
  sharedVariables: { /* locked shared var values if any */ },
  keyframes: [
    {
      u: 0.0,              // global parameter in [0, 1]
      leg: 0,              // leg index 0..K-1
      t: 0.0,              // local parameter in [0, 1]
      scenario: 'crank0',  // source scenario id if exact endpoint, else null
      points: { P1: [x, y, z], ... },
      variables: { V1: 60, ... },
      converged: true,
      equalityNorm: 1.2e-9,
      residualNorm: 1.2e-9,
      iterations: 6,
    },
    // ... sorted by u
  ],
  segments: [
    {
      fromIndex: 0,
      toIndex: 1,
      u0: 0.0,
      u1: 0.125,
      maxPointError: 0.042,
      maxVarError: 0.011,
      maxResidualError: 0.0003,
      status: 'ok',        // 'ok' | 'depth-limited' | 'budget-limited' | 'discontinuity' | 'infeasible'
    },
  ],
  stats: {
    keyframeCount: 17,
    solveCount: 33,
    maxPointError: 0.089,
    maxVarError: 0.024,
    maxResidualError: 0.0008,
    maxDepthReached: 4,
    allWithinTolerance: true,
    warnings: [],
    durationMs: 14.2,
  },
}
```

### 4.2 Sketch Model & Serialization (`model.js`, `serialize.js`)

Add an optional, backward-compatible `paths` array to `createSketch` in [model.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/core/model.js):

- `sketch.paths`: array of `{ id, scenarios: string[], closed?: boolean, tolerance?: number, residualTolerance?: number, maxDepth?: number, maxKeyframes?: number, sharedPolicy?: string }`.
- Helpers: `definePath(sketch, spec)`, `findPath(sketch, ref)`, and cascade cleanup in `removeEntity` when a referenced scenario is deleted.
- Validation in `validateSketch`: ensure every `path.id` is a valid identifier, `path.scenarios.length >= 2`, all referenced scenario IDs exist, and numeric tolerances/limits are positive finite numbers.
- No breaking change to `CURRENT_VERSION = 1` in [serialize.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/core/serialize.js) since `paths` defaults to `[]` when omitted.

### 4.3 Point-CAD Language Syntax (`lang/`)

Extend [lexer.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/lang/lexer.js), [parser.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/lang/parser.js), and [emitter.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/lang/emitter.js) with a declarative `path` statement:

```pcad
# Four-bar linkage motion path
path stroke crank0 -> crank60 -> crank120 tolerance 0.25 max-depth 8

# Closed cycle
path fullCycle crank0 -> crank60 -> crank120 closed tolerance 0.25

# Theme-CAD continuous dark-to-light transition
path dayNight dark -> light tolerance 0.005 residual-tolerance 0.05
```

- Grammar:
  ```ebnf
  path_stmt := "path" IDENT IDENT ("->" IDENT)+ path_option*
  path_option := "closed"
               | "tolerance" NUMBER
               | "var-tolerance" NUMBER
               | "residual-tolerance" NUMBER
               | "max-depth" NUMBER
               | "max-keyframes" NUMBER
               | "shared" ("lock" | "interpolate" | "free")
  ```
- Note: `->` is already tokenized in the lexer (used by `distance link brand -> min`).

### 4.4 CLI Integration

1. **General CLI ([pointcad-cli.mjs](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/pointcad-cli.mjs))**:
   Add an `interpolate` subcommand:

   ```bash
   pointcad interpolate samples/four-bar.pcad \
     --scenarios crank0,crank60,crank120 \
     --tolerance 0.2 \
     --residual-tolerance 0.01 \
     --format json -o four-bar-path.json
   ```
   - Supports `--path <id>` (to run a declared `path` from the `.pcad` file) OR ad-hoc `--scenarios s0,s1,...` (`--scenarios all` uses declaration order).
   - Output formats:
     - `--format json`: full `PathResult` (keyframes, segments, stats).
     - `--format csv`: flat table with columns `u, leg, t, id, label, x, y, z, fixed` (or `L, a, b` for `oklab`) — directly importable into plotting/CAM/spreadsheet tools.
     - `--strict`: exits with code `1` if `!result.stats.allWithinTolerance` or any segment is `infeasible` / `discontinuity`.

2. **ThemeCAD CLI ([cli.mjs](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/cli.mjs))**:
   - Export an interpolated theme path as:
     - CSS `@keyframes` (percentage stops placed at the exact adaptive `u * 100%` keyframes so browser CSS interpolation between stops stays within WCAG contrast tolerance!).
     - JSON keyframe table for runtime JS theme sliders (`samplePath` / `color-mix()`).

### 4.5 Browser UI & Viewport Integration

1. **Path / Motion Panel (`theme-designer/ui/panels/path.js`)**:
   - Registered as a floating tool window in [point-cad.js](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/ui/point-cad.js) (visible whenever a sketch has $\ge 2$ scenarios, or toggleable from the toolbar).
   - Controls:
     - Select a declared `path` or pick an ordered list of scenarios + `closed` checkbox.
     - Tolerance input (`tolerance`, optional `residualTolerance`) and `Refine` button.
     - **Interactive Scrubber** ($u \in [0, 1]$) with Play / Pause / Loop / Speed controls.
     - **Keyframe Density Bar**: renders tick marks at each refined keyframe $u_i$ along the slider track, colour-coded by segment status (`ok` = green, `depth-limited` = amber, `discontinuity`/`infeasible` = red).
     - Summary metrics: keyframe count, max chord error, max residual error, solve count, and expandable warning list.
2. **3D Viewport Overlay (`theme-designer/ui/viewport.js`)**:
   - Render smooth polylines connecting `keyframe[i].points[p.id]` for free points (showing coupler curves in `euclidean3` or colour trajectories in the OKLab cube).
   - Highlight keyframe nodes along the curve and render problem segments (infeasible/discontinuity) in dashed red.
   - Scrubbing updates `point.solved` / `variable.solved` directly from `samplePath(pathResult, u, space)` at 60 FPS without touching the solver.
3. **Theme-CAD Preview (`theme-designer/extensions/theme/ui/preview.js`)**:
   - Scrubbing a `dark -> light` path drives the live preview's CSS custom properties continuously, letting designers visually verify intermediate contrast and colour harmony in real time.

---

## 5. Performance & Responsiveness

- **Cost per solve**: A typical 10–30 point sketch solves in ~0.5–3 ms in JS, and warm-started midpoint solves typically converge in **2–5 Gauss-Newton iterations** (vs. 15–40 from cold seeds).
- **Expected refinement budget**:
  - A smooth 3-scenario four-bar linkage at `tolerance = 0.2 mm` typically needs ~15–30 keyframes (~30–60 warm-started solves $\approx$ 30–100 ms total).
  - A 20-colour OKLab theme transition at `tolerance = 0.005` typically needs ~8–20 keyframes (~50–200 ms total).
- **Non-blocking browser execution**:
  - Provide both synchronous `refinePath(...)` (for CLI, tests, and fast sketches) and an async/chunked wrapper `refinePathAsync(...)` that yields to the event loop every ~12 ms via `setTimeout(0)` / `requestAnimationFrame` and supports `AbortSignal` + `onProgress` so the UI never freezes on large models.

---

## 6. Verification & Testing Strategy

### Unit & Numerical Tests (Node.js)

1. **Linear Baseline (Exact 2-Keyframe Stop)**:
   - A point constrained to slide linearly between two scenarios (e.g., midpoint of a fixed point and a moving point).
   - Verify `refinePath` terminates immediately at depth 0 with **exactly 2 keyframes** ($u = 0, 1$) and $e_{\text{point}} < 10^{-12}$.
2. **Analytic Circular Arc (Known Curvature)**:
   - A point constrained at constant distance $R$ from the origin while an angle variable sweeps $0^\circ \to 90^\circ$.
   - Analytic chord error for step $\Delta\theta$ is $R(1 - \cos(\Delta\theta / 2))$. Verify `refinePath` produces keyframes whose dense-sampled true error against the analytic circle is $\le \varepsilon$ everywhere, and that halving $\varepsilon$ increases keyframe count by $\approx \sqrt{2}$.
3. **Four-Bar Linkage ([four-bar.pcad](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/samples/four-bar.pcad))**:
   - Refine `crank0 -> crank60 -> crank120` at `tolerance = 0.1 mm`.
   - Independently sample 100 dense $u$ values, verify `samplePath` satisfies all link-length constraints within `residualTolerance` and stays on the same assembly branch.
4. **OKLab Theme Transition ([theme.tcad](file:///home/andrew/code/cognotik-sites/Tools/tools/point-cad/theme-designer/theme.tcad))**:
   - Refine `dark -> light` with `tolerance = 0.005` and `residualTolerance = 0.05`.
   - Verify WCAG contrast constraints at dense intermediate $u$ values, and verify adaptive keyframe clustering around the dark/light crossover region.
5. **Rigid-Body Gauge-Fix Continuity**:
   - Unanchored 3D shape (`frame: 'auto'`) whose aspect ratio transitions across an isotropic state (eigenvalue crossing).
   - Verify Procrustes alignment prevents $180^\circ$ flips and converges with low keyframe count.
6. **Pathological Cases**:
   - **Infeasible middle**: Four-bar linkage with `crank + coupler < ground` at $t = 0.5$ $\to$ verify `infeasible` segment diagnostic without infinite loop.
   - **S-curve inflection**: Construct a symmetric cubic-like constraint where midpoint error is 0 at $t = 0.5$ $\to$ verify the $\{0.25, 0.75\}$ residual probes catch it and subdivide.
   - **Budget exhaustion**: Set `maxKeyframes: 5` on a curved path $\to$ verify priority queue places keyframes in the highest-curvature region and sets `allWithinTolerance: false`.

### E2E Tests (`e2e/`)

- Add a Playwright spec exercising the UI Path panel on `four-bar.pcad` and `theme.tcad`: clicking Refine, asserting keyframe ticks render, scrubbing the slider, and confirming viewport geometry / CSS tokens update smoothly.

---

## 7. Phased Implementation Roadmap

| Phase                              | Scope                                                                                                                                                          | Key Files                                                                                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Phase 1: Core Engine**           | `interpolateScenarioParams`, `interpolateState`, `stateError`, priority-queue `refinePath`, `samplePath`, Procrustes alignment for `frame: 'auto'`, unit tests | `theme-designer/core/interpolate.js`, `theme-designer/core/index.js`, `theme-designer/core/space-euclid3.js`                                           |
| **Phase 2: Model & Language**      | `sketch.paths` schema, validation, `path` statement in lexer/parser/emitter, round-trip tests                                                                  | `theme-designer/core/model.js`, `theme-designer/lang/{lexer,parser,emitter}.js`                                                                        |
| **Phase 3: CLI & Export**          | `pointcad interpolate` (JSON/CSV/`--strict`), ThemeCAD CSS `@keyframes` & token-table export                                                                   | `theme-designer/pointcad-cli.mjs`, `theme-designer/cli.mjs`, `theme-designer/extensions/theme/emit-css.js`                                             |
| **Phase 4: Browser UI & Viewport** | Floating Path/Motion panel with scrubber & density bar, `refinePathAsync`, 3D trajectory polylines, Theme-CAD live transition slider, Playwright E2E           | `theme-designer/ui/panels/path.js`, `theme-designer/ui/viewport.js`, `theme-designer/ui/point-cad.js`, `theme-designer/extensions/theme/ui/preview.js` |
| **Phase 5: Docs**                  | Update `pointcad-language.md`, `pointcad-cli.md`, `language.md`, and run `npm run build:docs`                                                                  | `theme-designer/*.md`                                                                                                                                  |
