import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Real-model bridge world, built from the artist GLBs in Models/ (optimized
// into public/game-assets/bridge/: textures resized, meshopt-compressed,
// dense scanned meshes simplified — see commit notes). The modular pieces
// (floor tile, wall, pillar, plant, rocks, crate) are merged per segment
// into a handful of meshes, then the segment is cloned and recycled
// endlessly, exactly like the procedural bridge it replaces. Until the
// core pieces arrive (or if a file fails), the procedural bridge in
// bridge.js stays visible — this module reports ready() when it can take
// over. Decoration only: gameplay/collision never read this geometry.

const BASE = import.meta.env.BASE_URL + "game-assets/bridge/";
const SEG_LEN = 8;
const SEG_COUNT = 8;
const TOTAL = SEG_LEN * SEG_COUNT;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Snapshot every mesh of a loaded scene as {geometry, material, matrix}
// in world space, plus the overall bounds.
function partsOf(scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((o) => {
    if (o.isMesh)
      parts.push({ geometry: o.geometry, material: o.material, matrix: o.matrixWorld.clone() });
  });
  const box = new T.Box3().setFromObject(scene);
  return { parts, box, size: box.getSize(new T.Vector3()) };
}

// The optimized GLBs use KHR_mesh_quantization: position/normal arrive as
// normalized integer attributes, and BufferGeometry.applyMatrix4() writes
// transformed values back through them — clamping every vertex into a
// ±1 cube (the "all pieces stacked in a tower" bug). Convert every
// attribute to plain Float32 before transforming/merging.
function toFloatGeometry(geometry) {
  const g = geometry.clone();
  for (const [name, attr] of Object.entries(g.attributes)) {
    if (attr.array instanceof Float32Array && !attr.normalized) continue;
    const values = new Float32Array(attr.count * attr.itemSize);
    for (let i = 0; i < attr.count; i++)
      for (let c = 0; c < attr.itemSize; c++)
        values[i * attr.itemSize + c] = attr.getComponent(i, c);
    g.setAttribute(name, new T.BufferAttribute(values, attr.itemSize));
  }
  return g;
}

// Build one Group from parts placed by each placement matrix. Geometries
// sharing a material are merged, so a 90-tile floor is a single mesh.
// `normalize` maps the model's own bounds to bottom-centre origin first.
function buildInstance({ parts, box }, placements, normalize) {
  const byMaterial = new Map();
  for (const part of parts) {
    const list = byMaterial.get(part.material) || [];
    for (const placement of placements) {
      const m = new T.Matrix4().multiplyMatrices(placement, normalize).multiply(part.matrix);
      const g = toFloatGeometry(part.geometry).applyMatrix4(m);
      g.boundingBox = null;
      g.boundingSphere = null;
      list.push(g);
    }
    byMaterial.set(part.material, list);
  }
  const group = new T.Group();
  for (const [material, geometries] of byMaterial) {
    const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    geometries.forEach((g, i) => { if (merged !== g && i) g.dispose?.(); });
    if (merged) group.add(new T.Mesh(merged, material));
  }
  return group;
}

const mat4 = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) =>
  new T.Matrix4().compose(
    new T.Vector3(x, y, z),
    new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)),
    new T.Vector3(sx, sy, sz),
  );

// Matrix that recentres a model: bottom-centre at origin, uniform scale s.
function normalizeMatrix({ box, size }, s = 1) {
  const c = box.getCenter(new T.Vector3());
  return new T.Matrix4().compose(
    new T.Vector3(-c.x * s, -box.min.y * s, -c.z * s),
    new T.Quaternion(),
    new T.Vector3(s, s, s),
  );
}

export function createModelWorld(scene) {
  const group = new T.Group();
  group.name = "model-bridge-world";
  group.visible = false;
  scene.add(group);
  const rand = rng(987123);
  let coreReady = false;
  let disposed = false;
  const loaded = [];
  const crates = [];

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const load = async (name) => partsOf((await loader.loadAsync(BASE + name)).scene);

  (async () => {
    const [floor, wall, pillar, plant, rocks, crate] = await Promise.allSettled([
      load("floor.glb"), load("wall.glb"), load("pillar.glb"),
      load("plant.glb"), load("rocks.glb"), load("crate.glb"),
    ]).then((r) => r.map((x) => (x.status === "fulfilled" ? x.value : null)));
    if (disposed) return;
    if (!floor || !wall || !pillar) return; // keep procedural fallback
    loaded.push(floor, wall, pillar, plant, rocks, crate);

    // ---- one merged segment, cloned for the whole endless run ----
    const segment = new T.Group();

    // Floor: the artist floor tile, gridded across the deck.
    {
      const cols = 9, rows = 10, tw = 7.2 / cols, td = SEG_LEN / rows;
      const placements = [];
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++)
          placements.push(mat4((i - (cols - 1) / 2) * tw, -0.16, (j - (rows - 1) / 2) * td,
            (i + j) % 2 ? Math.PI / 2 : 0, tw / floor.size.x, 1, td / floor.size.z));
      segment.add(buildInstance(floor, placements, normalizeMatrix(floor)));
    }
    // Side walls: wall chunks tiled along both edges.
    {
      const placements = [];
      for (const side of [-1, 1])
        for (let j = 0; j < 7; j++)
          // wall length runs along its local X; the Y-rotation maps it
          // onto Z. Height scale 1.7 → ~0.83 m, thickness stays ~0.25 m.
          placements.push(mat4(side * 3.85, 0, -3.45 + j * 1.15, Math.PI / 2,
            1.15 / wall.size.x, 1.7, 1.06));
      segment.add(buildInstance(wall, placements, normalizeMatrix(wall)));
    }
    // Pillars flanking the segment entrance.
    {
      const s = 2.35 / pillar.size.y;
      segment.add(buildInstance(pillar, [mat4(-3.85, 0, -3.3), mat4(3.85, 0, -3.3, Math.PI)],
        normalizeMatrix(pillar, s)));
    }
    // Plants + rocks outside the walls, crate storytelling on the deck.
    if (plant) {
      const s = 1.05 / plant.size.y;
      segment.add(buildInstance(plant, [
        mat4(-4.8, 0, -1.6 - rand() * 3, rand() * 6.3), mat4(4.8, 0, 0.8 + rand() * 3, rand() * 6.3),
        mat4(4.9, 0, -3 + rand() * 2, rand() * 6.3),
      ], normalizeMatrix(plant, s)));
    }
    if (rocks) {
      const s = 1.5 / rocks.size.x;
      segment.add(buildInstance(rocks, [
        mat4(-4.9, 0, 1 + rand() * 3, rand() * 6.3), mat4(4.9, 0, -2.4 + rand() * 2, rand() * 6.3),
      ], normalizeMatrix(rocks, s)));
    }
    if (crate) segment.add(buildInstance(crate, [mat4(2.95, 0, 2.4, 0.5)], normalizeMatrix(crate, 0.85 / crate.size.y)));

    const segments = [];
    for (let i = 0; i < SEG_COUNT; i++) {
      const clone = i === 0 ? segment : segment.clone();
      group.add(clone); segments.push(clone);
    }

    // ---- far vista: temple-valley backdrop + two tall pillars ----
    const bgTex = new T.TextureLoader().load(BASE + "temple-valley.jpg", (t) => {
      t.colorSpace = T.SRGBColorSpace;
    });
    const backdrop = new T.Mesh(
      new T.PlaneGeometry(150, 62),
      new T.MeshBasicMaterial({ map: bgTex, fog: false }),
    );
    backdrop.position.set(0, 17, -66);
    group.add(backdrop);
    const vista = buildInstance(pillar, [mat4(-3.4, 0, 0), mat4(3.4, 0, 0, Math.PI)], normalizeMatrix(pillar, 4.4 / pillar.size.y));
    vista.position.set(0, 0, -47);
    group.add(vista);

    // ---- jump-obstacle crates (runner positions these per course row) ----
    if (crate)
      for (let i = 0; i < 5; i++) {
        const c = buildInstance(crate, [mat4(0, 0, 0)], normalizeMatrix(crate, 0.82 / crate.size.y));
        c.visible = false;
        group.add(c); crates.push(c);
      }

    world.segments = segments;
    coreReady = true;
    group.visible = world.visibleWanted;
  })().catch(() => { /* procedural fallback stays */ });

  // ---- Pirate adventure map: ambient island world around the bridge ----
  // The supplied map is one long cartoon island (stone road, water, palms,
  // pirate props). Scaled so its long axis becomes a 72 m loop, road
  // centred under the bridge and ground just below deck level, two copies
  // scroll and wrap endlessly beside/under the stone bridge.
  const MAP_LEN = 72;
  let mapCopies = null;
  (async () => {
    try {
      const gltf = await loader.loadAsync(BASE + "pirate-map.glb");
      if (disposed) return;
      const mapScene = gltf.scene;
      const pivot = new T.Group();
      pivot.add(mapScene);
      let box = new T.Box3().setFromObject(pivot);
      let size = box.getSize(new T.Vector3());
      if (size.x > size.z) {
        mapScene.rotation.y = Math.PI / 2; // long axis onto Z
        pivot.updateMatrixWorld(true);
        box = new T.Box3().setFromObject(pivot);
        size = box.getSize(new T.Vector3());
      }
      // Road surface from the map's own road pieces (daolu = road,
      // dimian = ground in the source file). The road box — not the
      // terrain's — sets ground level and centre: terrain tiles include
      // raised ground that would leave the bridge floating ~2 m up.
      const roadBox = new T.Box3();
      const groundBox = new T.Box3();
      let foundRoad = false;
      mapScene.traverse((o) => {
        const label = `${o.name} ${o.parent?.name || ""}`;
        if (!o.isMesh) return;
        if (/daolu/i.test(label)) {
          roadBox.union(new T.Box3().setFromObject(o));
          foundRoad = true;
        } else if (/dimian/i.test(label)) groundBox.union(new T.Box3().setFromObject(o));
      });
      const alignBox = foundRoad ? roadBox : groundBox;
      const s = MAP_LEN / size.z;
      const centerX = !alignBox.isEmpty()
        ? (alignBox.min.x + alignBox.max.x) / 2
        : (box.min.x + box.max.x) / 2;
      const groundY = !alignBox.isEmpty() ? alignBox.max.y : box.min.y;
      pivot.scale.setScalar(s);
      pivot.position.set(-centerX * s, -groundY * s - 0.3, -box.max.z * s);
      const holder = new T.Group();
      holder.add(pivot);
      mapCopies = [holder, holder.clone()];
      mapCopies.forEach((c) => group.add(c));
    } catch { /* bridge world works without the island layer */ }
  })();

  const world = {
    group,
    crates,
    segments: null,
    visibleWanted: false,
    ready: () => coreReady,
    crateReady: () => crates.length > 0,
    setVisible(v) {
      world.visibleWanted = v;
      group.visible = v && coreReady;
      if (!v) crates.forEach((c) => (c.visible = false));
    },
    update(distance) {
      if (mapCopies) {
        const off = ((distance % MAP_LEN) + MAP_LEN) % MAP_LEN;
        mapCopies[0].position.z = 10 + off;
        mapCopies[1].position.z = 10 + off - MAP_LEN;
      }
      if (!world.segments) return;
      for (let i = 0; i < SEG_COUNT; i++) {
        const wrapped = (((i * SEG_LEN - distance) % TOTAL) + TOTAL) % TOTAL;
        world.segments[i].position.z = 8 - wrapped;
      }
    },
    dispose() {
      disposed = true;
      group.traverse((o) => {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (!m) return;
          Object.values(m).forEach((t) => t?.isTexture && t.dispose());
          m.dispose();
        });
      });
      scene.remove(group);
    },
  };
  return world;
}
