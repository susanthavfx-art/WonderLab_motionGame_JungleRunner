import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Procedural "Jungle Temple Stone Bridge" — modelled in code from the
// WonderLab Motion Jungle Run reference boards. No external GLB is needed:
// floor tiles, side walls, rune pillars, stairs, crates, plants and rocks
// are modular pieces built from generated geometry + canvas PBR-style maps
// (albedo with mossy cracks, bump, emissive rune). Gameplay / collision
// never read this geometry — it is decoration only, like the road texture.

const SEG_LEN = 8; // one modular bridge segment (matches the 8 m board)
const SEG_COUNT = 8; // recycled endlessly along -z
const TOTAL = SEG_LEN * SEG_COUNT;

// Deterministic PRNG so every player sees the same hand-placed-looking bridge.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) draw(ctx, size);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const STONE_TONES = ["#b49b6d", "#a98f62", "#bfa678", "#a0865c", "#b39a6e"];

// Warm sandstone tiles, dark cracks, moss creeping into the joints.
function stoneTexture(seed, tiles = 4, moss = 0.55) {
  const rand = rng(seed);
  return canvas(512, (g, S) => {
    g.fillStyle = "#5f5138";
    g.fillRect(0, 0, S, S);
    const t = S / tiles;
    for (let y = 0; y < tiles; y++)
      for (let x = -1; x < tiles + 1; x++) {
        const ox = x * t + (y % 2) * (t / 2);
        g.fillStyle = STONE_TONES[Math.floor(rand() * STONE_TONES.length)];
        g.fillRect(ox + 3, y * t + 3, t - 6, t - 6);
        // chisel shading + hairline cracks
        g.fillStyle = "rgba(255,240,200,.14)";
        g.fillRect(ox + 3, y * t + 3, t - 6, 5);
        g.strokeStyle = "rgba(90,72,44,.35)";
        g.beginPath();
        let px = ox + t * (0.2 + rand() * 0.5), py = y * t + 8;
        g.moveTo(px, py);
        for (let i = 0; i < 3; i++) g.lineTo(px += (rand() - 0.5) * 26, py += t / 4);
        g.stroke();
        g.fillStyle = "rgba(70,58,36,.18)";
        for (let i = 0; i < 5; i++) g.fillRect(ox + rand() * t, y * t + rand() * t, 3, 3);
      }
    // moss in the joints
    for (let i = 0; i < 260 * moss; i++) {
      const onRow = rand() > 0.5;
      const x = rand() * S, y = onRow ? Math.round(rand() * tiles) * t + (rand() - 0.5) * 9 : rand() * S;
      g.fillStyle = `rgba(${52 + rand() * 30},${110 + rand() * 45},${42 + rand() * 22},${0.5 + rand() * 0.5})`;
      g.beginPath(); g.arc(x, onRow ? y : Math.round(y / t) * t, 2 + rand() * 5, 0, 7); g.fill();
    }
  });
}

function bumpTexture(seed) {
  const rand = rng(seed);
  const tex = canvas(256, (g, S) => {
    g.fillStyle = "#808080"; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++) {
      const v = 96 + Math.floor(rand() * 64);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rand() * S, rand() * S, 2 + rand() * 7, 2 + rand() * 4);
    }
  });
  tex.colorSpace = T.NoColorSpace;
  return tex;
}

// Glowing cyan spiral rune, as on the reference pillars (emissive map).
function runeTexture() {
  return canvas(256, (g, S) => {
    g.fillStyle = "#20241f"; g.fillRect(0, 0, S, S);
    g.strokeStyle = "#00cfff"; g.lineWidth = 13; g.lineCap = "round";
    g.shadowColor = "#29d8ff"; g.shadowBlur = 22;
    g.strokeRect(48, 48, S - 96, S - 96);
    g.beginPath(); // spiral
    for (let a = 0; a < Math.PI * 5.2; a += 0.08) {
      const r = 8 + a * 6.4, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      a === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = "#aef4ff"; g.shadowBlur = 14;
    g.beginPath(); g.arc(S / 2, S / 2, 7, 0, 7); g.fill();
  });
}

function crateTexture() {
  return canvas(256, (g, S) => {
    g.fillStyle = "#b06f2e"; g.fillRect(0, 0, S, S);
    const rand = rng(77);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(90,48,10,${rand() * 0.18})`; g.fillRect(rand() * S, rand() * S, 22, 2); }
    g.strokeStyle = "#7c4517"; g.lineWidth = 20; g.strokeRect(10, 10, S - 20, S - 20);
    g.lineWidth = 16; g.beginPath();
    g.moveTo(14, 14); g.lineTo(S - 14, S - 14); g.moveTo(S - 14, 14); g.lineTo(14, S - 14); g.stroke();
    g.fillStyle = "#5d3410";
    for (const [x, y] of [[18, 18], [S - 18, 18], [18, S - 18], [S - 18, S - 18]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
  });
}

// Leaf shape (banana-leaf silhouette) shared by every plant.
function leafGeometry() {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.22, 0.25, 0.26, 0.65, 0, 1);
  s.bezierCurveTo(-0.26, 0.65, -0.22, 0.25, 0, 0);
  return new T.ShapeGeometry(s, 5);
}

export function createBridge(scene) {
  const rand = rng(20261201);
  const textures = [];
  const tex = (t, rx = 1, ry = 1) => { t.repeat.set(rx, ry); textures.push(t); return t; };

  const deckTex = tex(stoneTexture(11, 4), 1, 1);
  const wallTex = tex(stoneTexture(23, 3), 3, 1);
  const pillarTex = tex(stoneTexture(37, 2, 0.35), 1, 1);
  const bump = tex(bumpTexture(5), 2, 2);
  const rune = tex(runeTexture());
  const crateTex = tex(crateTexture());

  const stone = (map, extra = {}) => new T.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 0.6, roughness: 0.94, ...extra });
  const mats = {
    deck: stone(deckTex),
    wall: stone(wallTex),
    pillar: stone(pillarTex),
    moss: new T.MeshStandardMaterial({ color: "#4d8a34", roughness: 1 }),
    mossLight: new T.MeshStandardMaterial({ color: "#6fae42", roughness: 1 }),
    leaf: new T.MeshStandardMaterial({ color: "#3e9234", roughness: 0.85, side: T.DoubleSide }),
    leafLight: new T.MeshStandardMaterial({ color: "#67b83e", roughness: 0.85, side: T.DoubleSide }),
    rock: new T.MeshStandardMaterial({ color: "#8d8577", roughness: 1, flatShading: true }),
    rune: new T.MeshStandardMaterial({ color: "#0b2027", emissive: "#19c8ff", emissiveMap: rune, emissiveIntensity: 2.2, map: rune, roughness: 0.4 }),
    crate: new T.MeshStandardMaterial({ map: crateTex, roughness: 0.85 }),
    gold: new T.MeshStandardMaterial({ color: "#f5b921", emissive: "#8a5200", emissiveIntensity: 0.35, metalness: 0.75, roughness: 0.3 }),
    portal: new T.MeshBasicMaterial({ color: "#25c9ff", transparent: true, opacity: 0.75, side: T.DoubleSide }),
  };

  const group = new T.Group();
  group.name = "jungle-temple-bridge";
  scene.add(group);
  const leafGeo = leafGeometry();
  const blobGeo = new T.IcosahedronGeometry(0.5, 1);
  const rockGeo = new T.DodecahedronGeometry(0.42, 0);

  function add(parent, geo, material, x, y, z, sx = 1, sy = 1, sz = 1) {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    parent.add(m); return m;
  }
  const rbox = (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, r);

  function plant(parent, x, z, s) {
    const p = new T.Group(); p.position.set(x, 0, z); p.rotation.y = rand() * 6.28;
    for (let i = 0; i < 7; i++) {
      const leaf = add(p, leafGeo, i % 2 ? mats.leaf : mats.leafLight, 0, 0.05, 0, s, s * (0.8 + rand() * 0.5), s);
      leaf.rotation.set(-0.5 - rand() * 0.65, (i / 7) * 6.28, 0, "YXZ");
    }
    parent.add(p); return p;
  }

  function pillar(parent, x, z) {
    const p = new T.Group(); p.position.set(x, 0, z);
    add(p, rbox(1.25, 0.32, 1.25), mats.wall, 0, 0.16, 0);           // plinth
    add(p, rbox(1.02, 1.85, 1.02), mats.pillar, 0, 1.24, 0);          // column
    add(p, rbox(1.22, 0.3, 1.22), mats.wall, 0, 2.3, 0);              // cap
    add(p, blobGeo, mats.moss, 0, 2.5, 0, 2.2, 0.55, 2.2);            // mossy top
    add(p, blobGeo, mats.mossLight, 0.3, 2.42, 0.2, 1.2, 0.4, 1.2);
    const inner = x < 0 ? 0.53 : -0.53;
    for (const [px, pz, ry] of [[0, 0.53, 0], [inner, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2]]) {
      const plate = add(p, new T.PlaneGeometry(0.66, 0.66), mats.rune, px, 1.3, pz);
      plate.rotation.y = ry;
    }
    for (let i = 0; i < 3; i++) // creeping moss blobs on the column
      add(p, blobGeo, mats.moss, (rand() - 0.5) * 0.9, 0.5 + rand() * 1.6, (rand() - 0.5) * 0.9, 0.55, 0.3, 0.55);
    parent.add(p); return p;
  }

  function segment(index) {
    const seg = new T.Group();
    add(seg, rbox(7.2, 0.5, SEG_LEN, 0.04), mats.deck, 0, -0.26, 0);  // deck slab
    for (const side of [-1, 1]) {
      add(seg, rbox(0.72, 0.95, SEG_LEN, 0.05), mats.wall, side * 3.85, 0.42, 0); // side wall
      for (let i = 0; i < 4; i++) // cap stones + moss between them
        add(seg, rbox(0.86, 0.24, 1.82, 0.05), mats.wall, side * 3.85, 1.0, -3 + i * 2);
      for (let i = 0; i < 6; i++)
        add(seg, blobGeo, i % 2 ? mats.moss : mats.mossLight, side * 3.85 + (rand() - 0.5) * 0.5, 1.14, -3.6 + rand() * 7.2, 0.7, 0.22, 0.7);
      pillar(seg, side * 3.85, -SEG_LEN / 2 + 0.7);
      plant(seg, side * 4.55, -1.5 - rand() * 4, 1.15);
      plant(seg, side * 4.4, 1.8 + rand() * 1.5, 0.85);
      add(seg, rockGeo, mats.rock, side * 4.5, 0.18, -3 + rand() * 6, 1, 0.7, 1).rotation.set(rand(), rand() * 3, rand());
      if ((index + (side > 0 ? 1 : 0)) % 3 === 0) // storytelling crate, off the lanes
        add(seg, rbox(0.85, 0.85, 0.85, 0.03), mats.crate, side * 2.95, 0.43, 2.4).rotation.y = rand() * 0.5;
    }
    group.add(seg); return seg;
  }

  const segments = Array.from({ length: SEG_COUNT }, (_, i) => segment(i));

  // --- Temple gate with entrance stairs at the far end (the goal vista) ---
  const gate = new T.Group(); gate.position.set(0, 0, -54);
  for (let i = 0; i < 4; i++) // entrance stairs
    add(gate, rbox(6.4 - i * 0.4, 0.28, 0.9, 0.03), mats.wall, 0, 0.14 + i * 0.27, 3.4 - i * 0.85);
  for (const side of [-1, 1]) {
    pillar(gate, side * 3.4, 0.4);
    add(gate, rbox(1.5, 4.6, 1.5, 0.06), mats.pillar, side * 2.6, 2.3 + 1.1, -1.6);
    add(gate, blobGeo, mats.moss, side * 2.6, 4.8 + 1.1, -1.6, 3, 0.6, 3);
  }
  add(gate, rbox(7.4, 1.1, 1.7, 0.06), mats.wall, 0, 5.6, -1.6);      // lintel
  add(gate, rbox(2.2, 1.5, 1.2, 0.06), mats.pillar, 0, 6.8, -1.6);    // crown block
  const portal = add(gate, new T.PlaneGeometry(2.5, 3.6), mats.portal, 0, 2.9, -1.55);
  const portalLight = new T.PointLight("#38cfff", 18, 13); portalLight.position.set(0, 2.6, -0.6); gate.add(portalLight);
  plant(gate, -4.6, 3.4, 1.5); plant(gate, 4.6, 3.2, 1.4); plant(gate, -4.2, -0.6, 1.1); plant(gate, 4.3, -0.4, 1.2);
  group.add(gate);

  return {
    group,
    materials: mats,
    update(distance, time = 0) {
      for (let i = 0; i < SEG_COUNT; i++) {
        const wrapped = (((i * SEG_LEN - distance) % TOTAL) + TOTAL) % TOTAL;
        segments[i].position.z = 8 - wrapped;
      }
      portal.material.opacity = 0.6 + Math.sin(time * 2.4) * 0.18;
      portalLight.intensity = 16 + Math.sin(time * 2.4) * 5;
    },
    setVisible(v) { group.visible = v; },
    dispose() { textures.forEach((t) => t.dispose()); },
  };
}
