import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

/* =========================================================================
   Renderer, Scene, Camera & Post-Processing (UnrealBloomPass)
   Single-page interactive experience — no navigation bars
   ========================================================================= */
const container = document.getElementById("canvas-wrap");
const isMobile = window.matchMedia("(max-width: 768px)").matches || navigator.maxTouchPoints > 0;

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.75 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05030c);
scene.fog = new THREE.FogExp2(0x05030c, 0.028);

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 100);
// Slightly raised target so the arched particle greeting sits cleanly above and the clickable envelope below!
const targetPoint = new THREE.Vector3(0, 1.55, 0.10);

function computeIdealDistance(aspect, fovDeg) {
  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  // Fit arched particle text above + full wide Korean bouquet + space below for centered envelope
  const distForWidth = 3.55 / Math.tan(hFov / 2);
  const distForHeight = 4.65 / Math.tan(vFov / 2);
  return Math.max(distForWidth, distForHeight) * 1.08;
}

function updateCameraFraming(reposition = false) {
  const aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  camera.fov = aspect < 0.75 ? 46 : 42;
  camera.updateProjectionMatrix();
  if (reposition) {
    const dist = computeIdealDistance(aspect, camera.fov);
    const elev = THREE.MathUtils.degToRad(11);
    camera.position.set(
      0,
      targetPoint.y + Math.sin(elev) * dist,
      targetPoint.z + Math.cos(elev) * dist,
    );
  }
}
updateCameraFraming(true);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(targetPoint);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 4.5;
controls.maxDistance = 22.0;
controls.maxPolarAngle = Math.PI * 0.72;
controls.minPolarAngle = Math.PI * 0.16;
controls.autoRotate = false; // Gentle natural breeze sway keeps the bouquet hero-facing; drag anytime to orbit 360°!
controls.update();

// Post-processing with MSAA half-float render target for crisp luminous glow
const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  type: THREE.HalfFloatType,
  samples: isMobile ? 2 : 4,
});
const composer = new EffectComposer(renderer, renderTarget);
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.38, // strength
  0.44, // radius
  0.72, // threshold: glowing anthers, baby's breath sparkles, stem pulses & stardust bloom cleanly
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* =========================================================================
   Lighting Rig (Warm editorial studio key + orchid rim + soft fill)
   ========================================================================= */
const ambientLight = new THREE.AmbientLight(0xd2c3f2, 0.48);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight(0xffe9be, 0x18112d, 0.58);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff1d0, 1.42);
keyLight.position.set(4.5, 7.6, 7.2);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xc292ff, 1.05);
rimLight.position.set(-5.2, 5.2, -4.6);
scene.add(rimLight);

const fillLight = new THREE.PointLight(0xffb444, 0.52, 12, 1.8);
fillLight.position.set(0, 2.2, 3.6);
scene.add(fillLight);

/* =========================================================================
   Easing, Orientation & GPU-Morphed Quad-Grid Parametric Surface Builder
   ========================================================================= */
function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function easeOutCubic(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBackSoft(t) {
  t = clamp01(t);
  const c1 = 0.82;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function phaseWindow(t, start, end) {
  return clamp01((t - start) / Math.max(1e-5, end - start));
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function flowerOrientation(dir) {
  return new THREE.Quaternion().setFromUnitVectors(WORLD_UP, dir.clone().normalize());
}

/**
 * Build BOTH:
 * 1) `surface`: triangular indexed BufferGeometry with 2 morph targets (midBloom & fullBloom)
 * 2) `quadGrid`: LineSegments BufferGeometry sharing the EXACT same GPU position & morph buffers
 *    with clean rectangular u/v quad-grid indices (NO diagonal triangle lines!)
 */
function buildMorphSurfaceAndQuadGrid(nu, nv, evalPoint, evalColor) {
  const vertCount = nu * nv;
  const basePos = new Float32Array(vertCount * 3);
  const midPos = new Float32Array(vertCount * 3);
  const fullPos = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const tmp = new THREE.Vector3();
  const col = new THREE.Color();

  for (let i = 0; i < nu; i++) {
    const u = i / (nu - 1);
    for (let j = 0; j < nv; j++) {
      const v = (j / (nv - 1)) * 2 - 1;
      const idx = i * nv + j;

      evalPoint(u, v, 0.0, tmp);
      basePos[idx * 3] = tmp.x;
      basePos[idx * 3 + 1] = tmp.y;
      basePos[idx * 3 + 2] = tmp.z;

      evalPoint(u, v, 0.5, tmp);
      midPos[idx * 3] = tmp.x;
      midPos[idx * 3 + 1] = tmp.y;
      midPos[idx * 3 + 2] = tmp.z;

      evalPoint(u, v, 1.0, tmp);
      fullPos[idx * 3] = tmp.x;
      fullPos[idx * 3 + 1] = tmp.y;
      fullPos[idx * 3 + 2] = tmp.z;

      evalColor(u, v, col);
      colors[idx * 3] = col.r;
      colors[idx * 3 + 1] = col.g;
      colors[idx * 3 + 2] = col.b;

      uvs[idx * 2] = j / (nv - 1);
      uvs[idx * 2 + 1] = u;
    }
  }

  const triIndices = [];
  for (let i = 0; i < nu - 1; i++) {
    for (let j = 0; j < nv - 1; j++) {
      const a = i * nv + j;
      const b = (i + 1) * nv + j;
      const c = (i + 1) * nv + (j + 1);
      const d = i * nv + (j + 1);
      triIndices.push(a, b, d, b, c, d);
    }
  }

  const lineIndices = [];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv - 1; j++) {
      lineIndices.push(i * nv + j, i * nv + (j + 1));
    }
  }
  for (let i = 0; i < nu - 1; i++) {
    for (let j = 0; j < nv; j++) {
      lineIndices.push(i * nv + j, (i + 1) * nv + j);
    }
  }

  function computeNormalsFor(posArr) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    g.setIndex(triIndices);
    g.computeVertexNormals();
    return new Float32Array(g.attributes.normal.array);
  }

  const posAttr = new THREE.BufferAttribute(basePos, 3);
  const midPosAttr = new THREE.BufferAttribute(midPos, 3);
  const fullPosAttr = new THREE.BufferAttribute(fullPos, 3);

  const surface = new THREE.BufferGeometry();
  surface.setAttribute("position", posAttr);
  surface.setAttribute("normal", new THREE.BufferAttribute(computeNormalsFor(basePos), 3));
  surface.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  surface.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  surface.setIndex(triIndices);
  surface.morphAttributes.position = [midPosAttr, fullPosAttr];
  surface.morphAttributes.normal = [
    new THREE.BufferAttribute(computeNormalsFor(midPos), 3),
    new THREE.BufferAttribute(computeNormalsFor(fullPos), 3),
  ];

  const quadGrid = new THREE.BufferGeometry();
  quadGrid.setAttribute("position", posAttr);
  quadGrid.setIndex(lineIndices);
  quadGrid.morphAttributes.position = [midPosAttr, fullPosAttr];

  return { surface, quadGrid };
}

function setQuadraticMorph(obj, b) {
  const t = Math.max(0, Math.min(1.06, b));
  obj.morphTargetInfluences[0] = 2 * t * (1 - t);
  obj.morphTargetInfluences[1] = t * t;
}

/* =========================================================================
   Shared Materials (Flowers, Ferns, Baby's Breath, Korean Wrapper & Ribbon)
   ========================================================================= */
const sunflowerPetalMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.44,
  metalness: 0.04,
  emissive: new THREE.Color(0xe66800),
  emissiveIntensity: 0.11,
  side: THREE.DoubleSide,
  transparent: false,
  opacity: 1.0,
});

const sunflowerGridMat = new THREE.LineBasicMaterial({
  color: 0xffe46b,
  transparent: true,
  opacity: 0.18,
  depthWrite: false,
});

const lilyPetalMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.28,
  metalness: 0.06,
  emissive: new THREE.Color(0x9d4edd),
  emissiveIntensity: 0.34,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.84,
});

const lilyGridMat = new THREE.LineBasicMaterial({
  color: 0xf7d8ff,
  transparent: true,
  opacity: 0.56,
  depthWrite: false,
});

const calyxMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.54,
  metalness: 0.04,
  emissive: new THREE.Color(0x0f6b47),
  emissiveIntensity: 0.15,
  side: THREE.DoubleSide,
  transparent: false,
  opacity: 1.0,
});

const calyxGridMat = new THREE.LineBasicMaterial({
  color: 0x4bffc4,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
});

// Fern frond material (opaque hardware Z-buffered in Glow/Velvet so layering is pixel-exact!)
const fernMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.48,
  metalness: 0.05,
  emissive: new THREE.Color(0x0b644a),
  emissiveIntensity: 0.20,
  side: THREE.DoubleSide,
  transparent: false,
  opacity: 1.0,
});

const fernGridMat = new THREE.LineBasicMaterial({
  color: 0x4dfce0,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});

const stemMat = new THREE.MeshStandardMaterial({
  color: 0x1cb88a,
  emissive: new THREE.Color(0x118569),
  emissiveIntensity: 0.48,
  roughness: 0.40,
});

// Baby's Breath (Gypsophila) wispy stem & snowy starry blossom materials
const gypsoStemMat = new THREE.MeshStandardMaterial({
  color: 0x49b88e,
  emissive: new THREE.Color(0x1a7558),
  emissiveIntensity: 0.32,
  roughness: 0.5,
});

const gypsoPetalMat = new THREE.MeshStandardMaterial({
  color: 0xfffaf2,
  emissive: new THREE.Color(0xffe8c7),
  emissiveIntensity: 0.55,
  roughness: 0.35,
  side: THREE.DoubleSide,
});

const gypsoCoreMat = new THREE.MeshStandardMaterial({
  color: 0xfff0a8,
  emissive: new THREE.Color(0xffd266),
  emissiveIntensity: 1.15,
  roughness: 0.3,
});

const antherMat = new THREE.MeshStandardMaterial({
  color: 0xffd56b,
  emissive: new THREE.Color(0xffa21a),
  emissiveIntensity: 2.5,
  roughness: 0.20,
});

const stamenStemMat = new THREE.MeshStandardMaterial({
  color: 0xf4e8ff,
  emissive: new THREE.Color(0xc59dff),
  emissiveIntensity: 0.52,
  roughness: 0.35,
});

// High-Contrast Luxury Korean Wrapping Paper (Opaque Matte Obsidian-Charcoal + Sheer Frosted Collar)
const wrapOuterMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.86,
  metalness: 0.04,
  emissive: new THREE.Color(0x0d0a12),
  emissiveIntensity: 0.24,
  side: THREE.DoubleSide,
  transparent: false,
  opacity: 1.0,
});

const wrapSheerMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.64,
  metalness: 0.05,
  emissive: new THREE.Color(0x161120),
  emissiveIntensity: 0.20,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.56,
  depthWrite: false,
});

const wrapEdgeGoldMat = new THREE.LineBasicMaterial({
  color: 0xd9aa5b,
  transparent: true,
  opacity: 0.52,
  depthWrite: false,
});

// Warm Burnished Champagne-Gold Satin Ribbon & Boutique Bow (contrasts richly against the dark matte wrap!)
const ribbonMat = new THREE.MeshStandardMaterial({
  color: 0xc98b34,
  emissive: new THREE.Color(0x5c3608),
  emissiveIntensity: 0.28,
  roughness: 0.26,
  metalness: 0.32,
  side: THREE.DoubleSide,
});

const ribbonTrimMat = new THREE.LineBasicMaterial({
  color: 0xffe4a3,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});

/* =========================================================================
   Shared Reusable Parametric Geometries (3-Tier Lush Sunflowers + Lilies)
   ========================================================================= */

function createSunflowerPetalPair({ length, width, openAngleDeg, yOffset, baseCol, midCol, tipCol }) {
  const nu = 9;
  const nv = 5;
  const openRad = THREE.MathUtils.degToRad(openAngleDeg);
  const budRad = THREE.MathUtils.degToRad(86);

  return buildMorphSurfaceAndQuadGrid(
    nu,
    nv,
    (u, v, b, out) => {
      const be = easeOutCubic(b);
      const effLen = length * (0.48 + 0.52 * be);
      const rStart = 0.28 * (0.56 + 0.44 * be);
      let r = rStart;
      let y = yOffset;
      const steps = 11;
      const ds = (effLen * u) / steps;
      for (let s = 0; s < steps; s++) {
        const uu = ((s + 0.5) / steps) * u;
        const baseAng = budRad * (1 - be) + openRad * be;
        const curl = (0.88 * (1 - be) - 0.42 * be) * Math.pow(uu, 1.56);
        const theta = baseAng + curl;
        r += Math.cos(theta) * ds;
        y += Math.sin(theta) * ds;
      }
      const halfW = width * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.74)), 0.76) * (0.62 + 0.38 * be);
      const cup = (0.044 * (1 - v * v) - 0.012 * (1 - Math.abs(v))) * Math.sin(Math.PI * u) * (0.35 + 0.65 * be);
      out.set(v * halfW, y + cup, r);
    },
    (u, v, col) => {
      if (u < 0.42) {
        col.copy(baseCol).lerp(midCol, u / 0.42);
      } else {
        col.copy(midCol).lerp(tipCol, (u - 0.42) / 0.58);
      }
      col.multiplyScalar(0.90 + 0.14 * Math.abs(v));
    },
  );
}

// 3 lush overlapping petal tiers per sunflower!
const sunInnerPair = createSunflowerPetalPair({
  length: 0.47,
  width: 0.112,
  openAngleDeg: 28,
  yOffset: 0.045,
  baseCol: new THREE.Color(0xc44500),
  midCol: new THREE.Color(0xf58e04),
  tipCol: new THREE.Color(0xffe647),
});

const sunMidPair = createSunflowerPetalPair({
  length: 0.61,
  width: 0.134,
  openAngleDeg: 13,
  yOffset: 0.016,
  baseCol: new THREE.Color(0xbd4000),
  midCol: new THREE.Color(0xf28702),
  tipCol: new THREE.Color(0xffd72e),
});

const sunOuterPair = createSunflowerPetalPair({
  length: 0.72,
  width: 0.146,
  openAngleDeg: -1,
  yOffset: -0.014,
  baseCol: new THREE.Color(0xa83800),
  midCol: new THREE.Color(0xe67700),
  tipCol: new THREE.Color(0xffc31a),
});

const sunCalyxPair = buildMorphSurfaceAndQuadGrid(
  8,
  4,
  (u, v, b, out) => {
    const be = easeOutCubic(b);
    const len = 0.54 * (1.08 - 0.18 * be);
    const rStart = 0.25 * (0.58 + 0.42 * be);
    let r = rStart;
    let y = -0.085;
    const steps = 10;
    const ds = (len * u) / steps;
    for (let s = 0; s < steps; s++) {
      const uu = ((s + 0.5) / steps) * u;
      const baseAng = THREE.MathUtils.degToRad(88 * (1 - be) - 34 * be);
      const curl = (0.70 * (1 - be) - 0.30 * be) * Math.pow(uu, 1.32);
      const th = baseAng + curl;
      r += Math.cos(th) * ds;
      y += Math.sin(th) * ds;
    }
    const halfW = 0.102 * Math.sin(Math.PI * Math.pow(u, 0.72));
    out.set(v * halfW, y, r);
  },
  (u, _v, col) => {
    col.setRGB(0.09 + 0.10 * u, 0.42 + 0.24 * u, 0.24 + 0.12 * u);
  },
);

function createLilyPetalPair(isInner) {
  const nu = 10;
  const nv = 5;
  const maxW = isInner ? 0.232 : 0.195;
  const r0 = isInner ? 0.044 : 0.056;
  const outerExtra = isInner ? -0.06 : 0.12;

  return buildMorphSurfaceAndQuadGrid(
    nu,
    nv,
    (u, v, b, out) => {
      const be = easeOutCubic(b);
      const len = 1.02 * (0.64 + 0.36 * be);
      let r = r0;
      let y = 0.0;
      const steps = 13;
      const ds = (len * u) / steps;
      for (let s = 0; s < steps; s++) {
        const uu = ((s + 0.5) / steps) * u;
        const budTh = 0.34 * Math.sin(Math.PI * uu) - 0.20 * Math.pow(uu, 1.85);
        const openTh = 0.20 + (1.64 + outerExtra) * Math.pow(uu, 1.30);
        const th = budTh * (1 - be) + openTh * be;
        r += Math.sin(th) * ds;
        y += Math.cos(th) * ds;
      }
      const halfW = maxW * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.90) * (0.48 + 0.52 * be);
      const furrow = 0.054 * (1 - Math.abs(v)) * Math.sin(Math.PI * u) * (0.35 + 0.65 * be);
      const ruffle = 0.013 * Math.sin(u * Math.PI * 3.0) * Math.abs(v) * be;
      out.set(v * halfW, y + ruffle, r - furrow);
    },
    (u, v, col) => {
      const throat = new THREE.Color(0xffe09e);
      const mid = new THREE.Color(0xc77dff);
      const tip = new THREE.Color(0xf7dbff);
      if (u < 0.24) {
        col.copy(throat).lerp(mid, u / 0.24);
      } else {
        col.copy(mid).lerp(tip, (u - 0.24) / 0.76);
      }
      const vein = (1 - Math.abs(v)) * Math.sin(Math.PI * u) * 0.16;
      col.r = Math.max(0, col.r - vein * 0.32);
      col.g = Math.max(0, col.g - vein * 0.75);
    },
  );
}

const lilyInnerPair = createLilyPetalPair(true);
const lilyOuterPair = createLilyPetalPair(false);

/* =========================================================================
   Structural Binding Point (Unified Spiral Bouquet Waist at y = 0.0)
   Every flower, fern, and baby's breath stem passes cleanly through r <= 0.12!
   ========================================================================= */
const bouquetRoot = new THREE.Group();
scene.add(bouquetRoot);

const gridLines = [];
const animatedFlowers = [];
const stemPulses = [];
const fernFronds = [];
const babysBreathBlossoms = [];
const wrapperParts = [];

const BINDING_Y = 0.0;
const STEM_BOTTOM_Y = -1.38;

function addBoundSpiralStem(topPos, radius, mat, indexAngle, createPulseInfo = null) {
  // Spiral stem technique: stems cross cleanly inside a tight 0.11 radius waist at y = 0!
  const waistR = 0.035 + 0.075 * ((Math.abs(Math.sin(indexAngle * 3.7)) * 0.8) + 0.2);
  const waist = new THREE.Vector3(
    Math.cos(indexAngle) * waistR,
    BINDING_Y,
    Math.sin(indexAngle) * waistR,
  );
  // Below binding point, stems flare symmetrically in a tight neat florist handle cone
  const bottom = new THREE.Vector3(
    -topPos.x * 0.14 + Math.cos(indexAngle + Math.PI) * 0.18,
    STEM_BOTTOM_Y,
    -topPos.z * 0.12 + Math.sin(indexAngle + Math.PI) * 0.16,
  );
  const midLow = new THREE.Vector3().lerpVectors(bottom, waist, 0.52);
  const midHigh = new THREE.Vector3(
    waist.x * 0.4 + topPos.x * 0.56,
    BINDING_Y + (topPos.y - BINDING_Y) * 0.48,
    waist.z * 0.4 + topPos.z * 0.56,
  );

  const fullCurve = new THREE.CatmullRomCurve3([bottom, midLow, waist, midHigh, topPos]);
  bouquetRoot.add(new THREE.Mesh(new THREE.TubeGeometry(fullCurve, 26, radius, 7, false), mat));

  if (createPulseInfo) {
    const upperCurve = new THREE.CatmullRomCurve3([waist, midHigh, topPos]);
    const orb = new THREE.Mesh(
      createPulseInfo.geo,
      createPulseInfo.mat.clone(),
    );
    orb.visible = false;
    bouquetRoot.add(orb);
    stemPulses.push({ orb, curve: upperCurve, delay: createPulseInfo.delay });
  }
  return waist;
}

/* =========================================================================
   1. FOCAL FLOWERS — 5 Plush, Populated, 3-Tier Sunflowers (Hero Mass!)
   ========================================================================= */
function createSunflower(spec, flowerIdx) {
  const pivot = new THREE.Group();
  const basePos = spec.pos.clone();
  const baseQuat = flowerOrientation(spec.dir);
  const nodQuat = flowerOrientation(
    spec.dir.clone().add(new THREE.Vector3(0, -0.40, 0.34)).normalize(),
  );

  pivot.position.copy(basePos);
  pivot.quaternion.copy(nodQuat);
  pivot.scale.setScalar(spec.scale);
  bouquetRoot.add(pivot);

  const calyxTargets = [];
  const outerTargets = [];
  const midTargets = [];
  const innerTargets = [];

  // Receptacle green base cup
  const cupMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({
      color: 0x165e3b,
      emissive: 0x0a3824,
      emissiveIntensity: 0.25,
      roughness: 0.62,
    }),
  );
  cupMesh.position.y = -0.02;
  pivot.add(cupMesh);

  // Velvet dark-espresso dome + Fibonacci golden-angle seed florets with rich amber pollen collar
  const discGroup = new THREE.Group();
  pivot.add(discGroup);
  const domeGeo = new THREE.SphereGeometry(0.31, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.45);
  domeGeo.scale(1, 0.38, 1);
  discGroup.add(
    new THREE.Mesh(
      domeGeo,
      new THREE.MeshStandardMaterial({
        color: 0x130702,
        emissive: 0x1f0a02,
        emissiveIntensity: 0.14,
        roughness: 0.92,
      }),
    ),
  );

  const seedCount = 240;
  const seedGeo = new THREE.SphereGeometry(0.0175, 6, 5);
  const seedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xd96b00),
    emissiveIntensity: 0.12,
    roughness: 0.68,
  });
  const seedInst = new THREE.InstancedMesh(seedGeo, seedMat, seedCount);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const dummy = new THREE.Object3D();
  const sCol = new THREE.Color();
  for (let k = 0; k < seedCount; k++) {
    const frac = (k + 0.5) / seedCount;
    const rn = Math.sqrt(frac);
    const r = 0.296 * rn;
    const th = k * goldenAngle;
    const rimLift = rn > 0.72 ? 0.025 * Math.sin(((rn - 0.72) / 0.28) * Math.PI) : 0;
    const y = 0.105 * (1 - rn * rn) + 0.015 + rimLift;
    dummy.position.set(r * Math.cos(th), y, r * Math.sin(th));
    const sc = 0.70 + 0.66 * rn;
    dummy.scale.set(sc, sc * 1.18, sc);
    dummy.updateMatrix();
    seedInst.setMatrixAt(k, dummy.matrix);

    if (rn < 0.64) {
      sCol.setRGB(0.10 + rn * 0.14, 0.045 + rn * 0.07, 0.018);
    } else {
      const t = (rn - 0.64) / 0.36;
      sCol.setRGB(0.26 + 0.74 * t, 0.12 + 0.58 * t * t, 0.03 + 0.08 * t);
    }
    seedInst.setColorAt(k, sCol);
  }
  seedInst.instanceMatrix.needsUpdate = true;
  seedInst.instanceColor.needsUpdate = true;
  discGroup.add(seedInst);

  // Calyx green sepals (12)
  for (let k = 0; k < 12; k++) {
    const phi = (Math.PI * 2 * k) / 12;
    const m = new THREE.Mesh(sunCalyxPair.surface, calyxMat);
    m.rotation.y = phi;
    pivot.add(m);
    calyxTargets.push(m);

    const g = new THREE.LineSegments(sunCalyxPair.quadGrid, calyxGridMat);
    g.rotation.y = phi;
    pivot.add(g);
    calyxTargets.push(g);
    gridLines.push(g);
  }

  // 3 lush, populated petal tiers (24 outer + 22 mid + 20 inner = 66 sculpted petals per sunflower!)
  const addRing = (pair, count, phase, bucket, salt) => {
    for (let k = 0; k < count; k++) {
      const h = Math.sin((flowerIdx + 1) * 31.7 + k * 19.3 + salt * 11.1) * 43758.5453;
      const frac = h - Math.floor(h);
      const frac2 = Math.sin(k * 7.13 + flowerIdx * 3.1 + salt) * 0.5 + 0.5;

      const phi = phase + (Math.PI * 2 * k) / count + (frac - 0.5) * 0.05;
      const pHolder = new THREE.Group();
      pHolder.rotation.order = "YXZ";
      pHolder.rotation.y = phi;
      pHolder.rotation.x = (frac - 0.5) * 0.08;
      pHolder.rotation.z = (frac2 - 0.5) * 0.12;
      const sc = 0.94 + frac * 0.12;
      pHolder.scale.set(sc, 1, 0.95 + frac2 * 0.10);
      pivot.add(pHolder);

      const m = new THREE.Mesh(pair.surface, sunflowerPetalMat);
      pHolder.add(m);
      bucket.push(m);

      const g = new THREE.LineSegments(pair.quadGrid, sunflowerGridMat);
      pHolder.add(g);
      bucket.push(g);
      gridLines.push(g);
    }
  };
  addRing(sunOuterPair, 24, 0.0, outerTargets, 1);
  addRing(sunMidPair, 22, Math.PI / 22, midTargets, 2);
  addRing(sunInnerPair, 20, Math.PI / 40, innerTargets, 3);

  animatedFlowers.push({
    type: "sunflower",
    pivot,
    basePos,
    baseQuat,
    nodQuat,
    delay: spec.delay,
    calyxTargets,
    outerTargets,
    midTargets,
    innerTargets,
    discGroup,
    seedMat,
  });
}

/* =========================================================================
   2. SECONDARY FLOWERS — 5 Smaller, Delicate Glowing Lilies
   ========================================================================= */
function createLily(spec) {
  const pivot = new THREE.Group();
  const basePos = spec.pos.clone();
  const baseQuat = flowerOrientation(spec.dir);
  const nodQuat = flowerOrientation(
    spec.dir.clone().add(new THREE.Vector3(0, -0.26, 0.24)).normalize(),
  );

  pivot.position.copy(basePos);
  pivot.quaternion.copy(nodQuat);
  pivot.scale.setScalar(spec.scale);
  bouquetRoot.add(pivot);

  const outerTargets = [];
  const innerTargets = [];

  const baseNodeMat = new THREE.MeshStandardMaterial({
    color: 0x80ffe5,
    emissive: new THREE.Color(0x52ffc8),
    emissiveIntensity: 1.3,
    roughness: 0.25,
  });
  pivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), baseNodeMat));

  for (let k = 0; k < 6; k++) {
    const isInner = k % 2 === 1;
    const phi = (Math.PI * 2 * k) / 6;
    const pair = isInner ? lilyInnerPair : lilyOuterPair;
    const bucket = isInner ? innerTargets : outerTargets;

    const m = new THREE.Mesh(pair.surface, lilyPetalMat);
    m.rotation.y = phi;
    pivot.add(m);
    bucket.push(m);

    const g = new THREE.LineSegments(pair.quadGrid, lilyGridMat);
    g.rotation.y = phi;
    pivot.add(g);
    bucket.push(g);
    gridLines.push(g);
  }

  const stamensGroup = new THREE.Group();
  pivot.add(stamensGroup);
  const stamenPivots = [];
  const antherGeo = new THREE.CapsuleGeometry(0.028, 0.064, 5, 8);
  for (let k = 0; k < 6; k++) {
    const phi = (Math.PI * 2 * k) / 6 + Math.PI / 6;
    const sp = new THREE.Group();
    sp.rotation.y = phi;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0, 0.30, 0.08),
      new THREE.Vector3(0, 0.58, 0.21),
      new THREE.Vector3(0, 0.76, 0.28),
    ]);
    sp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.010, 6, false), stamenStemMat));

    const anther = new THREE.Mesh(antherGeo, antherMat);
    anther.position.set(0, 0.77, 0.29);
    anther.rotation.x = 0.78;
    sp.add(anther);

    stamensGroup.add(sp);
    stamenPivots.push(sp);
  }

  const pistil = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.66, 8), stamenStemMat);
  pistil.position.y = 0.33;
  stamensGroup.add(pistil);

  animatedFlowers.push({
    type: "lily",
    pivot,
    basePos,
    baseQuat,
    nodQuat,
    delay: spec.delay,
    outerTargets,
    innerTargets,
    stamensGroup,
    stamenPivots,
    baseNodeMat,
  });
}

/* =========================================================================
   3. FOLIAGE — Graceful 3D Botanical Fern Fronds (Arching Rachis + Pinnae!)
   ========================================================================= */
// Reusable single fern leaflet (pinna) geometry with vertex shading & midrib quad lines
const pinnaPair = buildMorphSurfaceAndQuadGrid(
  5,
  3,
  (u, v, b, out) => {
    const s = 0.72 + 0.28 * b;
    const z = u * s;
    // Serrated-look tapered fern pinna silhouette
    const w = 0.21 * Math.sin(Math.PI * Math.pow(u, 0.68)) * (1 - 0.16 * u) * s;
    const y = -0.08 * u * u + 0.025 * (1 - Math.abs(v)) * Math.sin(Math.PI * u);
    out.set(v * w, y, z);
  },
  (u, v, col) => {
    const base = new THREE.Color(0x0b523b);
    const tip = new THREE.Color(0x2cd497);
    col.copy(base).lerp(tip, Math.pow(u, 0.72) * (0.78 + 0.22 * (1 - Math.abs(v))));
  },
);

function createFernFrond({ tipPos, archLift, pairs, lengthScale, yawRoll, stemAngle, delay }) {
  // Every fern rachis starts cleanly at the structural binding point (y = 0)!
  const waist = new THREE.Vector3(Math.cos(stemAngle) * 0.09, BINDING_Y, Math.sin(stemAngle) * 0.09);
  const bottom = new THREE.Vector3(-tipPos.x * 0.10, STEM_BOTTOM_Y + 0.04, -tipPos.z * 0.10);
  const mid1 = new THREE.Vector3(
    waist.x + tipPos.x * 0.44,
    BINDING_Y + (tipPos.y - BINDING_Y) * 0.56 + archLift,
    Math.min(waist.z + tipPos.z * 0.65, -0.42),
  );
  const mid2 = new THREE.Vector3(
    waist.x + tipPos.x * 0.78,
    BINDING_Y + (tipPos.y - BINDING_Y) * 0.90 + archLift * 0.52,
    Math.min(waist.z + tipPos.z * 0.88, -0.48),
  );

  // Full stem through binding point
  const fullCurve = new THREE.CatmullRomCurve3([bottom, waist, mid1, mid2, tipPos]);
  bouquetRoot.add(new THREE.Mesh(new THREE.TubeGeometry(fullCurve, 22, 0.015, 6, false), stemMat));

  // Frond leafy portion sits along upper curve (t in [0.42, 0.99])
  const frondGroup = new THREE.Group();
  bouquetRoot.add(frondGroup);
  const pinnaeMeshes = [];

  for (let i = 0; i < pairs; i++) {
    const frac = i / (pairs - 1); // 0 = base of leafy part -> 1 = tip of frond
    const t = 0.46 + frac * 0.51;
    const pt = fullCurve.getPointAt(t);
    const tan = fullCurve.getTangentAt(t).normalize();

    // Local frame along rachis so pinnae splay neatly left & right!
    const upRef = new THREE.Vector3(0, 1, 0);
    let side = new THREE.Vector3().crossVectors(tan, upRef);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    const normal = new THREE.Vector3().crossVectors(side, tan).normalize();

    // Classic fern silhouette: widest near lower-middle, tapering smoothly to fine tip
    const pLen = lengthScale * (0.28 + 0.72 * Math.sin(Math.PI * Math.pow(frac, 0.76))) * (1 - 0.52 * frac);

    for (const sgn of [-1, 1]) {
      const leafDir = side
        .clone()
        .multiplyScalar(sgn * 0.86)
        .addScaledVector(tan, 0.48)
        .addScaledVector(normal, 0.08 * Math.sin(frac * Math.PI))
        .normalize();

      const holder = new THREE.Group();
      holder.position.copy(pt);
      // Orient local +Z along leafDir and local +Y roughly along normal
      const mBasis = new THREE.Matrix4().lookAt(
        new THREE.Vector3(0, 0, 0),
        leafDir.clone().negate(),
        normal,
      );
      holder.quaternion.setFromRotationMatrix(mBasis);
      holder.rotateZ(yawRoll * sgn);
      holder.scale.setScalar(pLen);
      frondGroup.add(holder);

      const mesh = new THREE.Mesh(pinnaPair.surface, fernMat);
      holder.add(mesh);
      pinnaeMeshes.push(mesh);

      const grid = new THREE.LineSegments(pinnaPair.quadGrid, fernGridMat);
      holder.add(grid);
      pinnaeMeshes.push(grid);
      gridLines.push(grid);
    }
  }

  fernFronds.push({ pinnaeMeshes, delay });
}

/* =========================================================================
   4. FILLER FLOWERS — Airy Baby's Breath (Gypsophila) Branching Clusters!
   ========================================================================= */
function buildTinyGypsoBlossomGeometry() {
  // Cute 5-petal mini starry floret (radius ~0.055) merged into a lightweight BufferGeometry!
  const positions = [];
  const normals = [];
  const indices = [];
  let vOffset = 0;

  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const py = ca;
    const len = 0.058;
    const w = 0.025;

    // 4-vertex diamond-cup petal slightly angled upward (+Y)
    const pts = [
      [0, 0, 0],
      [ca * len * 0.55 + px * w, 0.018, sa * len * 0.55 + py * w],
      [ca * len, 0.012, sa * len],
      [ca * len * 0.55 - px * w, 0.018, sa * len * 0.55 - py * w],
    ];
    for (const pt of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(0, 1, 0);
    }
    indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset, vOffset + 2, vOffset + 3);
    vOffset += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const gypsoPetalGeo = buildTinyGypsoBlossomGeometry();
const gypsoCoreGeo = new THREE.SphereGeometry(0.016, 6, 5);

function addBabysBreathSprigs(sprigTargets) {
  const allBlossomTransforms = [];

  sprigTargets.forEach((st, idx) => {
    const angle = (idx / sprigTargets.length) * Math.PI * 2 + 0.4;
    // Main slender stem cleanly through the binding point!
    addBoundSpiralStem(st.pos, 0.010, gypsoStemMat, angle);

    // Fork into 5-7 wispy airy sub-twigs tipped with delicate white blossom clusters
    const branches = st.branches || 6;
    for (let b = 0; b < branches; b++) {
      const seed = idx * 37 + b * 13;
      const a1 = ((b / branches) * Math.PI * 2) + (seed % 7) * 0.25;
      const spread = 0.16 + ((seed * 19) % 10) * 0.026;
      const lift = 0.12 + ((seed * 11) % 10) * 0.028;

      const tip = new THREE.Vector3(
        st.pos.x + Math.cos(a1) * spread,
        st.pos.y + lift,
        st.pos.z + Math.sin(a1) * spread * 0.85,
      );
      const mid = new THREE.Vector3().lerpVectors(st.pos, tip, 0.5);
      mid.y += 0.05;

      const twigCurve = new THREE.CatmullRomCurve3([st.pos, mid, tip]);
      bouquetRoot.add(new THREE.Mesh(new THREE.TubeGeometry(twigCurve, 6, 0.0055, 4, false), gypsoStemMat));

      // Place 3 tiny starry blossoms around each twig tip
      for (let f = 0; f < 3; f++) {
        const fa = a1 + f * 2.1;
        const fr = f === 0 ? 0.0 : 0.068;
        const bPos = new THREE.Vector3(
          tip.x + Math.cos(fa) * fr,
          tip.y + (f === 0 ? 0.025 : -0.01),
          tip.z + Math.sin(fa) * fr,
        );
        const dir = bPos.clone().sub(new THREE.Vector3(0, 1.3, -0.4)).normalize();
        const quat = flowerOrientation(dir);
        const scale = 0.82 + ((seed + f * 5) % 5) * 0.10;
        allBlossomTransforms.push({ pos: bPos, quat, scale, delay: 0.12 + (idx % 5) * 0.06 + f * 0.04 });
      }
    }
  });

  // Render all ~250 baby's breath starry florets in just 2 ultra-fast InstancedMeshes!
  const count = allBlossomTransforms.length;
  const petalInst = new THREE.InstancedMesh(gypsoPetalGeo, gypsoPetalMat, count);
  const coreInst = new THREE.InstancedMesh(gypsoCoreGeo, gypsoCoreMat, count);
  bouquetRoot.add(petalInst);
  bouquetRoot.add(coreInst);

  babysBreathBlossoms.push({ petalInst, coreInst, transforms: allBlossomTransforms });
}

/* =========================================================================
   5. KOREAN FLORIST WRAPPING PAPER + SATIN RIBBON BOW (AT BINDING POINT!)
   ========================================================================= */
function buildKoreanWrapperAndRibbon() {
  const wrapGroup = new THREE.Group();
  bouquetRoot.add(wrapGroup);

  /**
   * Build a sculpted pleated Korean wrapping paper sheet pinned cleanly at the
   * binding point (y = 0) and fanning gracefully up behind/around the bouquet
   * with a crisp champagne-gold outer edge trim!
   */
  function addKoreanSheet({
    xSpread = 0.0,
    yaw = 0.0,
    tiltBack,
    topWidth,
    waistWidth,
    topHeight,
    botHeight,
    zOffset,
    pleatAmp,
    pleatFreq,
    mat,
    innerColHex,
    outerColHex,
  }) {
    const nu = 12;
    const nv = 12;
    const positions = new Float32Array(nu * nv * 3);
    const colors = new Float32Array(nu * nv * 3);
    const innerCol = new THREE.Color(innerColHex);
    const outerCol = new THREE.Color(outerColHex);
    const cTmp = new THREE.Color();

    for (let i = 0; i < nu; i++) {
      const u = i / (nu - 1);
      const y = botHeight + u * (topHeight - botHeight);
      const abovePinch = Math.max(0, (y - BINDING_Y) / Math.max(0.1, topHeight - BINDING_Y));
      const belowPinch = Math.max(0, (BINDING_Y - y) / Math.max(0.1, BINDING_Y - botHeight));

      const halfW =
        waistWidth * 0.5 +
        (topWidth * 0.5 - waistWidth * 0.5) * Math.pow(abovePinch, 0.86) +
        waistWidth * 0.72 * Math.pow(belowPinch, 1.15);

      const crownCurve = 0.26;
      // Lateral wing flare that fans outward from binding point without swinging inner edge forward!
      const lateralShift = xSpread * Math.pow(abovePinch, 0.92);

      for (let j = 0; j < nv; j++) {
        const v = (j / (nv - 1)) * 2 - 1;
        const idx = i * nv + j;

        const yPeak = y + crownCurve * (1 - Math.abs(v) * 0.72) * Math.pow(abovePinch, 1.4);

        // Concave cradle curves gently BACKWARD in the center so the entire stem bowl stays 100% open!
        const cradleZ =
          zOffset -
          0.22 * (1 - v * v) * Math.pow(abovePinch, 0.85) -
          0.08 * (1 - v * v) * belowPinch +
          Math.sin(v * Math.PI * pleatFreq) * pleatAmp * (0.25 + 0.75 * abovePinch) -
          tiltBack * abovePinch;

        positions[idx * 3] = lateralShift + v * halfW;
        positions[idx * 3 + 1] = yPeak;
        positions[idx * 3 + 2] = cradleZ;

        const edgeMix = Math.min(1, Math.abs(v) * 0.75 + (1 - abovePinch) * 0.25);
        cTmp.copy(innerCol).lerp(outerCol, edgeMix);
        colors[idx * 3] = cTmp.r;
        colors[idx * 3 + 1] = cTmp.g;
        colors[idx * 3 + 2] = cTmp.b;
      }
    }

    const triIndices = [];
    for (let i = 0; i < nu - 1; i++) {
      for (let j = 0; j < nv - 1; j++) {
        const a = i * nv + j;
        const b = (i + 1) * nv + j;
        const c = (i + 1) * nv + (j + 1);
        const d = i * nv + (j + 1);
        triIndices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setIndex(triIndices);
    geo.computeVertexNormals();

    const borderPts = [];
    for (let i = 0; i < nu - 1; i++) borderPts.push(i * nv, (i + 1) * nv);
    for (let j = 0; j < nv - 1; j++) borderPts.push((nu - 1) * nv + j, (nu - 1) * nv + j + 1);
    for (let i = nu - 1; i > 0; i--) borderPts.push(i * nv + (nv - 1), (i - 1) * nv + (nv - 1));

    const borderGeo = new THREE.BufferGeometry();
    borderGeo.setAttribute("position", geo.attributes.position);
    borderGeo.setIndex(borderPts);

    const holder = new THREE.Group();
    holder.rotation.y = yaw;
    const mesh = new THREE.Mesh(geo, mat);
    const border = new THREE.LineSegments(borderGeo, wrapEdgeGoldMat);
    holder.add(mesh);
    holder.add(border);
    wrapGroup.add(holder);
    wrapperParts.push({ mesh, border });
  }

  // 1) Wide Tall Back Center Fan Sheet (strictly behind all stems & buds!)
  addKoreanSheet({
    xSpread: 0.0,
    yaw: 0.0,
    tiltBack: 0.92,
    topWidth: 4.85,
    waistWidth: 0.34,
    topHeight: 4.62,
    botHeight: -1.16,
    zOffset: -0.44,
    pleatAmp: 0.10,
    pleatFreq: 2.5,
    mat: wrapOuterMat,
    innerColHex: 0x262030,
    outerColHex: 0x13101a,
  });

  // 2) Wide Flanking Left & Right Korean Wing Sheets (fan outward via xSpread — NEVER swing across stems!)
  for (const side of [-1, 1]) {
    addKoreanSheet({
      xSpread: side * 1.18,
      yaw: 0.0,
      tiltBack: 0.56,
      topWidth: 2.95,
      waistWidth: 0.30,
      topHeight: 3.92,
      botHeight: -1.12,
      zOffset: -0.32,
      pleatAmp: 0.11,
      pleatFreq: 2.5,
      mat: wrapOuterMat,
      innerColHex: 0x2c2436,
      outerColHex: 0x16121f,
    });
  }

  // 3) Sleek Low Smoked-Organza Front Collar Ruffles (kept low so every bud stem rises visibly above!)
  for (const side of [-1, 1]) {
    addKoreanSheet({
      xSpread: side * 0.42,
      yaw: 0.0,
      tiltBack: -0.18,
      topWidth: 1.75,
      waistWidth: 0.30,
      topHeight: 0.86,
      botHeight: -1.06,
      zOffset: 0.24,
      pleatAmp: 0.075,
      pleatFreq: 3.0,
      mat: wrapSheerMat,
      innerColHex: 0x383044,
      outerColHex: 0x1d1828,
    });
  }

  // 4) Compact Pinched Front Handle Apron tightly wrapping the binding point
  addKoreanSheet({
    xSpread: 0.0,
    yaw: 0.0,
    tiltBack: -0.14,
    topWidth: 1.32,
    waistWidth: 0.32,
    topHeight: 0.64,
    botHeight: -1.10,
    zOffset: 0.27,
    pleatAmp: 0.045,
    pleatFreq: 2.0,
    mat: wrapOuterMat,
    innerColHex: 0x241e2e,
    outerColHex: 0x120f19,
  });

  /* --- Satin Ribbon Collar + Full Sculpted Korean Boutique Bow at Binding Point (y = 0) --- */
  const ribbonGroup = new THREE.Group();
  ribbonGroup.position.set(0, BINDING_Y, 0);
  bouquetRoot.add(ribbonGroup);

  // Snug satin collar band tightly cinching the wrapper & stems at y = 0.0
  const collarGeo = new THREE.CylinderGeometry(0.27, 0.29, 0.26, 28, 2, true);
  ribbonGroup.add(new THREE.Mesh(collarGeo, ribbonMat));

  // Decorative gold edge rings top & bottom of satin collar
  for (const ry of [-0.125, 0.125]) {
    const rPts = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      rPts.push(new THREE.Vector3(Math.cos(a) * 0.282, ry, Math.sin(a) * 0.282));
    }
    const g = new THREE.BufferGeometry().setFromPoints(rPts);
    ribbonGroup.add(new THREE.Line(g, ribbonTrimMat));
  }

  // Helper to build a smooth 3D flat satin ribbon strip along any 3D curve!
  function addRibbonStrip(curve, width, segs = 28) {
    const pts = curve.getSpacedPoints(segs);
    const pos = new Float32Array((segs + 1) * 2 * 3);
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const p = pts[i];
      const tan = curve.getTangentAt(i / segs).normalize();
      // Keep ribbon face oriented nicely toward viewer (+Z)
      const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 0, 1));
      if (side.lengthSq() < 0.02) side.set(1, 0, 0);
      side.normalize();
      // Pinched narrow near knot (t≈0 or t≈1 for loops)
      const hw = width * 0.5;
      const pL = p.clone().addScaledVector(side, -hw);
      const pR = p.clone().addScaledVector(side, hw);
      pos[i * 6] = pL.x;
      pos[i * 6 + 1] = pL.y;
      pos[i * 6 + 2] = pL.z;
      pos[i * 6 + 3] = pR.x;
      pos[i * 6 + 4] = pR.y;
      pos[i * 6 + 5] = pR.z;
      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    ribbonGroup.add(new THREE.Mesh(g, ribbonMat));
  }

  // Center satin bow knot
  const knotMesh = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 12), ribbonMat);
  knotMesh.position.set(0, 0.0, 0.31);
  knotMesh.scale.set(1.15, 0.92, 0.72);
  ribbonGroup.add(knotMesh);

  // Two full boutique satin bow loops (left & right) + subtle upper accent loops
  for (const sgn of [-1, 1]) {
    const mainLoop = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, 0.30),
      new THREE.Vector3(sgn * 0.24, 0.22, 0.38),
      new THREE.Vector3(sgn * 0.46, 0.08, 0.34),
      new THREE.Vector3(sgn * 0.38, -0.14, 0.31),
      new THREE.Vector3(0, -0.02, 0.30),
    ]);
    addRibbonStrip(mainLoop, 0.145, 32);

    // Long, gracefully rippling Korean satin ribbon tails cascading down the front!
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sgn * 0.03, -0.02, 0.31),
      new THREE.Vector3(sgn * 0.16, -0.28, 0.38),
      new THREE.Vector3(sgn * 0.25, -0.62, 0.36),
      new THREE.Vector3(sgn * 0.32, -0.96, 0.31),
      new THREE.Vector3(sgn * 0.38, -1.24, 0.28),
    ]);
    addRibbonStrip(tailCurve, 0.12, 26);
  }
}

/* =========================================================================
   Bouquet Composition:
   - 5 Large, Populated Hero Sunflowers (tight lush florist dome)
   - 5 Smaller, Delicate Secondary Lilies tucked cleanly around them
   - 10 Arching Botanical Fern Fronds framing the silhouette
   - 12 Airy Baby's Breath Sprigs (~216 tiny starry white florets!)
   - Korean Layered Parchment Wrapper + Champagne-Gold Satin Ribbon Bow
   ========================================================================= */
const pulseGeo = new THREE.SphereGeometry(0.068, 10, 10);
const pulseSunMat = new THREE.MeshBasicMaterial({ color: 0xffe485, transparent: true, opacity: 0 });
const pulseLilyMat = new THREE.MeshBasicMaterial({ color: 0xb6fff0, transparent: true, opacity: 0 });

// 5 BIG FOCAL SUNFLOWERS (cleanly spaced with zero center-on-center overlap!)
const SUNFLOWER_SPECS = [
  { pos: new THREE.Vector3( 0.00, 2.42, 0.64), dir: new THREE.Vector3( 0.00, 0.28, 0.96), scale: 1.12, delay: 0.00 }, // 1. Center Hero
  { pos: new THREE.Vector3( 0.05, 3.68, -0.16), dir: new THREE.Vector3( 0.04, 0.44, 0.90), scale: 1.04, delay: 0.08 }, // 2. Upper Crown (fully visible!)
  { pos: new THREE.Vector3(-1.46, 1.98, 0.26), dir: new THREE.Vector3(-0.40, 0.22, 0.89), scale: 1.04, delay: 0.12 }, // 3. Left Main
  { pos: new THREE.Vector3(-0.50, 1.06, 0.88), dir: new THREE.Vector3(-0.16, 0.16, 0.97), scale: 0.88, delay: 0.18 }, // 4. Lower-Left Front
  { pos: new THREE.Vector3( 1.44, 1.92, 0.26), dir: new THREE.Vector3( 0.40, 0.22, 0.89), scale: 1.06, delay: 0.15 }, // 5. Right Main
];

// 5 SMALLER SECONDARY LILIES nestled cleanly in natural pockets between sunflowers (zero collision!)
const LILY_SPECS = [
  { pos: new THREE.Vector3(-1.26, 3.34, 0.04), dir: new THREE.Vector3(-0.38, 0.56, 0.73), scale: 0.62, delay: 0.11 }, // 1. Upper-Left
  { pos: new THREE.Vector3( 1.28, 3.28, 0.04), dir: new THREE.Vector3( 0.40, 0.56, 0.72), scale: 0.62, delay: 0.15 }, // 2. Upper-Right
  { pos: new THREE.Vector3(-2.18, 2.58, -0.02), dir: new THREE.Vector3(-0.62, 0.36, 0.70), scale: 0.58, delay: 0.22 }, // 3. Far-Left
  { pos: new THREE.Vector3( 2.16, 2.52, -0.02), dir: new THREE.Vector3( 0.62, 0.35, 0.70), scale: 0.58, delay: 0.25 }, // 4. Far-Right
  { pos: new THREE.Vector3( 0.76, 0.98, 0.82), dir: new THREE.Vector3( 0.26, 0.22, 0.94), scale: 0.56, delay: 0.26 }, // 5. Lower-Right Accent
];

SUNFLOWER_SPECS.forEach((s, i) => {
  createSunflower(s, i);
  addBoundSpiralStem(s.pos.clone().add(new THREE.Vector3(0, -0.06, -0.04)), 0.044, stemMat, i * 1.25, {
    geo: pulseGeo,
    mat: pulseSunMat,
    delay: s.delay,
  });
});

LILY_SPECS.forEach((s, i) => {
  createLily(s);
  addBoundSpiralStem(s.pos.clone().add(new THREE.Vector3(0, -0.04, -0.03)), 0.026, stemMat, i * 1.25 + 0.62, {
    geo: pulseGeo,
    mat: pulseLilyMat,
    delay: s.delay,
  });
});

// 10 ARCHING BOTANICAL FERN FRONDS positioned strictly BEHIND the flower plane (zero face overlap!)
const FERN_SPECS = [
  // Upper-back tall ferns fanning cleanly above the crown sunflower & dark wrapper
  { tipPos: new THREE.Vector3(-2.05, 4.18, -0.58), archLift: 0.44, pairs: 15, lengthScale: 1.06, yawRoll: 0.16, stemAngle: 2.35, delay: 0.06 },
  { tipPos: new THREE.Vector3( 2.05, 4.14, -0.56), archLift: 0.44, pairs: 15, lengthScale: 1.06, yawRoll: 0.16, stemAngle: 0.78, delay: 0.08 },
  { tipPos: new THREE.Vector3(-0.78, 4.55, -0.66), archLift: 0.38, pairs: 14, lengthScale: 1.00, yawRoll: 0.12, stemAngle: 1.85, delay: 0.04 },
  { tipPos: new THREE.Vector3( 0.82, 4.50, -0.64), archLift: 0.38, pairs: 14, lengthScale: 1.00, yawRoll: 0.12, stemAngle: 1.25, delay: 0.05 },
  // Wide flanking shoulder ferns arching cleanly behind the outer lilies & sunflowers
  { tipPos: new THREE.Vector3(-2.95, 2.75, -0.46), archLift: 0.38, pairs: 14, lengthScale: 1.02, yawRoll: 0.22, stemAngle: 2.85, delay: 0.12 },
  { tipPos: new THREE.Vector3( 2.95, 2.70, -0.46), archLift: 0.38, pairs: 14, lengthScale: 1.02, yawRoll: 0.22, stemAngle: 0.32, delay: 0.14 },
  // Lower wide collar ferns framing cleanly below & outside the side sunflowers
  { tipPos: new THREE.Vector3(-2.62, 1.32, -0.34), archLift: 0.22, pairs: 12, lengthScale: 0.90, yawRoll: 0.24, stemAngle: 3.55, delay: 0.16 },
  { tipPos: new THREE.Vector3( 2.62, 1.28, -0.34), archLift: 0.22, pairs: 12, lengthScale: 0.90, yawRoll: 0.24, stemAngle: 5.85, delay: 0.18 },
  { tipPos: new THREE.Vector3(-1.55, 0.72,  0.10), archLift: 0.14, pairs: 11, lengthScale: 0.76, yawRoll: 0.20, stemAngle: 4.10, delay: 0.20 },
  { tipPos: new THREE.Vector3( 1.62, 0.70,  0.10), archLift: 0.14, pairs: 11, lengthScale: 0.76, yawRoll: 0.20, stemAngle: 5.30, delay: 0.22 },
];
FERN_SPECS.forEach(createFernFrond);

// 12 AIRY BABY'S BREATH (GYPSOPHILA) FILLER SPRIGS tucked neatly in the natural pockets between flowers!
addBabysBreathSprigs([
  { pos: new THREE.Vector3(-0.76, 3.22, 0.18), branches: 6 },
  { pos: new THREE.Vector3( 0.80, 3.18, 0.18), branches: 6 },
  { pos: new THREE.Vector3(-0.84, 2.52, 0.38), branches: 6 },
  { pos: new THREE.Vector3( 0.86, 2.48, 0.38), branches: 6 },
  { pos: new THREE.Vector3(-1.82, 2.98, 0.04), branches: 6 },
  { pos: new THREE.Vector3( 1.84, 2.94, 0.04), branches: 6 },
  { pos: new THREE.Vector3(-1.26, 1.22, 0.56), branches: 6 },
  { pos: new THREE.Vector3( 0.20, 1.50, 0.76), branches: 6 },
  { pos: new THREE.Vector3( 1.24, 1.22, 0.52), branches: 6 },
  { pos: new THREE.Vector3(-0.04, 4.38, -0.52), branches: 5 },
  { pos: new THREE.Vector3(-2.12, 1.82, 0.12), branches: 5 },
  { pos: new THREE.Vector3( 2.12, 1.78, 0.12), branches: 5 },
]);

// Build Korean Layered Wrapping Paper + Champagne Satin Bow right around the unified binding point!
buildKoreanWrapperAndRibbon();

/* =========================================================================
   Celestial Atmosphere: Sacred-Geometry Rosette Rings (Video 1) & Stardust
   ========================================================================= */
function makeGlowSpriteTexture() {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(255,255,255,1)");
  grad.addColorStop(0.28, "rgba(255,244,215,0.82)");
  grad.addColorStop(0.62, "rgba(215,175,255,0.28)");
  grad.addColorStop(1.0, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const glowTex = makeGlowSpriteTexture();

const haloGroup = new THREE.Group();
haloGroup.position.set(0, 2.55, -1.35);
scene.add(haloGroup);

const haloRings = [];
function addDottedCircle(radius, count, colorHex, offsetX, offsetY, tiltX, tiltY, speed) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pos[i * 3] = offsetX + radius * Math.cos(a);
    pos[i * 3 + 1] = offsetY + radius * Math.sin(a);
    pos[i * 3 + 2] = 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.072,
    map: glowTex,
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.rotation.set(tiltX, tiltY, 0);
  haloGroup.add(pts);
  haloRings.push({ pts, mat, speed });
}

addDottedCircle(3.20, 185, 0xd8b8ff, 0, 0, 0.05, 0.04, 0.05);
addDottedCircle(3.00, 140, 0xffe08a, 0, 0, -0.12, 0.14, -0.06);
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2;
  addDottedCircle(1.52, 72, i % 2 === 0 ? 0xc7a3ff : 0xffdf85, Math.cos(a) * 1.50, Math.sin(a) * 1.50, 0, 0, 0.035);
}

// Sparkling Stardust Mound beneath the wrapped bouquet (Video 1!)
const moundCount = isMobile ? 800 : 1200;
const moundPos = new Float32Array(moundCount * 3);
const moundCol = new Float32Array(moundCount * 3);
for (let i = 0; i < moundCount; i++) {
  const r = 3.3 * Math.sqrt(Math.random());
  const th = Math.random() * Math.PI * 2;
  const y = -1.62 + 0.36 * Math.exp(-(r * r) / 2.5) + (Math.random() - 0.5) * 0.07;
  moundPos[i * 3] = r * Math.cos(th);
  moundPos[i * 3 + 1] = y;
  moundPos[i * 3 + 2] = r * Math.sin(th);
  const c = new THREE.Color().setHSL(0.73 + Math.random() * 0.13, 0.60, 0.72 + Math.random() * 0.24);
  if (Math.random() < 0.32) c.setHex(0xffe082);
  moundCol[i * 3] = c.r;
  moundCol[i * 3 + 1] = c.g;
  moundCol[i * 3 + 2] = c.b;
}
const moundGeo = new THREE.BufferGeometry();
moundGeo.setAttribute("position", new THREE.BufferAttribute(moundPos, 3));
moundGeo.setAttribute("color", new THREE.BufferAttribute(moundCol, 3));
scene.add(
  new THREE.Points(
    moundGeo,
    new THREE.PointsMaterial({
      size: 0.10,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  ),
);

// Ambient Floating Starlight Bokeh + Interactive Bloom Burst
const sparkCount = isMobile ? 160 : 240;
const sparkBase = new Float32Array(sparkCount * 3);
const sparkPos = new Float32Array(sparkCount * 3);
const sparkCol = new Float32Array(sparkCount * 3);
const sparkPhase = new Float32Array(sparkCount);

for (let i = 0; i < sparkCount; i++) {
  const r = 0.8 + Math.random() * 3.4;
  const th = Math.random() * Math.PI * 2;
  const y = -0.5 + Math.random() * 5.0;
  sparkBase[i * 3] = r * Math.cos(th);
  sparkBase[i * 3 + 1] = y;
  sparkBase[i * 3 + 2] = r * Math.sin(th);
  sparkPhase[i] = Math.random() * Math.PI * 2;
  const c = Math.random() < 0.56 ? new THREE.Color(0xffde6e) : new THREE.Color(0xe1bfff);
  sparkCol[i * 3] = c.r;
  sparkCol[i * 3 + 1] = c.g;
  sparkCol[i * 3 + 2] = c.b;
}
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3));
const sparkMat = new THREE.PointsMaterial({
  size: 0.17,
  map: glowTex,
  vertexColors: true,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
scene.add(new THREE.Points(sparkGeo, sparkMat));

const burstCount = 110;
const burstPos = new Float32Array(burstCount * 3);
const burstVel = [];
const burstCol = new Float32Array(burstCount * 3);
for (let i = 0; i < burstCount; i++) {
  burstVel.push(new THREE.Vector3());
  const c = i % 2 === 0 ? new THREE.Color(0xffe27a) : new THREE.Color(0xfff3d8);
  burstCol[i * 3] = c.r;
  burstCol[i * 3 + 1] = c.g;
  burstCol[i * 3 + 2] = c.b;
}
const burstGeo = new THREE.BufferGeometry();
burstGeo.setAttribute("position", new THREE.BufferAttribute(burstPos, 3));
burstGeo.setAttribute("color", new THREE.BufferAttribute(burstCol, 3));
const burstMat = new THREE.PointsMaterial({
  size: 0.19,
  map: glowTex,
  vertexColors: true,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
scene.add(new THREE.Points(burstGeo, burstMat));

let burstAge = 99;
let burstTriggeredThisOpen = false;
function triggerPollenBurst() {
  burstAge = 0;
  for (let i = 0; i < burstCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 0.25 + Math.random() * 1.25;
    burstPos[i * 3] = rad * Math.cos(a);
    burstPos[i * 3 + 1] = 1.65 + Math.random() * 1.15;
    burstPos[i * 3 + 2] = rad * Math.sin(a);
    burstVel[i].set(
      Math.cos(a) * (0.45 + Math.random() * 0.95),
      0.85 + Math.random() * 1.35,
      Math.sin(a) * (0.45 + Math.random() * 0.95),
    );
  }
  burstGeo.attributes.position.needsUpdate = true;
}

/* =========================================================================
   Arched 3D Glowing Stardust Particle Greeting: "Merry Christmas Patpat"
   Coalesces smoothly in a glowing arch above the bouquet when fully bloomed!
   ========================================================================= */
const archTextGroup = new THREE.Group();
scene.add(archTextGroup);

let archTextState = null;

function createArchedParticleGreeting(message) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 84px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(message, canvas.width / 2, canvas.height / 2);

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let minX = canvas.width;
  let maxX = 0;
  let minY = canvas.height;
  let maxY = 0;

  const rawPts = [];
  const step = 3;
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      const alpha = img[(y * canvas.width + x) * 4 + 3];
      if (alpha > 110) {
        rawPts.push([x, y, alpha / 255]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (rawPts.length === 0) return;

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const count = rawPts.length;

  const targetPos = new Float32Array(count * 3);
  const scatterPos = new Float32Array(count * 3);
  const currPos = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  // Graceful circular arch right above the top of the bouquet & Korean wrapper!
  const archRadius = 5.45;
  const halfAngle = 0.50; // ~57 deg total arc -> width ~5.22 units, gentle drop ~0.66 units
  const archCenterY = 0.25; // Peak sits around y = 5.70 cleanly above the y = 4.62 wrapper!
  const textHeightWorld = 0.72;

  const colGold = new THREE.Color(0xffe184);
  const colPearl = new THREE.Color(0xfff9eb);
  const colLilac = new THREE.Color(0xebd2ff);
  const cTmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const [px, py, a] = rawPts[i];
    const nx = ((px - minX) / spanX) * 2 - 1; // [-1, 1] left -> right
    const ny = 0.5 - (py - minY) / spanY;     // [+0.5 top, -0.5 bottom]

    // True circular arch coordinates (each letter tilts gracefully along the arch tangent!)
    const theta = nx * halfAngle;
    const r = archRadius + ny * textHeightWorld;
    const tx = Math.sin(theta) * r;
    const ty = archCenterY + Math.cos(theta) * r;
    const tz = 0.22 + (Math.random() - 0.5) * 0.04;

    targetPos[i * 3] = tx;
    targetPos[i * 3 + 1] = ty;
    targetPos[i * 3 + 2] = tz;

    // Initial scattered starlight positions above/around bouquet
    const sAng = Math.random() * Math.PI * 2;
    const sRad = 1.4 + Math.random() * 2.8;
    scatterPos[i * 3] = tx * 0.65 + Math.cos(sAng) * sRad * 0.65;
    scatterPos[i * 3 + 1] = ty - 0.6 + (Math.random() - 0.35) * 1.9;
    scatterPos[i * 3 + 2] = tz + Math.sin(sAng) * 1.3;

    currPos[i * 3] = scatterPos[i * 3];
    currPos[i * 3 + 1] = scatterPos[i * 3 + 1];
    currPos[i * 3 + 2] = scatterPos[i * 3 + 2];

    phases[i] = Math.random() * Math.PI * 2;

    // Warm golden-champagne stardust with sparkling pearl & faint lilac highlights
    const rnd = Math.random();
    if (rnd < 0.62) {
      cTmp.copy(colGold).lerp(colPearl, 0.35 + 0.45 * a);
    } else if (rnd < 0.88) {
      cTmp.copy(colPearl);
    } else {
      cTmp.copy(colLilac);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(currPos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: isMobile ? 0.115 : 0.105,
    map: glowTex,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.renderOrder = 10;
  archTextGroup.add(points);

  archTextState = { geo, mat, targetPos, scatterPos, phases, count };
}

// Wait briefly for Cormorant Garamond webfont so the arched particles render in crisp serif script
Promise.race([
  document.fonts ? document.fonts.ready : Promise.resolve(),
  new Promise((resolve) => setTimeout(resolve, 750)),
]).then(() => {
  createArchedParticleGreeting("Merry Christmas Patpat");
});

/* =========================================================================
   Interactive Single-Page Controls: Tap Bouquet to Bloom + Clickable Envelope
   ========================================================================= */
let bloomTimeline = 0.0;
let bloomTarget = 0.0;

const tapPrompt = document.getElementById("tap-prompt");
const envelopeStage = document.getElementById("envelope-stage");
const envelopeBtn = document.getElementById("envelope-btn");
const envelopeEl = document.getElementById("envelope");
const letterOverlay = document.getElementById("letter-overlay");
const letterBackdrop = document.getElementById("letter-backdrop");
const letterClose = document.getElementById("letter-close");

let isLetterOpen = false;

function setBloomTarget(next) {
  bloomTarget = next;
  const opening = bloomTarget > 0.5;
  tapPrompt.classList.toggle("hidden", opening);
  envelopeStage.classList.toggle("bloomed", opening);
  if (opening) burstTriggeredThisOpen = false;
}

function toggleBloom() {
  setBloomTarget(bloomTarget > 0.5 ? 0.0 : 1.0);
}

// Distinguish a clean tap/click from a 3D orbit drag!
let downX = 0;
let downY = 0;
let downTime = 0;
renderer.domElement.addEventListener("pointerdown", (e) => {
  downX = e.clientX;
  downY = e.clientY;
  downTime = performance.now();
});
renderer.domElement.addEventListener("pointerup", (e) => {
  if (isLetterOpen) return;
  const dx = e.clientX - downX;
  const dy = e.clientY - downY;
  const dt = performance.now() - downTime;
  if (dx * dx + dy * dy < 100 && dt < 420) {
    toggleBloom();
  }
});

tapPrompt.addEventListener("click", (e) => {
  e.stopPropagation();
  setBloomTarget(1.0);
});

// Envelope click -> animate flap & paper peek -> open Christmas letter modal!
function openLetter() {
  if (isLetterOpen) return;
  isLetterOpen = true;
  envelopeEl.classList.add("opening");
  setTimeout(() => {
    letterOverlay.classList.add("open");
    letterOverlay.setAttribute("aria-hidden", "false");
  }, 240);
}

function closeLetter() {
  if (!isLetterOpen) return;
  isLetterOpen = false;
  letterOverlay.classList.remove("open");
  letterOverlay.setAttribute("aria-hidden", "true");
  setTimeout(() => {
    envelopeEl.classList.remove("opening");
  }, 180);
}

envelopeBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  openLetter();
});
letterClose.addEventListener("click", (e) => {
  e.stopPropagation();
  closeLetter();
});
letterBackdrop.addEventListener("click", closeLetter);
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && isLetterOpen) closeLetter();
});

window.__bouquet = {
  setBloomInstant(val) {
    bloomTimeline = clamp01(val);
    bloomTarget = bloomTimeline;
    tapPrompt.classList.toggle("hidden", bloomTarget > 0.5);
    envelopeStage.classList.toggle("bloomed", bloomTarget > 0.5);
  },
  openLetter,
  closeLetter,
  getState: () => ({ bloomTimeline, bloomTarget, isLetterOpen }),
};

/* =========================================================================
   Choreographed 4-Stage Bud-Opening Animation Loop
   ========================================================================= */
const timer = new THREE.Timer();
timer.connect(document);
const gypsoDummy = new THREE.Object3D();

function updateStagedBloom(T, elapsed) {
  const budBreath = (1 - clamp01(T * 4)) * (0.5 + 0.5 * Math.sin(elapsed * 2.5));

  bouquetRoot.rotation.z = Math.sin(elapsed * 0.85) * 0.018;
  bouquetRoot.rotation.x = Math.cos(elapsed * 0.62) * 0.012;

  // Stage 1: Glowing light pulses travel up stems from the ribbon binding point into buds!
  const isOpening = bloomTarget > 0.5;
  let stemSurge = 0;
  for (let i = 0; i < stemPulses.length; i++) {
    const sp = stemPulses[i];
    const p = phaseWindow(T, sp.delay * 0.22, 0.24 + sp.delay * 0.22);
    if (isOpening && p > 0.01 && p < 0.99) {
      sp.orb.visible = true;
      sp.curve.getPointAt(easeInOutCubic(p), sp.orb.position);
      const env = Math.sin(p * Math.PI);
      sp.orb.material.opacity = env * 0.95;
      sp.orb.scale.setScalar(0.65 + 0.75 * env);
      stemSurge = Math.max(stemSurge, env);
    } else {
      sp.orb.visible = false;
    }
  }
  stemMat.emissiveIntensity = 0.48 + stemSurge * 0.85;

  if (isOpening && !burstTriggeredThisOpen && T >= 0.42) {
    burstTriggeredThisOpen = true;
    triggerPollenBurst();
  }

  // Fern fronds gently unfurl their pinnae as bouquet awakens
  for (let i = 0; i < fernFronds.length; i++) {
    const ff = fernFronds[i];
    const ft = easeOutCubic(phaseWindow(T, 0.06 + ff.delay * 0.4, 0.56 + ff.delay * 0.4));
    for (let m = 0; m < ff.pinnaeMeshes.length; m++) {
      setQuadraticMorph(ff.pinnaeMeshes[m], ft);
    }
  }

  // Baby's Breath tiny buds pop open into starry snowy clusters in Stage 3!
  for (let b = 0; b < babysBreathBlossoms.length; b++) {
    const bb = babysBreathBlossoms[b];
    for (let i = 0; i < bb.transforms.length; i++) {
      const tr = bb.transforms[i];
      const raw = phaseWindow(T, 0.25 + tr.delay, 0.78 + tr.delay);
      const pop = raw > 0 ? easeOutBackSoft(raw) : 0;
      const sc = tr.scale * (0.28 + 0.76 * pop);
      gypsoDummy.position.copy(tr.pos);
      gypsoDummy.quaternion.copy(tr.quat);
      gypsoDummy.scale.setScalar(sc);
      gypsoDummy.updateMatrix();
      bb.petalInst.setMatrixAt(i, gypsoDummy.matrix);
      bb.coreInst.setMatrixAt(i, gypsoDummy.matrix);
    }
    bb.petalInst.instanceMatrix.needsUpdate = true;
    bb.coreInst.instanceMatrix.needsUpdate = true;
  }

  // Staged unfolding across 5 Focal Sunflowers & 5 Smaller Secondary Lilies
  for (let i = 0; i < animatedFlowers.length; i++) {
    const f = animatedFlowers[i];
    const d = f.delay * 0.45;

    const liftT = easeInOutCubic(phaseWindow(T, 0.04 + d * 0.5, 0.40 + d * 0.5));
    const swell = Math.sin(phaseWindow(T, 0.06 + d * 0.5, 0.34 + d * 0.5) * Math.PI) * 0.065;
    // Keep bud receptacle anchored directly onto its stem tip (no detached floating buds!)
    f.pivot.position.set(
      f.basePos.x,
      f.basePos.y - 0.03 * (1 - liftT),
      f.basePos.z,
    );
    f.pivot.quaternion.slerpQuaternions(f.nodQuat, f.baseQuat, liftT);

    if (f.type === "sunflower") {
      // Stage 2: Calyx sepals peel open FIRST
      const calyxT = easeOutCubic(phaseWindow(T, 0.14 + d, 0.48 + d)) + budBreath * 0.04;
      for (let m = 0; m < f.calyxTargets.length; m++) setQuadraticMorph(f.calyxTargets[m], calyxT);

      // Stage 3a: Outer ring unfurls first
      const outerRaw = phaseWindow(T, 0.24 + d, 0.68 + d);
      const outerT = (outerRaw > 0 ? easeOutBackSoft(outerRaw) : 0) + budBreath * 0.025 + swell * 0.35;
      for (let m = 0; m < f.outerTargets.length; m++) setQuadraticMorph(f.outerTargets[m], outerT);

      // Stage 3b: Middle ring unfurls right behind outer ring
      const midRaw = phaseWindow(T, 0.34 + d, 0.78 + d);
      const midT = (midRaw > 0 ? easeOutBackSoft(midRaw) : 0) + budBreath * 0.02;
      for (let m = 0; m < f.midTargets.length; m++) setQuadraticMorph(f.midTargets[m], midT);

      // Stage 3c: Inner corona petals unfurl last!
      const innerRaw = phaseWindow(T, 0.44 + d, 0.88 + d);
      const innerT = (innerRaw > 0 ? easeOutBackSoft(innerRaw) : 0) + budBreath * 0.015;
      for (let m = 0; m < f.innerTargets.length; m++) setQuadraticMorph(f.innerTargets[m], innerT);

      // Stage 4: Fibonacci seed dome swells & amber pollen collar glows
      const discT = easeOutCubic(phaseWindow(T, 0.34 + d, 0.88 + d));
      f.discGroup.scale.setScalar(0.56 + 0.44 * discT + swell * 0.4);
      f.seedMat.emissiveIntensity = 0.05 + 0.16 * discT;
    } else if (f.type === "lily") {
      const outerRaw = phaseWindow(T, 0.22 + d, 0.72 + d);
      const outerT = (outerRaw > 0 ? easeOutBackSoft(outerRaw) : 0) + budBreath * 0.03 + swell * 0.4;
      for (let m = 0; m < f.outerTargets.length; m++) setQuadraticMorph(f.outerTargets[m], outerT);

      const innerRaw = phaseWindow(T, 0.34 + d, 0.84 + d);
      const innerT = (innerRaw > 0 ? easeOutBackSoft(innerRaw) : 0) + budBreath * 0.015;
      for (let m = 0; m < f.innerTargets.length; m++) setQuadraticMorph(f.innerTargets[m], innerT);

      const stT = easeOutCubic(phaseWindow(T, 0.48 + d, 0.94 + d));
      const stScale = 0.32 + 0.68 * stT;
      f.stamensGroup.scale.set(stScale * (0.45 + 0.55 * stT), stScale, stScale * (0.45 + 0.55 * stT));
      for (let s = 0; s < f.stamenPivots.length; s++) f.stamenPivots[s].rotation.x = 0.22 * stT;
      f.baseNodeMat.emissiveIntensity = 0.85 + 1.2 * stT + stemSurge * 0.9;
    }
  }

  const glowT = easeInOutCubic(phaseWindow(T, 0.35, 1.0));
  fillLight.intensity = 0.36 + 0.48 * glowT;
  antherMat.emissiveIntensity = 0.95 + 1.85 * glowT;
}

function animate() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  const elapsed = timer.getElapsed();

  const diff = bloomTarget - bloomTimeline;
  if (Math.abs(diff) > 0.0005) {
    const rate = diff > 0 ? 0.27 : 0.48;
    const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * rate);
    bloomTimeline = clamp01(bloomTimeline + step);
  }

  updateStagedBloom(bloomTimeline, elapsed);

  const haloOpen = easeInOutCubic(bloomTimeline);
  haloGroup.scale.setScalar(0.84 + 0.18 * haloOpen);
  haloRings.forEach((hr) => {
    hr.pts.rotation.z += hr.speed * dt;
    hr.mat.opacity = 0.28 + 0.32 * haloOpen;
  });

  // Update Arched 3D Particle Greeting ("Merry Christmas Patpat") as bouquet reaches full bloom!
  if (archTextState) {
    // Keep the arched greeting gently facing the camera horizontally if the user orbits 360°
    archTextGroup.rotation.y = Math.atan2(camera.position.x, camera.position.z);

    const formRaw = phaseWindow(bloomTimeline, 0.58, 0.99);
    const form = easeInOutCubic(formRaw);
    archTextState.mat.opacity = form > 0.01 ? Math.min(0.96, form * 1.15) : 0;

    if (form > 0.005) {
      const posAttr = archTextState.geo.attributes.position;
      const arr = posAttr.array;
      const tp = archTextState.targetPos;
      const sp = archTextState.scatterPos;
      const ph = archTextState.phases;
      const swirlAmp = (1 - form) * 0.45;
      const shimmerAmp = 0.012 * form;

      for (let i = 0; i < archTextState.count; i++) {
        const i3 = i * 3;
        const p = ph[i];
        const swirlX = Math.cos(p + form * 5.0) * swirlAmp;
        const swirlY = Math.sin(p + form * 5.0) * swirlAmp * 0.5;
        const twinkleY = Math.sin(elapsed * 2.2 + p) * shimmerAmp;
        const twinkleZ = Math.cos(elapsed * 1.8 + p) * shimmerAmp;

        arr[i3] = sp[i3] + (tp[i3] - sp[i3]) * form + swirlX;
        arr[i3 + 1] = sp[i3 + 1] + (tp[i3 + 1] - sp[i3 + 1]) * form + swirlY + twinkleY;
        arr[i3 + 2] = sp[i3 + 2] + (tp[i3 + 2] - sp[i3 + 2]) * form + twinkleZ;
      }
      posAttr.needsUpdate = true;
    }
  }

  const spAttr = sparkGeo.attributes.position;
  for (let i = 0; i < sparkCount; i++) {
    const ph = sparkPhase[i];
    const driftY = ((elapsed * 0.16 + ph) % 4.8) - 0.6;
    spAttr.array[i * 3] = sparkBase[i * 3] + Math.sin(elapsed * 0.55 + ph) * 0.18;
    spAttr.array[i * 3 + 1] = driftY + 0.35 * haloOpen;
    spAttr.array[i * 3 + 2] = sparkBase[i * 3 + 2] + Math.cos(elapsed * 0.48 + ph) * 0.18;
  }
  spAttr.needsUpdate = true;
  sparkMat.opacity = 0.42 + 0.44 * haloOpen;

  if (burstAge < 3.0) {
    burstAge += dt;
    const bpAttr = burstGeo.attributes.position;
    for (let i = 0; i < burstCount; i++) {
      bpAttr.array[i * 3] += burstVel[i].x * dt;
      bpAttr.array[i * 3 + 1] += burstVel[i].y * dt;
      bpAttr.array[i * 3 + 2] += burstVel[i].z * dt;
      burstVel[i].multiplyScalar(0.982);
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstMat.opacity = Math.max(0, 1 - burstAge / 2.8) * 0.92;
  } else {
    burstMat.opacity = 0;
  }

  controls.update();
  composer.render();
}

renderer.setAnimationLoop(animate);

window.addEventListener("resize", () => {
  updateCameraFraming(true);
  controls.update();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});
