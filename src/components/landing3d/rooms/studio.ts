import * as THREE from 'three';
import type { RoomDefinition } from '../engine/types';

/** One neon bar per Musaix pillar color, in pillar order. */
const PILLAR_COLORS = [0xa855f7, 0x14b8a6, 0x3b82f6, 0xf97316, 0xec4899];

/**
 * The studio: ported from CypherStudio's procedural room (concrete floor,
 * acoustic wood wall, glass partition, console with VU meters, monitors,
 * boom mics, hype particles) with the noir lighting retuned to Musaix purple,
 * cyan and magenta, plus five neon pillar bars. No image files.
 */
export const studioRoom: RoomDefinition = {
  id: 'studio',
  name: 'The studio',
  atmosphere: { background: 0x080b14, fogDensity: 0.045, environmentIntensity: 0.35 },
  camera: {
    startPos: [0, 3.1, 8.4],
    startTarget: [0, 1.45, -1.8],
    endPos: [0, 1.75, 2.6],
    endTarget: [0, 1.65, -2.4],
  },
  build(root, kit) {
    const { shadows, softwareGl, textures, track } = kit;

    // ---- lighting: CypherStudio "noir" theme ----
    const key = new THREE.DirectionalLight(0xdbe6ff, 1.25);
    key.position.set(4, 5, 4);
    key.castShadow = shadows;
    if (shadows) {
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 20;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
      const d = 6;
      Object.assign(key.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    }
    root.add(key);
    root.add(new THREE.HemisphereLight(0x7890b0, 0x1b1f28, 0.45));
    const point = (color: number, intensity: number, distance: number, x: number, y: number, z: number) => {
      const light = new THREE.PointLight(color, intensity, distance, 1.6);
      light.position.set(x, y, z);
      root.add(light);
    };
    point(0xa855f7, 38, 18, -5, 2.8, -2);
    point(0x22d3ee, 34, 18, 5, 2.8, -2);
    point(0xec4899, 22, 14, 0, 3.4, -5);
    const cove = new THREE.DirectionalLight(0xf59e0b, 0.45);
    cove.position.set(0, 4.8, -4.5);
    root.add(cove);
    const spot = new THREE.SpotLight(0xffffff, 60, 16, Math.PI / 7, 0.35, 1.2);
    spot.position.set(0, 4.5, 1);
    spot.target.position.set(0, 1.4, -1.8);
    root.add(spot, spot.target);

    // ---- architecture ----
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ map: textures.concrete(), roughness: 0.3, metalness: 0.15 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = shadows;
    root.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x0c0f16, roughness: 0.85 }));
    ceiling.position.y = 5.2;
    ceiling.rotation.x = Math.PI / 2;
    root.add(ceiling);

    const softbox = new THREE.Mesh(
      new THREE.BoxGeometry(7, 0.15, 4),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xb9c6ff, emissiveIntensity: 0.45, roughness: 0.9 }),
    );
    softbox.position.set(0, 5.0, 0);
    root.add(softbox);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x121722, roughness: 0.9 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(20, 5.2, 0.5), wallMat);
    backWall.position.set(0, 2.6, -7.5);
    backWall.receiveShadow = shadows;
    root.add(backWall);

    const slats = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.12, 4.4, 0.15),
      new THREE.MeshStandardMaterial({ map: textures.wood('#2c1a18', '#150b0a'), roughness: 0.45, metalness: 0.05 }),
      42,
    );
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 42; i++) {
      m4.setPosition(-6.5 + i * 0.32, 2.4, -7.2);
      slats.setMatrixAt(i, m4);
    }
    slats.castShadow = shadows;
    root.add(slats);

    const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(14, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    coveStrip.position.set(0, 4.65, -7.1);
    root.add(coveStrip);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.2, metalness: 0.8 });
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(11, 3.8, 0.08),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: softwareGl ? 0.18 : 0.22,
        roughness: 0.05,
        metalness: 0.1,
        transmission: softwareGl ? 0 : 0.6,
        ior: 1.52,
        depthWrite: false,
      }),
    );
    glass.position.set(0, 2.1, 0.2);
    root.add(glass);
    const top = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.18, 0.25), frameMat);
    top.position.set(0, 4.0, 0.2);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.22, 0.25), frameMat);
    bottom.position.set(0, 0.11, 0.2);
    root.add(top, bottom);

    const sideGeo = new THREE.BoxGeometry(0.5, 5.2, 20);
    for (const x of [-9.8, 9.8]) {
      const side = new THREE.Mesh(sideGeo, wallMat);
      side.position.set(x, 2.6, 0);
      root.add(side);
    }

    // ---- desk, console, VU bridge, monitors ----
    const walnut = new THREE.MeshStandardMaterial({ map: textures.wood('#6b4226', '#3a200f'), roughness: 0.35, metalness: 0.05 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.3, metalness: 0.85 });

    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 1.8), walnut);
    tableTop.position.set(0, 0.88, 2.8);
    tableTop.castShadow = shadows;
    tableTop.receiveShadow = shadows;
    root.add(tableTop);

    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 1.1), new THREE.MeshStandardMaterial({ map: textures.mixingConsole(), roughness: 0.4, metalness: 0.3 }));
    desk.position.set(0, 0.98, 2.8);
    desk.rotation.x = 0.12;
    root.add(desk);

    const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.88, 16);
    for (const [x, z] of [[-1.9, 2.2], [1.9, 2.2], [-1.9, 3.4], [1.9, 3.4]]) {
      const leg = new THREE.Mesh(legGeo, metal);
      leg.position.set(x, 0.44, z);
      root.add(leg);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.15), metal);
    bridge.position.set(0, 1.14, 2.2);
    root.add(bridge);

    const vuGeo = new THREE.BoxGeometry(0.18, 0.08, 0.02);
    const vuMeters: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i < 5 ? 0x22c55e : i < 7 ? 0xeab308 : 0xef4444, transparent: true, opacity: 0.4 });
      const vu = new THREE.Mesh(vuGeo, mat);
      vu.position.set(-0.9 + i * 0.26, 1.14, 2.12);
      root.add(vu);
      vuMeters.push(vu);
    }

    const boxGeo = new THREE.BoxGeometry(0.48, 0.72, 0.42);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.3, metalness: 0.4 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.7 });
    const tweeterMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.9, emissive: 0x0369a1, emissiveIntensity: 0.6 });
    const tweeterGeo = new THREE.SphereGeometry(0.06, 16, 16);
    const wooferGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.06, 24);
    const monitor = (x: number, rotY: number) => {
      const m = new THREE.Group();
      m.add(new THREE.Mesh(boxGeo, boxMat));
      const tw = new THREE.Mesh(tweeterGeo, tweeterMat);
      tw.position.set(0, 0.18, 0.22);
      m.add(tw);
      const woofer = new THREE.Mesh(wooferGeo, coneMat);
      woofer.rotation.x = Math.PI / 2;
      woofer.position.set(0, -0.12, 0.22);
      m.add(woofer);
      m.position.set(x, 1.4, 2.4);
      m.rotation.y = rotY;
      root.add(m);
      return woofer;
    };
    const woofers = [monitor(-1.8, 0.35), monitor(1.8, -0.35)];

    // ---- boom-arm mics ----
    const micMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.25, metalness: 0.9 });
    const grilleMat = new THREE.MeshStandardMaterial({ color: 0xc4c7cc, roughness: 0.2, metalness: 0.95 });
    const popMat = new THREE.MeshStandardMaterial({ color: 0x111111, transparent: true, opacity: 0.7, roughness: 0.8 });
    const mic = (x: number, z: number, rotY: number) => {
      const g = new THREE.Group();
      const part = (geo: THREE.BufferGeometry, mat: THREE.Material, [px, py, pz]: [number, number, number], tilt = 0) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(px, py, pz);
        mesh.rotation.x = tilt;
        g.add(mesh);
        return mesh;
      };
      part(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 32), micMat, [0, 0.02, 0]).castShadow = shadows;
      part(new THREE.CylinderGeometry(0.022, 0.025, 1.35, 16), micMat, [0, 0.7, 0]);
      part(new THREE.SphereGeometry(0.045, 16, 16), micMat, [0, 1.38, 0]);
      part(new THREE.CylinderGeometry(0.016, 0.016, 0.5, 16), micMat, [0, 1.45, 0.18], -Math.PI / 6);
      part(new THREE.TorusGeometry(0.075, 0.012, 12, 24), micMat, [0, 1.55, 0.38], Math.PI / 4);
      part(new THREE.CylinderGeometry(0.038, 0.038, 0.18, 20), micMat, [0, 1.55, 0.38], Math.PI / 4);
      part(new THREE.CylinderGeometry(0.036, 0.036, 0.07, 20), grilleMat, [0, 1.62, 0.31], Math.PI / 4);
      part(new THREE.TorusGeometry(0.09, 0.008, 12, 24), micMat, [0, 1.64, 0.22], Math.PI / 4);
      part(new THREE.CircleGeometry(0.086, 24), popMat, [0, 1.64, 0.22], Math.PI / 4);
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      root.add(g);
    };
    mic(-1.1, -1.8, Math.PI / 8);
    mic(1.1, -1.8, -Math.PI / 8);

    // ---- five neon pillar bars ----
    const barGeo = new THREE.BoxGeometry(0.08, 3.6, 0.08);
    const neonBars = PILLAR_COLORS.map((color, i) => {
      const bar = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
      bar.position.set(-4 + i * 2, 2.1, -6.6);
      root.add(bar);
      const glow = new THREE.PointLight(color, 16, 8, 1.8);
      glow.position.set(-4 + i * 2, 2.1, -5.9);
      root.add(glow);
      return bar;
    });

    // ---- hype particles ----
    const count = softwareGl ? 120 : 350;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const palette = [0xfbbf24, 0xa855f7, 0x22d3ee, 0xec4899].map((c) => new THREE.Color(c));
    const respawn = (i: number, y: number) => {
      pos[i * 3] = (Math.random() - 0.5) * 8;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = -2 + (Math.random() - 0.5) * 5;
    };
    for (let i = 0; i < count; i++) {
      respawn(i, Math.random() * 4);
      vel[i * 3] = (Math.random() - 0.5) * 0.02;
      vel[i * 3 + 1] = 0.01 + Math.random() * 0.03;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.02;
      const c = palette[Math.floor(Math.random() * palette.length)];
      col.set([c.r, c.g, c.b], i * 3);
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({ size: 0.06, vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    root.add(particles);

    // Shared geometries are freed once each, through the tracker.
    [legGeo, vuGeo, boxGeo, tweeterGeo, wooferGeo, sideGeo, barGeo].forEach(track);

    return {
      update({ time, motion, bass, overall }) {
        const kick = 1 + bass * 0.28;
        for (const w of woofers) w.scale.set(kick, kick, 1 + bass * 0.45);
        const lit = Math.floor(overall * vuMeters.length * 1.5);
        vuMeters.forEach((vu, idx) => {
          const on = idx <= lit;
          vu.material.opacity = on ? 1 : 0.2;
          vu.scale.set(1, on ? 1.2 : 0.4, 1);
        });
        neonBars.forEach((bar, i) => {
          (bar.material as THREE.MeshBasicMaterial).opacity = 0.65 + 0.3 * Math.sin(time * 1.4 + i * 1.1) * motion + bass * 0.2;
        });
        for (let i = 0; i < count; i++) {
          pos[i * 3] += vel[i * 3] * motion;
          pos[i * 3 + 1] += vel[i * 3 + 1] * motion;
          pos[i * 3 + 2] += vel[i * 3 + 2] * motion;
          if (pos[i * 3 + 1] > 5) respawn(i, 0.2);
        }
        particleGeo.attributes.position.needsUpdate = true;
      },
    };
  },
};
