/**
 * 3D Workbench Model — Point CAD
 * A constraint-based 3D parametric geometry rig: machined drafting turntable
 * holding a glowing geodesic wireframe icosahedron with solved vertex nodes,
 * flanked by precision brass vernier caliper arms and an orbiting OKLab
 * chromatic ring.
 */
export default function createModel(THREE, opts = {}) {
  const accent = opts.accent ?? 0x38bdf8;
  const group = new THREE.Group();
  group.name = 'PointCadModel';

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1e2536,
    metalness: 0.7,
    roughness: 0.3,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdca84e,
    metalness: 0.88,
    roughness: 0.2,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.72,
    wireframe: true,
    roughness: 0.2,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.24,
    transparent: true,
    opacity: 0.32,
    roughness: 0.15,
  });

  // Machined circular drafting turntable base
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.1, 36), baseMat);
  platter.position.y = 0.05;
  group.add(platter);

  const bezelRing = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.018, 10, 36), brassMat);
  bezelRing.rotation.x = Math.PI / 2;
  bezelRing.position.y = 0.1;
  group.add(bezelRing);

  // Brass gimbal arch framing the parametric polyhedron
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.022, 10, 36, Math.PI),
    brassMat
  );
  arch.position.y = 0.52;
  group.add(arch);

  // Twin vertical brass caliper pillars
  for (const sx of [-0.46, 0.46]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.46, 12), brassMat);
    post.position.set(sx, 0.31, 0);
    group.add(post);

    // Caliper pointer pin aiming inward at polyhedron
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.12, 10), brassMat);
    pin.position.set(sx * 0.86, 0.56, 0);
    pin.rotation.z = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(pin);
  }

  // Parametric wireframe icosahedron + solved vertex spheres
  const polyGroup = new THREE.Group();
  polyGroup.position.set(0, 0.56, 0);
  group.add(polyGroup);

  const icoGeo = new THREE.IcosahedronGeometry(0.28, 0);
  const wireMesh = new THREE.Mesh(icoGeo, wireMat);
  polyGroup.add(wireMesh);

  const coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), coreMat);
  polyGroup.add(coreMesh);

  // Extract unique vertices from icosahedron for glowing constraint nodes
  const posAttr = icoGeo.attributes.position;
  const seen = new Set();
  const nodeGeo = new THREE.SphereGeometry(0.028, 10, 10);
  const nodeMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const dot = new THREE.Mesh(nodeGeo, nodeMat);
    dot.position.set(x, y, z);
    polyGroup.add(dot);
  }

  // Orbiting OKLab chromatic ring of 8 colour beads
  const colorRing = new THREE.Group();
  colorRing.position.set(0, 0.56, 0);
  colorRing.rotation.x = 0.42;
  colorRing.rotation.z = -0.22;
  group.add(colorRing);

  const oklchPalette = [
    0xf43f5e, 0xf97316, 0xfacc15, 0x34d399, 0x22d3ee, 0x3b82f6, 0x8b5cf6, 0xec4899,
  ];
  const beadGeo = new THREE.SphereGeometry(0.036, 12, 12);
  for (let i = 0; i < oklchPalette.length; i++) {
    const a = (i / oklchPalette.length) * Math.PI * 2;
    const bMat = new THREE.MeshStandardMaterial({
      color: oklchPalette[i],
      emissive: oklchPalette[i],
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    const bead = new THREE.Mesh(beadGeo, bMat);
    bead.position.set(Math.cos(a) * 0.39, 0, Math.sin(a) * 0.39);
    colorRing.add(bead);
  }

  return {
    group,
    animate(t, _dt, state = {}) {
      const speed = state.hovered || state.selected ? 2.1 : 0.8;
      polyGroup.rotation.y = t * 0.7 * speed;
      polyGroup.rotation.x = Math.sin(t * 0.5 * speed) * 0.35;
      const breathe = 1 + Math.sin(t * 2.2) * 0.045;
      polyGroup.scale.setScalar(breathe);

      colorRing.rotation.y = -t * 0.9 * speed;
    },
  };
}
