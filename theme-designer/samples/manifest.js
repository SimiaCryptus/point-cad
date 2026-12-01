// Catalog of built-in Point-CAD (.pcad) and ThemeCAD samples for UI browsing.

export const PCAD_SAMPLES = [
    {
        id: 'truss',
        name: 'Roof Truss',
        path: '../demo/truss.pcad',
        category: 'Structures',
        description: '3D roof truss with locked beam length, free pitch angle, min/max objectives, and a parallel() macro.',
    },
    {
        id: 'tetrahedron',
        name: 'Regular Tetrahedron',
        path: '../samples/tetrahedron.pcad',
        category: 'Polyhedra',
        description: 'Four unanchored points constrained by 6 equal edges — demonstrates 3D solving and rigid-body gauge fixing.',
    },
    {
        id: 'octahedron',
        name: 'Regular Octahedron',
        path: '../samples/octahedron.pcad',
        category: 'Polyhedra',
        description: 'Six vertices with 12 equal edges and a free shared diagonal variable solved to edge × √2.',
    },
    {
        id: 'four-bar',
        name: 'Four-Bar Linkage',
        path: '../samples/four-bar.pcad',
        category: 'Mechanisms',
        description: 'Crank-rocker mechanism solved across 3 crank-angle scenarios (0°, 60°, 120°) with live transmission angle.',
    },
    {
        id: 'parallelogram-lift',
        name: 'Parallelogram Lift',
        path: '../samples/parallelogram-lift.pcad',
        category: 'Mechanisms',
        description: 'Level-platform lift using a hygienic midpoint() macro across low (30°) and high (70°) elevation scenarios.',
    },
    {
        id: 'cantilever',
        name: 'Warren Cantilever Truss',
        path: '../samples/cantilever.pcad',
        category: 'Structures',
        description: 'Two-bay parametric cantilever frame anchored to a wall with 3-4-5 diagonal bracing.',
    },
    {
        id: 'tripod',
        name: 'Camera Tripod',
        path: '../samples/tripod.pcad',
        category: 'Structures',
        description: 'Symmetric 3-leg tripod with a minimum working-height inequality constraint (>= 115 mm).',
    },
    {
        id: 'guyed-mast',
        name: 'Guyed Radio Mast',
        path: '../samples/guyed-mast.pcad',
        category: 'Structures',
        description: 'Vertical mast stabilized by 3 equal-length guy wires with a maximum cable-length inequality bound.',
    },
];

export const THEME_SAMPLES = [
    {
        id: 'ui-theme',
        name: 'Point-CAD UI Theme (.themecad.js)',
        path: './ui-theme.themecad.js',
        description: 'Dogfooded 12-theme OKLab palette (Blueprint, Forest, Synthwave, Terracotta, Amber CRT, Rosewood, Matcha, Solstice, Sakura, Dark, Light, High Contrast).',
    },
    {
        id: 'default-theme',
        name: 'Default Multi-Theme (.tcad)',
        path: './theme.tcad',
        description: 'Full 6-theme OKLab palette (light, dark, dim, midnight, highContrast, paper) with live preview.',
    },
    {
        id: 'demo-palette',
        name: 'Demo Palette (.themecad.js)',
        path: './demo/palette.themecad.js',
        description: 'JavaScript theme module with light/dark OKLab palettes, contrast floors, and shared accent chroma.',
    },
];
