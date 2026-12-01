import { createObjectView } from "./assets/object-view.js";
import { createCharacterView } from "./assets/character-view.js";
import { createBridge } from "./assets/bridge.js";
import { createModelWorld } from "./assets/model-world.js";
import * as T from "three";
// Renderer only: all gameplay, scoring and timing live in runner-game.js.
export function createRunner(host) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return {
      draw() {},
      setBrand() {},
      error: "WebGL unavailable. Motion diagnostics still work.",
    };
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.fog = new T.Fog("#dfe8db", 28, 65);
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 70);
  camera.position.set(0, 5, 9);
  camera.lookAt(0, 1, -8);
  scene.add(new T.HemisphereLight("#ffffff", "#617b60", 3));
  const light = new T.DirectionalLight("#fff5d8", 3);
  light.position.set(4, 8, 5);
  scene.add(light);
  const mat = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const box = (w, h, d, c, x, y, z) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c));
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  // Decorative texture on the existing road mesh; the game never uses this
  // geometry for collisions. Assigned road models still take precedence.
  const stoneCanvas = document.createElement("canvas");
  stoneCanvas.width = stoneCanvas.height = 512;
  const stone = stoneCanvas.getContext("2d");
  if (stone) {
    stone.fillStyle = "#65563c";
    stone.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 5; col++) {
        const x = col * 128 + (row % 2) * 64;
        const y = row * 64;
        const variation = (row * 37 + col * 23 + 1000) % 5;
        stone.fillStyle = ["#a89164", "#b29a70", "#9f8a61", "#b9a477", "#a68f66"][variation];
        stone.fillRect(x + 3, y + 3, 122, 58);
        stone.fillStyle = "#6e824b88";
        stone.fillRect(x + 5, y + 4, 20 + (variation * 7), 3);
        stone.strokeStyle = "#6b60455c";
        stone.beginPath();
        stone.moveTo(x + 30, y + 22);
        stone.lineTo(x + 47, y + 19);
        stone.lineTo(x + 55, y + 27);
        stone.stroke();
      }
    }
  }
  const stoneTexture = new T.CanvasTexture(stoneCanvas);
  stoneTexture.colorSpace = T.SRGBColorSpace;
  stoneTexture.wrapS = stoneTexture.wrapT = T.RepeatWrapping;
  stoneTexture.repeat.set(1, 6);
  const track = box(8, 0.2, 65, "#c5d1bf", 0, -0.15, -22);
  track.material.map = stoneTexture;
  const markings = [];
  for (let z = 0; z > -48; z -= 3) {
    for (const x of [-1.1, 1.1])
      markings.push(box(0.035, 0.01, 1.4, "#f8faf3", x, 0, z));
  }
  const rails = [-4.3, 4.3].map((x) =>
    box(0.15, 0.15, 60, "#5b755e", x, 0, -23),
  );
  const defaultScenery = [];
  for (let i = 0; i < 32; i++) {
    const x = (i % 2 ? 1 : -1) * (5 + (i % 3));
    // Fallback scenery only. Custom environment/trees remain untouched.
    const trunk = new T.Mesh(new T.CylinderGeometry(0.13, 0.24, 1.5, 7), mat("#70512e"));
    const leaves = new T.Mesh(new T.IcosahedronGeometry(1.25, 1), mat(i % 3 ? "#357744" : "#568d40"));
    trunk.position.set(x, 0.75, -i * 3);
    leaves.position.set(x, 2, -i * 3);
    scene.add(trunk, leaves);
    defaultScenery.push(trunk, leaves);
  }
  const avatar = new T.Group();
  scene.add(avatar);
  const part = (w, h, d, c, x, y, z) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c));
    m.position.set(x, y, z);
    avatar.add(m);
    return m;
  };
  const body = part(0.58, 0.65, 0.35, "#d6f65c", 0, 1.18, 0);
  part(0.38, 0.38, 0.38, "#304d3d", 0, 1.73, 0);
  const legs = [
    part(0.2, 0.65, 0.22, "#304d3d", -0.18, 0.52, 0),
    part(0.2, 0.65, 0.22, "#304d3d", 0.18, 0.52, 0),
  ];
  const arms = [
    part(0.16, 0.6, 0.2, "#78974c", -0.4, 1.15, 0),
    part(0.16, 0.6, 0.2, "#78974c", 0.4, 1.15, 0),
  ];
  const obstacles = Array.from({ length: 5 }, () => ({
    block: box(1.35, 0.8, 0.8, "#db855d", 0, 0.4, -30),
    bar: box(1.8, 0.25, 0.6, "#658cac", 0, 1.55, -30),
    posts: [
      box(0.12, 1.8, 0.12, "#819588", 0, 0.9, -30),
      box(0.12, 1.8, 0.12, "#819588", 0, 0.9, -30),
    ],
    coin: box(0.42, 0.42, 0.18, "#edc649", 0, 1, -30),
  }));
  // Default world: procedural Jungle Temple stone bridge (see bridge.js).
  // Any assigned GLB road / environment / obstacle model still takes over.
  const bridge = createBridge(scene);
  // Artist GLB world (Models/ folder): takes over from the procedural
  // bridge as soon as its core pieces have loaded.
  const models = createModelWorld(scene);
  obstacles.forEach((pool) => {
    pool.block.material = bridge.materials.crate; // jump obstacle = wooden crate
    pool.coin.material = bridge.materials.gold;
  });
  const character = createCharacterView(scene);
  const objects = createObjectView(scene);
  let width = 0,
    height = 0;
  return {
    character,
    objects,
    setBrand(brand) {
      body.material.color.set(brand.primary);
      arms.forEach((m) => m.material.color.set(brand.accent));
      rails.forEach((m) => m.material.color.set(brand.accent));
      track.material.color.set(brand.background).multiplyScalar(0.7);
      scene.fog.color.set(brand.background);
      host.style.backgroundColor = brand.background;
    },
    draw(game) {
      const r = host.getBoundingClientRect();
      if (r.width !== width || r.height !== height) {
        width = r.width;
        height = r.height;
        renderer.setSize(width, height, false);
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
      }
      avatar.position.set(game.x, game.height, 0);
      avatar.scale.y = game.squat ? 0.58 : 1;
      avatar.visible = !character.draw(game) && game.lives > 0;
      body.rotation.z = -(game.lane * 2.2 - game.x) * 0.04;
      const phase = game.distance * 2;
      legs.forEach(
        (m, i) =>
          (m.rotation.x =
            Math.sin(phase + i * Math.PI) * Math.min(0.8, game.speed * 0.12)),
      );
      arms.forEach(
        (m, i) =>
          (m.rotation.x =
            Math.sin(phase - i * Math.PI) * Math.min(0.7, game.speed * 0.1)),
      );
      markings.forEach(
        (m, i) =>
          (m.position.z =
            3 - ((Math.floor(i / 2) * 3 + 48 - (game.distance % 48)) % 48)),
      );
      objects.draw(game);
      const endless = objects.mode() === "endless";
      // The model bridge is the default track once loaded (procedural
      // bridge until then); an assigned GLB road/environment replaces both.
      const customWorld = objects.has("road") || objects.has("environment");
      const modelVisible = !customWorld && models.ready();
      const bridgeVisible = !customWorld && !modelVisible;
      models.setVisible(modelVisible);
      if (modelVisible) models.update(game.distance);
      bridge.setVisible(bridgeVisible);
      if (bridgeVisible) bridge.update(game.distance, performance.now() / 1000);
      track.visible = !bridgeVisible && !modelVisible && !(endless && objects.has("road"));
      markings.forEach((m) => {
        m.visible = !bridgeVisible && !modelVisible;
        m.position.y = endless && objects.has("road") ? 0.015 : 0;
      });
      const fallback = objects.layout()?.props;
      defaultScenery.forEach((m, i) => {
        const index = Math.floor(i / 2);
        m.visible = bridgeVisible || modelVisible
          ? false // both bridges carry their own plants/rocks
          : endless
            ? !objects.hasScatter() && !!fallback?.[index]
            : index < 16 && !objects.has("environment");
        if (endless && fallback?.[index]) {
          const prop = fallback[index];
          m.position.set(
            prop.x + prop.side * 1.4,
            (i % 2 ? 2 : 0.75) * prop.scale,
            prop.z,
          );
          m.rotation.y = prop.rotation;
          m.scale.setScalar(prop.scale);
        } else {
          m.position.set(
            (index % 2 ? 1 : -1) * (5 + (index % 3)),
            i % 2 ? 2 : 0.75,
            -index * 3,
          );
          m.rotation.y = 0;
          m.scale.setScalar(1);
        }
      });
      obstacles.forEach((pool, i) => {
        const row = game.course[game.nextRow + i];
        const visible = !!row && row.distance - game.distance < 49;
        // Artist crate model replaces the textured block when available.
        const crate = modelVisible && models.crateReady() ? models.crates[i] : null;
        pool.block.visible =
          visible && row.type === "block" && !objects.has("jumpObstacle") && !crate;
        if (crate)
          crate.visible =
            visible && row.type === "block" && !objects.has("jumpObstacle");
        pool.bar.visible =
          visible && row.type === "bar" && !objects.has("duckObstacle");
        pool.posts.forEach((m) => (m.visible = visible && row.type === "bar"));
        pool.coin.visible = visible && !objects.has("collectible");
        if (!visible) return;
        const z = game.distance - row.distance;
        if (crate && crate.visible) crate.position.set(row.lane * 2.2, 0, z);
        pool.block.position.set(row.lane * 2.2, 0.4, z);
        pool.bar.position.set(row.lane * 2.2, 1.55, z);
        pool.posts.forEach((m, j) =>
          m.position.set(row.lane * 2.2 + (j ? 1 : -1) * 0.86, 0.9, z),
        );
        pool.coin.position.set(row.coinLane * 2.2, 1, z);
        pool.coin.rotation.y = game.distance * 0.1;
      });
      renderer.render(scene, camera);
    },
    dispose() {
      character.dispose();
      objects.dispose();
      bridge.dispose();
      models.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) o.material.dispose();
      });
      stoneTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
