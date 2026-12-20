# Point CAD & Theme CAD

_Describe a design by its relationships. Let the solver find the coordinates._

Point CAD is a browser-based constraint design studio. Instead of placing every coordinate or colour value by hand, you describe the rules that matter — these two points are 10 units apart, this angle is a right angle, body text must have at least 7:1 contrast against the canvas, these surfaces step smoothly in lightness. Point CAD then solves for every point and variable together so your rules hold simultaneously.

If you have used a spreadsheet, the idea will feel immediately familiar: you declare the relationships, and the numbers follow. Change a single dimension or anchor colour, and everything that depends on it updates in lockstep.

---

## Two Domains, One Constraint Engine

### 3D Parametric Geometry (Point CAD)

In the 3D Euclidean workspace, points are positions in space and rules are distances, angles, compound measure expressions (such as routed tendon lengths or pulley ratios), and inequalities. You can sketch polyhedra, four-bar linkages, Stewart platforms, tensegrity prisms, scissor jacks, or tendon-driven mechanisms by stating their geometric relationships rather than computing trigonometry by hand.

### Perceptual Colour Themes (Theme CAD)

Nothing in Point CAD's core requires a point to be a physical position — a colour is a point in perceptual **OKLab** space (`L` lightness, `a` green–red, `b` blue–yellow). **Theme CAD** builds on the exact same solver so you can design entire multi-theme palettes from rules:

- **Accessibility by construction**: state WCAG 2.x contrast floors (`>= 7` for AAA body text, `>= 4.5` for AA links) or signed APCA lightness contrast as hard constraints.
- **Perceptually even steps**: step surfaces and hover states in OKLab lightness and chroma rather than uneven RGB channels.
- **Gamut-safe output**: keep every exported token inside the sRGB gamut automatically, with no surprise clipping.
- **Multi-theme scenarios**: define `light`, `dark`, `high-contrast`, or seasonal themes over one shared structural model, with shared variables keeping design rhythm consistent across every theme.
- **Scenario path interpolation**: smoothly morph between scenarios (for example, animating a mechanism through crank angles or transitioning a colour theme across moods) while staying on the constraint manifold.

---

## How Constraint Solving Works

- **Points, variables, and measures**: Fixed **anchors** pin down known inputs; free points and free variables are adjusted by the solver from their initial **seeds** to satisfy every constraint.
- **Equalities, inequalities, and objectives**: Combine exact targets (`=`), design limits (`>=`, `<=`), and soft optimization goals (`-> min`, `-> max`) in the same sketch.
- **Honest diagnostics**: After every solve, Point CAD reports the residual error for every rule, highlights conflicting constraints, and reports degrees of freedom — distinguishing genuinely missing dimensions from harmless rigid-body sliding or spinning (which is automatically settled via **gauge fixing**).

---

## Walking Through the Workspace

Point CAD presents an interactive 3D viewport (in Euclidean space or the OKLab colour cube with an sRGB gamut wireframe) alongside floating, resizable tool windows:

| Window                               | Purpose                                                                                                                                                                                                |
| :----------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Swatches & Preview** _(Theme CAD)_ | Live swatch board rendered on constrained backgrounds, anchor colour pickers, and a live HTML/CSS preview iframe.                                                                                      |
| **Handoff** _(Theme CAD)_            | One-click export of CSS custom properties (`oklch()` / `rgb()` / hex with `prefers-color-scheme` and `[data-theme]` switching), W3C Design Tokens JSON, JS manifests, and Markdown integration guides. |
| **Variables & Points**               | Inspect and edit named scalars, anchor positions, seed coordinates, and fixed/free status.                                                                                                             |
| **Constraints**                      | Add, toggle, weight, and inspect every rule alongside its live residual status.                                                                                                                        |
| **Script**                           | View and edit the entire model as concise, readable `.pcad` / `.tcad` text. Visual edits and script edits stay in sync.                                                                                |
| **Solve & Path**                     | Run the solver, inspect convergence and degrees of freedom, switch scenarios, and scrub interpolated scenario paths.                                                                                   |

Navigate the 3D viewport by dragging to orbit, scrolling to zoom toward the cursor, using arrow keys or standard number-key views, pressing `F` to frame or `R` to reset, or clicking the corner axis gizmo.

---

## Who Will Find It Useful

- **UI & Design Systems Teams**: Build accessible light, dark, and brand-variant colour palettes that mathematically satisfy WCAG/APCA contrast and sRGB gamut rules, then export production CSS and W3C Design Tokens.
- **Engineers & Makers**: Prototype 3D linkages, trusses, origami pleats, and kinematic mechanisms from dimensions and inequalities before moving to heavyweight CAD.
- **Educators & Students**: Explore degrees of freedom, over-constraint, least-squares compromise, and perceptual colour geometry interactively.
- **Developers & Technical Writers**: Embed interactive `<point-cad>` sketches directly inside documentation pages or automate theme/geometry builds from the command line.

---

## Privacy & Offline Use

Point CAD and Theme CAD run **100% locally in your browser** as an installable Progressive Web App (PWA). Your sketches, colour palettes, templates, and exported files are never uploaded to a server. Once loaded, the app works completely offline and supports opening `.pcad`, `.tcad`, and `.themecad.js` files directly from your computer.

---

## Links

- **Launch Theme CAD / Point CAD**: [pcad.cognotik.com](https://pcad.cognotik.com/)
- **Interactive 3D Geometry Demo**: [pcad.cognotik.com/demo/](https://pcad.cognotik.com/demo/)
- **Narrated Video Demo Series**: [tools.cognotik.com/tools/point-cad/demo/series/](https://tools.cognotik.com/tools/point-cad/demo/series/)
- **Source Code & Documentation**: [github.com/SimiaCryptus/point-cad](https://github.com/SimiaCryptus/point-cad)
- **All Cognotik Tools**: [tools.cognotik.com](https://tools.cognotik.com)
