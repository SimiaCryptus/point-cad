# Point CAD & Theme CAD — Model & Algorithm Specification

This document defines the mathematical domain model, constraint formulation, numerical solver, rigid-body gauge fixing, and adaptive scenario-path interpolation algorithms underlying Point CAD and Theme CAD. It is independent of UI presentation and implementation language details.

---

## 1. Domain Model & Entities

A **sketch** $S = (\mathcal{M}, P, V, C, \Sigma, \Pi)$ operates in a pluggable coordinate space $\mathcal{M}$ of dimension $d$ (typically $d = 3$):

| Entity                           | Mathematical Form                                                     | Description                                                                                                                                                                                                    |
| :------------------------------- | :-------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Space** $\mathcal{M}$          | $(\mathbb{R}^d, \text{dist}, \text{angle}, \text{lerp}, \text{caps})$ | Metric & capability provider (`euclidean3` or `oklab`).                                                                                                                                                        |
| **Point** $p_i \in P$            | $(x_i^{(0)} \in \mathbb{R}^d, \text{fixed}_i \in \{0,1\})$            | Labeled location with seed coordinates $x_i^{(0)}$. Free points contribute $d$ unknowns per scenario.                                                                                                          |
| **Variable** $v_k \in V$         | $(v_k^{(0)} \in \mathbb{R}, \text{locked}_k, \text{shared}_k)$        | Named scalar. Free variables are solved alongside points; `shared` variables have one unknown shared across all scenarios.                                                                                     |
| **Measure** $m_j(x)$             | $\mathbb{R}^{n} \to \mathbb{R}^{q_j}$ ($q_j \ge 1$)                   | Scalar or vector quantity computed from point coordinates (e.g., Euclidean distance, angle, compound arithmetic expression, $\Delta L$, $\Delta C$, $\Delta H$, WCAG contrast, APCA $L^c$, sRGB gamut excess). |
| **Constraint** $c_j \in C$       | $(m_j, T_j, w_j > 0)$                                                 | Pairs a measure with a target $T_j$ and positive weight $w_j$.                                                                                                                                                 |
| **Scenario** $\sigma \in \Sigma$ | $(\text{pointOverrides}_\sigma, \text{varOverrides}_\sigma)$          | Named input set overriding anchor positions, seeds, or variable values while sharing the same constraint graph.                                                                                                |
| **Path** $\pi \in \Pi$           | $([\sigma_0, \dots, \sigma_k], \text{closed}, \tau)$                  | Ordered sequence of scenarios interpolated continuously along the constraint manifold within tolerance $\tau$.                                                                                                 |

### Data Flow

```mermaid
flowchart LR
  S["Sketch (Points, Vars, Constraints, Scenarios)"] --> PB["Problem Builder (Stacked Unknowns x, Residuals r(x))"]
  PB --> GN["Damped Gauss-Newton / LM Solver"]
  GN --> DOF["Jacobian Rank & DOF Analysis"]
  GN --> GF["Gauge Fixing / Frame Alignment (Euclidean3)"]
  GF --> R["SolveResult (perScenario solutions, residuals, status)"]
  R --> PI["Adaptive Scenario Path Interpolation"]
```

---

## 2. Coordinate Spaces

### 2.1 Euclidean 3D (`euclidean3`)

- Coordinates: $p = (x, y, z) \in \mathbb{R}^3$.
- Distance: $\text{dist}(p, q) = \|q - p\|_2$.
- Angle at vertex $q$ between $p$ and $r$:
  $$\theta(p, q, r) = \arccos\!\left(\operatorname{clamp}\!\left(\frac{(p - q)\cdot(r - q)}{\|p - q\|_2\,\|r - q\|_2}, -1, 1\right)\right)$$
  expressed in degrees (or radians per sketch units). Coincident rays ($\|p-q\| = 0$ or $\|r-q\| = 0$) are treated as degenerate and yield $0$.

### 2.2 Perceptual OKLab (`oklab`)

- Unknowns are stored in **Cartesian OKLab** coordinates $p = (L, a, b) \in \mathbb{R}^3$ with $L \in [0, 1]$ (lightness), $a$ (green–red), and $b$ (blue–yellow).
- **Why Cartesian unknowns with polar measures**: Representing unknowns in polar OKLCH $(L, C, h)$ introduces a cyclic seam at $h = 0^\circ / 360^\circ$ and a Jacobian singularity at $C = 0$. Keeping $(L, a, b)$ as solver unknowns preserves smoothness everywhere; polar coordinates $C = \sqrt{a^2 + b^2}$ and $h = \operatorname{atan2}(b, a)$ are evaluated only inside measures.
- **Signed hue difference**: $\Delta H(A, B) = ((h_B - h_A + 540) \bmod 360) - 180 \in (-180^\circ, 180^\circ]$.
- **WCAG 2.x Contrast**: Converts OKLab $\to$ linear sRGB $(r, g, b)$, computes relative luminance $Y = 0.2126\,r + 0.7152\,g + 0.0722\,b$ (clamped to $Y \ge 0$), and returns $(Y_{\max} + 0.05) / (Y_{\min} + 0.05) \ge 1$.
- **APCA Contrast ($L^c$)**: Asymmetric perceptual contrast between text and background luminance, signed by polarity (negative for light text on dark canvas).
- **sRGB Gamut Measure**:
  $$g(p) = \max\!\left(0,\; \max_{c \in \{r,g,b\}} (c - 1),\; \max_{c \in \{r,g,b\}} (-c)\right)$$
  Zero inside the sRGB cube and linearly positive outside. When `gamut srgb` is enabled, `gamut p <= 0` is implicitly added for every exported colour point.

---

## 3. Residual Formulation & Stacked Scenarios

For a single scenario, the solver packs all free point coordinates and free variables into a vector $x \in \mathbb{R}^n$. With $K = |\Sigma|$ scenarios:

- Each scenario $\sigma$ receives its own block of free-point unknowns and per-scenario free variables.
- Each `shared` variable occupies a single column in $x$ referenced by every scenario.
- The combined residual vector $r(x) \in \mathbb{R}^m$ stacks all scenario residual blocks.

For each constraint $c_j$ with weight $w_j$ and target value $t_j$ (literal, variable, or affine linked measure $\alpha m_{\text{ref}}(x) + \beta$):

| Target Kind             | Residual Formula $r_j(x)$                       | Behavior                                                       |
| :---------------------- | :---------------------------------------------- | :------------------------------------------------------------- |
| **Equality** (`=`)      | $w_j \cdot (m_j(x) - t_j)$                      | Zero when exact; penalizes error symmetrically.                |
| **Lower bound** (`>=`)  | $w_j \cdot \max(0,\; t_j - m_j(x))$             | Hinge residual; drops out of Jacobian once satisfied.          |
| **Upper bound** (`<=`)  | $w_j \cdot \max(0,\; m_j(x) - t_j)$             | Hinge residual; drops out of Jacobian once satisfied.          |
| **Minimize** (`-> min`) | $w_j \cdot m_j(x)$ (scaled by objective weight) | Soft pull toward smaller values without overriding hard rules. |
| **Maximize** (`-> max`) | $-w_j \cdot m_j(x)$ (or bounded inverse/hinge)  | Soft pull toward larger values.                                |

Vector-valued measures (such as variadic `lock`) emit one residual row per component.

---

## 4. Damped Gauss-Newton / Levenberg-Marquardt Solver

The solver minimizes the nonlinear least-squares objective:

$$F(x) = \frac{1}{2} \|r(x)\|_2^2 = \frac{1}{2} \sum_{i=1}^{m} r_i(x)^2$$

### Algorithm Steps

1. **Central-Difference Numerical Jacobian**:
   For each unknown $j \in \{0, \dots, n-1\}$, choose step $h_j = 10^{-6}\max(1, |x_j|)$ and evaluate:
   $$J_{ij} \approx \frac{r_i(x + h_j e_j) - r_i(x - h_j e_j)}{2 h_j}$$
2. **Normal Equations with LM Damping**:
   Form $A = J^\top J + \lambda \operatorname{diag}(\max(\operatorname{diag}(J^\top J), 1))$ and $g = J^\top r$, and solve $A \Delta x = -g$ via dense Gaussian elimination with partial pivoting.
3. **Trust-Region Acceptance**:
   Evaluate $F(x + \Delta x)$ (after `space.normalize`).
   - If $F(x + \Delta x) < F(x)$: accept $x \leftarrow x + \Delta x$ and decrease damping $\lambda \leftarrow \max(\lambda / 3, \lambda_{\min})$.
   - Otherwise: reject the step and increase damping $\lambda \leftarrow \lambda \cdot 5$ until an improving step is found or $\lambda > \lambda_{\max}$.
4. **Termination**:
   Stop when $\|r(x)\|_\infty \le \varepsilon$, or $\|\Delta x\|_2 \le \varepsilon (1 + \|x\|_2)$, or `maxIterations` is reached.

### Complexity

- Each iteration performs $2n$ residual evaluations ($O(n m)$) and solves an $n \times n$ dense linear system ($O(n^3)$).
- For typical interactive sketches ($n \approx 10\text{–}150$, $m \approx 10\text{–}300$), a full solve converges in $< 5\text{–}50\text{ ms}$.

---

## 5. Degrees of Freedom & Rigid-Body Gauge Fixing

After convergence, the solver estimates the numerical rank $\rho = \operatorname{rank}(J)$ via pivoted row-reduction with relative tolerance $10^{-7} \max_{i,j}|J_{ij}|$:

- **Total unknowns**: $n$
- **Rigid-body gauge freedoms** $g_{\text{rigid}}$:
  - In `euclidean3` with $f$ fixed points: $g_{\text{rigid}} = 6$ if $f = 0$, $3$ if $f = 1$, $1$ if $f = 2$, and $0$ if $f \ge 3$.
  - In `oklab` (absolute colour coordinates): $g_{\text{rigid}} = 0$.
- **Unconstrained (slack) DOF**: $\max(0,\; n - \rho - g_{\text{rigid}})$.
- **Over-constrained / conflicting**: indicated when $m > \rho$ and $\|r(x)\|_\infty > \varepsilon$.

When `frame auto` is enabled in `euclidean3` and $f \le 1$, post-solve **gauge fixing** translates the centroid (or single fixed pivot) to the origin and aligns principal axes via deterministic frame alignment so unanchored shapes never drift or report spurious rigid-body slack.

---

## 6. Adaptive Scenario Path Interpolation

Given a path $\pi$ through scenarios $[\sigma_0, \dots, \sigma_k]$ (optionally closed $\sigma_k \to \sigma_0$), linear interpolation of solved coordinates between $\sigma_a$ and $\sigma_b$ generally violates nonlinear constraints (e.g., circular linkage arcs or curved sRGB gamut boundaries).

1. **Boundary Solve & Procrustes Alignment**: Solve each endpoint scenario. For unanchored `euclidean3` sketches, apply **orthogonal Procrustes alignment** (without reflection, $\det(R) = +1$) between adjacent keyframes so rigid-body sign flips cannot occur.
2. **Adaptive Bisection**: For each interval $[u_0, u_1]$:
   - Linearly interpolate fixed anchor positions and locked variables at midpoint $u_m = (u_0 + u_1)/2$, and linearly interpolate free point coordinates as the initial guess.
   - Evaluate the constraint residual error of the interpolated state. If the error exceeds tolerance $\tau$:
     - Apply a small scale-proportional perturbation (`perturbInterpolatedState`) to break symmetric saddle points (e.g., antipodal points on a circle).
     - Solve the midpoint problem and insert the solved state as a new keyframe, recursively refining $[u_0, u_m]$ and $[u_m, u_1]$ up to a maximum depth and keyframe budget.
3. **Infeasibility Guard**: If a midpoint fails to converge within tolerance, mark the segment infeasible rather than looping indefinitely.
4. **Runtime Sampling**: At playback parameter $u \in [0, 1]$, binary-search the sorted keyframes and linearly interpolate between the two bracketing keyframes in $O(\log K)$ time.

---

## 7. Trade-Offs & Non-Goals

- **Dense vs. sparse linear algebra**: Dense Gaussian elimination keeps the solver zero-dependency and fast for interactive sketches ($n \lesssim 300$), at the cost of $O(n^3)$ scaling on very large sparse meshes.
- **Local vs. global optimization**: Damped Gauss-Newton finds the nearest local minimum to the provided **seeds**. Multi-solution branch selection (e.g., elbow-up vs. elbow-down linkage) is intentionally controlled by seed placement rather than a global branch-and-bound search.
- **Non-smooth hinges**: Inequality hinges (`max(0, ...)`) and WCAG `max`/`min` luminance swaps are piecewise smooth; LM damping handles them reliably in practice, though constraints sitting exactly on a kink can exhibit slower linear convergence.
