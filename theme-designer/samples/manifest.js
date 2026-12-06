// Catalog of built-in Point-CAD (.pcad) and ThemeCAD samples for UI browsing.

export const PCAD_SAMPLES = [
  {
    id: 'truss',
    name: 'Roof Truss',
    path: '../demo/truss.pcad',
    category: 'Structures',
    description:
      '3D roof truss with locked beam length, free pitch angle, min/max objectives, and a parallel() macro.',
  },
  {
    id: 'tetrahedron',
    name: 'Regular Tetrahedron',
    path: '../samples/tetrahedron.pcad',
    category: 'Polyhedra',
    description:
      'Four unanchored points constrained by 6 equal edges — demonstrates 3D solving and rigid-body gauge fixing.',
  },
  {
    id: 'octahedron',
    name: 'Regular Octahedron',
    path: '../samples/octahedron.pcad',
    category: 'Polyhedra',
    description:
      'Six vertices with 12 equal edges and a free shared diagonal variable solved to edge × √2.',
  },
  {
    id: 'icosahedron',
    name: 'Regular Icosahedron',
    path: '../samples/icosahedron.pcad',
    category: 'Polyhedra',
    description:
      'Twelve unanchored vertices and 30 equal edges — showcases Cauchy rigidity (0 internal DOF) with rigid-body gauge fixing.',
  },
  {
    id: 'four-bar',
    name: 'Four-Bar Linkage',
    path: '../samples/four-bar.pcad',
    category: 'Mechanisms',
    description:
      'Crank-rocker mechanism solved across 3 crank-angle scenarios (0°, 60°, 120°) with live transmission angle.',
  },
  {
    id: 'parallelogram-lift',
    name: 'Parallelogram Lift',
    path: '../samples/parallelogram-lift.pcad',
    category: 'Mechanisms',
    description:
      'Level-platform lift using a hygienic midpoint() macro across low (30°) and high (70°) elevation scenarios.',
  },
  {
    id: 'strandbeest-leg',
    name: 'Strandbeest Walking Leg',
    path: '../samples/strandbeest-leg.pcad',
    category: 'Mechanisms',
    description:
      'Theo Jansen’s 11-bar "holy numbers" kinetic linkage solved across 4 crank phases showing the flat-bottom walking stride.',
  },
  {
    id: 'stewart-platform',
    name: 'Stewart Hexapod Platform',
    path: '../samples/stewart-platform.pcad',
    category: 'Robotics',
    description:
      '6-DOF parallel hexapod forward kinematics solved from 6 linear actuator lengths across neutral, heave, pitch, and twist poses.',
  },
  {
    id: 'delta-robot',
    name: 'Delta Pick-and-Place Robot',
    path: '../samples/delta-robot.pcad',
    category: 'Robotics',
    description:
      '3-DOF parallel Delta robot inverse kinematics using a reusable deltaArm() macro to solve shoulder servo angles across 4 waypoints.',
  },
  {
    id: 'robot-arm-ik',
    name: '3-DOF Articulated Robot Arm',
    path: '../samples/robot-arm-ik.pcad',
    category: 'Robotics',
    description:
      '3D elbow-up robotic arm across 4 spatial waypoints with a closed-loop patrol path and all-pairs state grid for random-walk motion.',
  },
  {
    id: 'antagonistic-arm',
    name: 'Antagonistic Tendon Arm (5 Poses)',
    path: '../samples/antagonistic-arm.pcad',
    category: 'Robotics',
    description:
      'Two-bone humerus/forearm driven by deltoid and biceps muscles across 5 non-interpolating postures (10 pairwise transitions).',
  },
  {
    id: 'continuum-spine',
    name: '3D Cable-Driven Continuum Spine (5 Postures)',
    path: '../samples/continuum-spine.pcad',
    category: 'Robotics',
    description:
      'Two stacked ball-jointed rigid vertebrae actuated by 6 longitudinal muscles across neutral, bow, arch, S-curve, and 3D spiral postures.',
  },
  {
    id: 'pneumatic-biped-leg',
    name: 'Pneumatic Muscle Biped Leg (5 Gait Modes)',
    path: '../samples/pneumatic-biped-leg.pcad',
    category: 'Robotics',
    description:
      'Three-bone femur/tibia/foot leg driven by hip flexor, hamstring, and calf muscles across stand, crouch, high-kick, push-off, and tuck-jump.',
  },
  {
    id: 'tendon-finger',
    name: '3-Phalanx Tendon Finger (5 Grip Modes)',
    path: '../samples/tendon-finger.pcad',
    category: 'Robotics',
    description:
      'Three articulated phalanx bones actuated by independent MCP/PIP/DIP tendons across flat, hook, pinch, power-fist, and poised-arc modes.',
  },
  {
    id: 'tendon-tentacle',
    name: 'Routed-Tendon Continuum Tentacle (5 Modes)',
    path: '../samples/tendon-tentacle.pcad',
    category: 'Robotics',
    description:
      'Three-segment spine driven by continuous multi-segment routed tendons (dist A B + dist B C + dist C D == L) across C-curves and S-waves.',
  },
  {
    id: 'pulley-gantry-crane',
    name: '3D Pulley Cable Robot & Counterweight (5 Stations)',
    path: '../samples/pulley-gantry-crane.pcad',
    category: 'Robotics',
    description:
      'Four-tower 3D cable robot with continuous overhead loops and a 2:1 block-and-tackle counterweight equation (2 * dist T1 P + dist T1 CW == L).',
  },
  {
    id: 'marionette-wing',
    name: 'Bi-Articular Tendon Wing (5 Flight Phases)',
    path: '../samples/marionette-wing.pcad',
    category: 'Robotics',
    description:
      'Two-spar flapping wing coupling continuous tendon length with compound shoulder/elbow angle expressions across 5 avian flight phases.',
  },
  {
    id: 'scissor-jack',
    name: 'Pantograph Scissor Lift',
    path: '../samples/scissor-jack.pcad',
    category: 'Mechanisms',
    description:
      'Two-stage X-frame scissor lift with steep nonlinear elevation kinematics across stowed, low, mid, and extended scenarios.',
  },
  {
    id: 'crank-slider',
    name: 'Piston Crank-Slider Engine',
    path: '../samples/crank-slider.pcad',
    category: 'Mechanisms',
    description:
      'Angle-driven crank pin (circular arc) coupled to a sliding harmonic piston across 4 stroke phases with a closed-loop cycle.',
  },
  {
    id: 'origami-pleat',
    name: 'Origami V-Pleat Arch',
    path: '../samples/origami-pleat.pcad',
    category: 'Structures',
    description:
      'Rigid-foldable 3D origami arch hinged along a mountain crease, folding smoothly across flat, shallow, pitched, and steep states.',
  },
  {
    id: 'cantilever',
    name: 'Warren Cantilever Truss',
    path: '../samples/cantilever.pcad',
    category: 'Structures',
    description:
      'Two-bay parametric cantilever frame anchored to a wall with 3-4-5 diagonal bracing.',
  },
  {
    id: 'tripod',
    name: 'Camera Tripod',
    path: '../samples/tripod.pcad',
    category: 'Structures',
    description:
      'Symmetric 3-leg tripod with a minimum working-height inequality constraint (>= 115 mm).',
  },
  {
    id: 'guyed-mast',
    name: 'Guyed Radio Mast',
    path: '../samples/guyed-mast.pcad',
    category: 'Structures',
    description:
      'Vertical mast stabilized by 3 equal-length guy wires with a maximum cable-length inequality bound.',
  },
  {
    id: 'tensegrity-prism',
    name: '3-Strut Tensegrity Prism',
    path: '../samples/tensegrity-prism.pcad',
    category: 'Structures',
    description:
      'Floating top triangle suspended by cables and non-touching diagonal struts across relaxed, prestressed (~30° twist), and tall-tower scenarios.',
  },
  {
    id: 'geodesic-dome',
    name: '2V Geodesic Dome Cap',
    path: '../samples/geodesic-dome.pcad',
    category: 'Structures',
    description:
      '16-vertex, 35-strut spherical geodesic shell assembled with a 5-fold domeBay() macro and golden-ratio strut lengths.',
  },
];

export const THEME_SAMPLES = [
  {
    id: 'ui-theme',
    name: 'Point-CAD UI Theme (.themecad.js)',
    path: './ui-theme.themecad.js',
    description:
      'Dogfooded 12-theme OKLab palette (Blueprint, Forest, Synthwave, Terracotta, Amber CRT, Rosewood, Matcha, Solstice, Sakura, Dark, Light, High Contrast).',
  },
  {
    id: 'default-theme',
    name: 'Default Multi-Theme (.tcad)',
    path: './theme.tcad',
    description:
      'Full 6-theme OKLab palette (light, dark, dim, midnight, highContrast, paper) with live preview.',
  },
  {
    id: 'demo-palette',
    name: 'Demo Palette (.themecad.js)',
    path: './demo/palette.themecad.js',
    description:
      'JavaScript theme module with light/dark OKLab palettes, contrast floors, and shared accent chroma.',
  },
  {
    id: 'seasonal-palette',
    name: 'Four-Season Adaptive Theme (.tcad)',
    path: './samples/seasonal-palette.tcad',
    description:
      'Lightweight 8-token OKLab palette (spring, summer, autumn, winter) with a closed-loop seasonal path and fast all-pairs random-walk morphing.',
  },
];
