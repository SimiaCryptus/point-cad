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
];
