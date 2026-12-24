import * as THREE from "./vendor/three.module.js";

const canvas = document.querySelector("#globe-canvas");
const message = document.querySelector("#message");
const fallback = document.querySelector("#fallback");
const musicHint = document.querySelector("#music-hint");
const music = document.querySelector("#music");

const snowMessages = [
  "Je vous aime très fort !",
  "Vous êtes les meilleurs parents du monde.",
  "Un gros bisou enneigé pour Papa et Maman.",
  "Merci pour tous nos beaux souvenirs.",
  "Que votre Noël soit doux et lumineux.",
  "La magie de Noël, c’est d’être ensemble."
];

const globeRadius = 1.66;
const globeCenterY = 0.39;
const globeWidth = globeRadius * 2;
const globeHeight = 4.12;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isMobileLayout = window.matchMedia("(max-width: 600px)").matches;
const isMobileDevice = isMobileLayout || navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
const lowPowerDevice = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
const snowCount = reducedMotion ? 160 : (isMobileDevice ? (lowPowerDevice ? 220 : 300) : 900);
const snowParticleRadius = 1.42;
const particles = [];
const activePointers = new Map();

let renderer;
let scene;
let camera;
let globe;
let snowGeometry;
let snowPositionAttribute;
let snowPoints;
let snowBank;
let baseCameraDistance = 8.6;
let zoom = 1;
let previousFrame = 0;
let lastShake = 0;
let shakeEnergy = 0;
let shakeWobble = 0;
let snowAccumulation = 0.03;
let messageIndex = -1;
let messageTimeout = 0;
let pinchStartDistance = 0;
let pinchStartZoom = 1;
let orientationCalibrated = false;
let orientationBaseline = { alpha: 0, beta: 0, gamma: 0 };
let motionTilt = { x: 0, y: 0, z: 0 };
let targetMotionTilt = { x: 0, y: 0, z: 0 };
let manualRotation = { x: 0.025, y: -0.08 };
let lastOrientation = null;
let lastMotionTime = 0;
let gravityEstimate = [0, 0, 9.81];
let gravityCalibrated = false;
let musicRequestToken = 0;

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function makeEnvironmentTexture() {
  const source = document.createElement("canvas");
  source.width = isMobileDevice ? 256 : 512;
  source.height = isMobileDevice ? 128 : 256;
  const context = source.getContext("2d");
  const sky = context.createLinearGradient(0, 0, 0, source.height);
  sky.addColorStop(0, "#60718c");
  sky.addColorStop(0.35, "#29354a");
  sky.addColorStop(0.72, "#151b28");
  sky.addColorStop(1, "#080c15");
  context.fillStyle = sky;
  context.fillRect(0, 0, source.width, source.height);

  const panels = [
    { x: 54, width: 35, color: "rgba(255,235,201,0.9)" },
    { x: 186, width: 20, color: "rgba(228,239,255,0.76)" },
    { x: 341, width: 46, color: "rgba(255,215,167,0.8)" },
    { x: 473, width: 25, color: "rgba(232,240,255,0.62)" }
  ];
  for (const panel of panels) {
    const glow = context.createLinearGradient(panel.x - panel.width, 0, panel.x + panel.width, 0);
    glow.addColorStop(0, "rgba(255,255,255,0)");
    glow.addColorStop(0.5, panel.color);
    glow.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = glow;
    context.fillRect(panel.x - panel.width, 0, panel.width * 2, source.height);
  }
  const texture = new THREE.CanvasTexture(source);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeWoodTexture() {
  const source = document.createElement("canvas");
  source.width = 512;
  source.height = 256;
  const context = source.getContext("2d");
  const grain = context.createLinearGradient(0, 0, 0, source.height);
  grain.addColorStop(0, "#8c5139");
  grain.addColorStop(0.18, "#61382c");
  grain.addColorStop(0.46, "#925536");
  grain.addColorStop(0.72, "#623529");
  grain.addColorStop(1, "#3b2525");
  context.fillStyle = grain;
  context.fillRect(0, 0, source.width, source.height);
  for (let i = 0; i < 46; i += 1) {
    const y = Math.random() * source.height;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(150, y - 10 + Math.random() * 20, 350, y + Math.random() * 18, source.width, y - 5);
    context.strokeStyle = i % 4 === 0 ? "rgba(239,185,123,0.13)" : "rgba(32,15,17,0.13)";
    context.lineWidth = Math.random() * 2 + 0.5;
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(source);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

function makePlaqueTexture() {
  const source = document.createElement("canvas");
  source.width = 1024;
  source.height = 180;
  const context = source.getContext("2d");
  context.clearRect(0, 0, source.width, source.height);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#ffe4ae";
  context.shadowColor = "rgba(255,208,132,0.42)";
  context.shadowBlur = 12;
  context.font = "600 112px Caveat, cursive";
  context.fillText("Joyeux Noël Papa et Maman", source.width / 2, source.height / 2 + 2, 980);
  const texture = new THREE.CanvasTexture(source);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addBox(parent, size, position, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, topRadius, bottomRadius, height, position, material, segments = 48) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(topRadius, bottomRadius, height, segments, 1),
    material
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addTorus(parent, radius, tube, y, material, segments = 96) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, segments), material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.y = y;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function createHouse(x, y, z, width, height, wallColor, roofColor) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  globe.add(group);
  const walls = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82 });
  const roof = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.68 });
  const snow = new THREE.MeshStandardMaterial({ color: "#f0f3f0", roughness: 0.94 });
  const door = new THREE.MeshStandardMaterial({ color: "#422f2c", roughness: 0.76 });
  const window = new THREE.MeshStandardMaterial({
    color: "#ffd894",
    emissive: "#ffab55",
    emissiveIntensity: 1.5,
    roughness: 0.3
  });

  addBox(group, [width, height, width * 0.78], [0, height / 2, 0], walls);
  if (isMobileDevice) {
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(width * 0.72, height * 0.32, 4),
      new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.72 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = height * 1.03;
    roof.castShadow = true;
    group.add(roof);
    addBox(group, [width * 0.22, height * 0.22, 0.04], [-width * 0.25, height * 0.66, width * 0.41], window);
    return group;
  }
  addBox(group, [width * 0.66, height * 0.15, width * 0.92], [-width * 0.17, height * 1.01, 0], roof, [0, 0, -0.57]);
  addBox(group, [width * 0.66, height * 0.15, width * 0.92], [width * 0.17, height * 1.01, 0], roof, [0, 0, 0.57]);
  addBox(group, [width * 0.83, height * 0.06, width * 0.88], [0, height * 1.13, 0], snow);
  addBox(group, [width * 0.2, height * 0.45, 0.035], [0, height * 0.23, width * 0.4], door);
  addBox(group, [width * 0.22, height * 0.22, 0.04], [-width * 0.25, height * 0.66, width * 0.41], window);

  return group;
}

function createTree(x, groundY, z, height, bulbColor = "#ffd98f") {
  const tree = new THREE.Group();
  tree.position.set(x, groundY, z);
  globe.add(tree);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: "#5b3929", roughness: 0.93 });
  const foliageMaterials = [
    new THREE.MeshStandardMaterial({ color: "#1d5447", roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: "#245d4b", roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ color: "#2c6852", roughness: 0.78 })
  ];
  const snowMaterial = new THREE.MeshStandardMaterial({ color: "#f4f6f3", roughness: 0.9 });
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: bulbColor,
    emissive: bulbColor,
    emissiveIntensity: 2.2,
    roughness: 0.2
  });

  addCylinder(tree, height * 0.05, height * 0.075, height * 0.25, [0, height * 0.12, 0], trunkMaterial, 10);
  const layerCount = isMobileDevice ? 2 : 3;
  for (let layer = 0; layer < layerCount; layer += 1) {
    const layerHeight = height * (0.53 - layer * (isMobileDevice ? 0.12 : 0.07));
    const radius = height * (0.31 - layer * (isMobileDevice ? 0.07 : 0.035));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, layerHeight, 10), foliageMaterials[layer]);
    cone.position.y = height * (0.38 + layer * 0.22);
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
    const snowCap = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.26, 10, 7),
      snowMaterial
    );
    snowCap.scale.set(1.35, 0.42, 1);
    snowCap.position.set(0, cone.position.y + layerHeight * 0.39, 0);
    tree.add(snowCap);
  }
  for (let i = 0; i < (isMobileDevice ? 2 : 3); i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(height * 0.034, 10, 8), lightMaterial);
    bulb.position.set(Math.sin(i * 2.1) * height * 0.17, height * (0.34 + i * 0.19), height * 0.17);
    tree.add(bulb);
  }
  return tree;
}

function createCenterpiece() {
  const tree = createTree(0, -0.95, 0.02, 0.88, "#ffe0a0");
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.085, 0),
    new THREE.MeshBasicMaterial({ color: "#ffe2a0" })
  );
  star.position.set(0, 0.76, 0.02);
  tree.add(star);

  const ribbon = new THREE.MeshStandardMaterial({ color: "#e5bd79", roughness: 0.42, metalness: 0.28 });
  const presentMaterials = [
    new THREE.MeshStandardMaterial({ color: "#a83f3c", roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: "#315b4a", roughness: 0.58 })
  ];
  for (const [index, x] of [-1, 1].entries()) {
    const present = new THREE.Group();
    present.position.set(x * 0.2, -0.86, 0.25);
    globe.add(present);
    addBox(present, [0.2, 0.19, 0.17], [0, 0, 0], presentMaterials[index]);
    addBox(present, [0.035, 0.2, 0.176], [0, 0, 0], ribbon);
    addBox(present, [0.205, 0.028, 0.18], [0, 0.1, 0], ribbon);
  }
}

function createVillage() {
  const snowGroundMaterial = new THREE.MeshStandardMaterial({ color: "#e7f0f1", roughness: 0.94 });
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 0.96, 0.12, isMobileDevice ? 32 : 64),
    snowGroundMaterial
  );
  ground.position.set(0, -1.01, 0);
  ground.receiveShadow = true;
  globe.add(ground);

  const farGround = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, isMobileDevice ? 20 : 32, isMobileDevice ? 12 : 18),
    new THREE.MeshStandardMaterial({ color: "#eaf1f3", roughness: 0.96 })
  );
  farGround.scale.set(1.12, 0.11, 0.78);
  farGround.position.set(0, -0.95, -0.12);
  globe.add(farGround);

  createHouse(-0.74, -0.95, -0.44, 0.51, 0.45, "#9d5e4d", "#513c49");
  createHouse(0.72, -0.95, -0.48, 0.49, 0.41, "#b47a54", "#60444b");
  createHouse(-0.27, -0.95, -0.76, 0.39, 0.32, "#806159", "#514751");
  if (!isMobileDevice) createHouse(0.25, -0.95, -0.79, 0.37, 0.30, "#76564d", "#59444a");

  createTree(-0.87, -0.95, 0.04, 0.82, "#ffdb9a");
  createTree(0.87, -0.95, 0.04, 0.86, "#ffd389");
  if (!isMobileDevice) {
    createTree(-0.62, -0.95, -0.48, 0.65, "#f6d990");
    createTree(0.62, -0.95, -0.48, 0.67, "#ffcf7e");
    createTree(-0.37, -0.95, -0.72, 0.52, "#ffe8a9");
    createTree(0.38, -0.95, -0.72, 0.54, "#ffd58a");
  } else {
    createTree(-0.55, -0.95, -0.56, 0.58, "#f6d990");
    createTree(0.55, -0.95, -0.56, 0.6, "#ffcf7e");
  }
}

function createWoodenBase() {
  const woodTexture = makeWoodTexture();
  const wood = new THREE.MeshStandardMaterial({
    map: woodTexture,
    color: "#d1a17c",
    roughness: 0.27,
    metalness: 0.08,
    envMapIntensity: 0.72
  });
  const gold = new THREE.MeshPhysicalMaterial({
    color: "#d9ad62",
    metalness: 0.82,
    roughness: 0.2,
    clearcoat: 0.7,
    envMapIntensity: 1.2
  });
  const plaqueBacking = new THREE.MeshStandardMaterial({ color: "#422622", roughness: 0.34, metalness: 0.14 });

  addCylinder(globe, 0.98, 1.03, 0.6, [0, -1.44, 0], wood);
  addCylinder(globe, 0.79, 1.08, 0.16, [0, -1.17, 0], gold);
  addCylinder(globe, 1.03, 0.97, 0.16, [0, -1.81, 0], wood);
  addCylinder(globe, 0.99, 0.91, 0.075, [0, -1.925, 0], gold);
  addTorus(globe, 1.075, 0.032, -1.225, gold);
  addTorus(globe, 1.035, 0.025, -1.68, gold);

  addBox(globe, [1.52, 0.245, 0.075], [0, -1.49, 1.045], gold);
  addBox(globe, [1.43, 0.188, 0.035], [0, -1.49, 1.091], plaqueBacking);
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.34, 0.14),
    new THREE.MeshBasicMaterial({ map: makePlaqueTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false })
  );
  plaque.position.set(0, -1.49, 1.113);
  globe.add(plaque);
}

function createSnowParticles() {
  const positions = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i += 1) {
    const radius = Math.cbrt(Math.random()) * snowParticleRadius;
    const theta = Math.random() * Math.PI * 2;
    const vertical = randomBetween(-1, 1);
    const horizontal = Math.sqrt(1 - vertical * vertical);
    const x = radius * horizontal * Math.cos(theta);
    const y = radius * vertical;
    const z = radius * horizontal * Math.sin(theta);
    const index = i * 3;
    positions[index] = x;
    positions[index + 1] = y;
    positions[index + 2] = z;
    particles.push({
      x,
      y,
      z,
      vx: randomBetween(-0.035, 0.035),
      vy: randomBetween(-0.075, 0.025),
      vz: randomBetween(-0.035, 0.035),
      phase: Math.random() * Math.PI * 2
    });
  }
  snowGeometry = new THREE.BufferGeometry();
  snowPositionAttribute = new THREE.BufferAttribute(positions, 3);
  snowPositionAttribute.setUsage(THREE.DynamicDrawUsage);
  snowGeometry.setAttribute("position", snowPositionAttribute);

  const flakeCanvas = document.createElement("canvas");
  flakeCanvas.width = isMobileDevice ? 16 : 32;
  flakeCanvas.height = isMobileDevice ? 16 : 32;
  const flakeContext = flakeCanvas.getContext("2d");
  const flakeCenter = flakeCanvas.width / 2;
  const flakeGlow = flakeContext.createRadialGradient(flakeCenter, flakeCenter, 1, flakeCenter, flakeCenter, flakeCenter);
  flakeGlow.addColorStop(0, "rgba(255,255,255,1)");
  flakeGlow.addColorStop(0.44, "rgba(245,250,255,0.9)");
  flakeGlow.addColorStop(1, "rgba(220,238,255,0)");
  flakeContext.fillStyle = flakeGlow;
  flakeContext.fillRect(0, 0, flakeCanvas.width, flakeCanvas.height);
  const flakeTexture = new THREE.CanvasTexture(flakeCanvas);
  const material = new THREE.PointsMaterial({
    color: "#eff7ff",
    size: isMobileDevice ? 0.048 : 0.038,
    map: flakeTexture,
    transparent: true,
    opacity: 0.93,
    alphaTest: 0.06,
    depthWrite: false,
    sizeAttenuation: true
  });
  snowPoints = new THREE.Points(snowGeometry, material);
  snowPoints.frustumCulled = false;
  snowPoints.renderOrder = 3;
  const snowGroup = new THREE.Group();
  snowGroup.position.y = globeCenterY;
  snowGroup.add(snowPoints);
  globe.add(snowGroup);

  snowBank = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 32, 20),
    new THREE.MeshStandardMaterial({ color: "#eaf2f4", roughness: 0.9 })
  );
  snowBank.scale.set(1.5, 0.15, 0.75);
  snowBank.position.set(0, -0.96, 0.08);
  snowBank.receiveShadow = true;
  globe.add(snowBank);
}

function createGlass() {
  const glassMaterial = isMobileDevice
    ? new THREE.MeshBasicMaterial({
      color: "#d7ecff",
      transparent: true,
      opacity: 0.075,
      side: THREE.FrontSide,
      depthWrite: false
    })
    : new THREE.MeshPhysicalMaterial({
      color: "#d7ecff",
      metalness: 0.015,
      roughness: 0.035,
      transmission: 0.93,
      thickness: 0.22,
      ior: 1.26,
      clearcoat: 1,
      clearcoatRoughness: 0.018,
      envMapIntensity: 1.35,
      side: THREE.FrontSide,
      depthWrite: false
    });
  const glassSegments = isMobileDevice ? 40 : 80;
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(globeRadius, glassSegments, isMobileDevice ? 28 : 56),
    glassMaterial
  );
  glass.position.y = globeCenterY;
  glass.renderOrder = 10;
  glass.castShadow = false;
  glass.receiveShadow = false;
  globe.add(glass);

  const fresnelMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vViewWorld;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewWorld = cameraPosition - worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalWorld;
      varying vec3 vViewWorld;
      void main() {
        float facing = abs(dot(normalize(vNormalWorld), normalize(vViewWorld)));
        float rim = pow(1.0 - clamp(facing, 0.0, 1.0), 2.35);
        float alpha = 0.025 + rim * 0.29;
        gl_FragColor = vec4(vec3(0.72, 0.86, 1.0), alpha);
      }
    `
  });
  const rim = new THREE.Mesh(
    new THREE.SphereGeometry(globeRadius * 1.002, isMobileDevice ? 40 : 72, isMobileDevice ? 28 : 48),
    fresnelMaterial
  );
  rim.position.y = globeCenterY;
  rim.renderOrder = 11;
  globe.add(rim);

  const highlightMaterial = new THREE.MeshBasicMaterial({
    color: "#f5fbff",
    transparent: true,
    opacity: 0.52,
    depthWrite: false
  });
  const leftPoints = [];
  for (let i = 0; i <= 30; i += 1) {
    const t = i / 30;
    const y = -0.68 + t * 1.68;
    const x = -1.24 + Math.sin(t * Math.PI) * 0.11;
    const dy = y - globeCenterY;
    const z = Math.sqrt(Math.max(0, globeRadius * globeRadius - x * x - dy * dy)) + 0.012;
    leftPoints.push(new THREE.Vector3(x, y, z));
  }
  const leftCurve = new THREE.CatmullRomCurve3(leftPoints);
  const highlight = new THREE.Mesh(new THREE.TubeGeometry(leftCurve, 48, 0.022, 7, false), highlightMaterial);
  highlight.renderOrder = 12;
  globe.add(highlight);

  const crownPoints = [];
  for (let i = 0; i <= 20; i += 1) {
    const t = i / 20;
    const x = -0.3 + t * 0.7;
    const y = 1.78 + Math.sin(t * Math.PI) * 0.05;
    const dy = y - globeCenterY;
    const z = Math.sqrt(Math.max(0.03, globeRadius * globeRadius - x * x - dy * dy)) + 0.014;
    crownPoints.push(new THREE.Vector3(x, y, z));
  }
  const crown = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(crownPoints), 32, 0.014, 6, false),
    new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, depthWrite: false })
  );
  crown.renderOrder = 12;
  globe.add(crown);
}

function createScene() {
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobileDevice,
      alpha: false,
      powerPreference: isMobileDevice ? "low-power" : "high-performance"
    });
  } catch (error) {
    fallback.hidden = false;
    console.error("WebGL n’a pas pu démarrer.", error);
    return false;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 0.82 : 1.35));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = false;

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b1222");
  if (!isMobileDevice) {
    scene.environment = makeEnvironmentTexture();
    scene.environmentIntensity = 0.78;
  }
  scene.fog = new THREE.FogExp2("#0b1222", 0.022);

  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 60);
  scene.add(camera);

  const hemisphere = new THREE.HemisphereLight("#bcd4f0", "#302628", 1.55);
  scene.add(hemisphere);
  const keyLight = new THREE.DirectionalLight("#ffe1b4", 3.2);
  keyLight.position.set(-3.8, 5.2, 5.5);
  scene.add(keyLight);

  const coolFill = new THREE.DirectionalLight("#8eafff", 1.15);
  coolFill.position.set(4, 1.4, 2.8);
  scene.add(coolFill);

  globe = new THREE.Group();
  globe.rotation.y = manualRotation.y;
  globe.rotation.x = manualRotation.x;
  scene.add(globe);

  createVillage();
  createCenterpiece();
  createWoodenBase();

  const warmGlow = new THREE.PointLight("#ffb96f", 1.2, 4.2, 2);
  warmGlow.position.set(0, 0.2, 0.35);
  globe.add(warmGlow);

  createSnowParticles();
  createGlass();
  resizeScene();
  return true;
}

function resizeScene() {
  if (!renderer || !camera) return;
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 0.82 : 1.35));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const verticalSpan = Math.max(globeHeight * 1.12, (globeWidth / camera.aspect) * 1.08);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(verticalSpan / (2 * baseCameraDistance)));
  camera.position.set(0, 0.04, baseCameraDistance / zoom);
  camera.lookAt(0, 0.04, 0);
  camera.updateProjectionMatrix();
}

function respawnParticle(particle, burst = false) {
  particle.y = burst ? randomBetween(-0.05, 0.95) : randomBetween(0.25, 1.24);
  const maxRadius = Math.sqrt(Math.max(0, snowParticleRadius ** 2 - particle.y ** 2));
  const radius = Math.sqrt(Math.random()) * maxRadius;
  const angle = Math.random() * Math.PI * 2;
  particle.x = Math.cos(angle) * radius;
  particle.z = Math.sin(angle) * radius;
  particle.vx = randomBetween(-0.025, 0.025);
  particle.vy = randomBetween(-0.045, -0.012);
  particle.vz = randomBetween(-0.025, 0.025);
}

function updateSnow(delta) {
  if (!snowPositionAttribute) return;
  const positions = snowPositionAttribute.array;
  const swirl = shakeEnergy * 1.8;
  for (let i = 0; i < particles.length; i += 1) {
    const particle = particles[i];
    particle.phase += delta;
    particle.vx += (-particle.z * swirl + Math.sin(particle.phase * 1.7) * 0.012) * delta;
    particle.vz += (particle.x * swirl + Math.cos(particle.phase * 1.3) * 0.01) * delta;
    particle.vy -= (0.1 + shakeEnergy * 0.36) * delta;
    particle.vx *= Math.exp(-0.5 * delta);
    particle.vy *= Math.exp(-0.32 * delta);
    particle.vz *= Math.exp(-0.5 * delta);
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    particle.z += particle.vz * delta;

    const radiusSquared = particle.x ** 2 + particle.y ** 2 + particle.z ** 2;
    if (radiusSquared > snowParticleRadius ** 2) {
      const inverseRadius = 1 / Math.sqrt(radiusSquared);
      const nx = particle.x * inverseRadius;
      const ny = particle.y * inverseRadius;
      const nz = particle.z * inverseRadius;
      particle.x = nx * snowParticleRadius;
      particle.y = ny * snowParticleRadius;
      particle.z = nz * snowParticleRadius;
      const outward = particle.vx * nx + particle.vy * ny + particle.vz * nz;
      if (outward > 0) {
        particle.vx -= outward * 1.7 * nx;
        particle.vy -= outward * 1.7 * ny;
        particle.vz -= outward * 1.7 * nz;
      }
    }

    const snowX = particle.x / 1.08;
    const snowZ = particle.z / 0.54;
    const snowFootprint = snowX * snowX + snowZ * snowZ;
    if (snowFootprint < 1 && particle.vy < 0) {
      const snowTop = -0.95 + 0.72 * snowBank.scale.y * Math.sqrt(1 - snowFootprint);
      const particleGround = snowTop - globeCenterY;
      if (particle.y <= particleGround) {
        snowAccumulation = Math.min(0.14, snowAccumulation + 0.000035);
        respawnParticle(particle);
      }
    }
    const index = i * 3;
    positions[index] = particle.x;
    positions[index + 1] = particle.y;
    positions[index + 2] = particle.z;
  }
  snowPositionAttribute.needsUpdate = true;
  snowBank.scale.y = 0.12 + snowAccumulation * 0.72;
  shakeEnergy *= Math.exp(-1.05 * delta);
}

function animate(now) {
  window.requestAnimationFrame(animate);
  if (document.hidden) return;
  if (previousFrame && now - previousFrame < 1000 / 60) return;
  const delta = previousFrame ? Math.min((now - previousFrame) / 1000, 0.035) : 0;
  previousFrame = now;
  const tiltBlend = 1 - Math.exp(-5.5 * delta);
  motionTilt.x += (targetMotionTilt.x - motionTilt.x) * tiltBlend;
  motionTilt.y += (targetMotionTilt.y - motionTilt.y) * tiltBlend;
  motionTilt.z += (targetMotionTilt.z - motionTilt.z) * tiltBlend;
  if (globe) {
    shakeWobble += (shakeEnergy - shakeWobble) * tiltBlend;
    globe.rotation.x = THREE.MathUtils.clamp(manualRotation.x + motionTilt.x, -0.48, 0.48);
    globe.rotation.y = manualRotation.y + motionTilt.y;
    globe.rotation.z = motionTilt.z + Math.sin(now * 0.025) * shakeWobble * 0.05;
  }
  updateSnow(delta);
  renderer.render(scene, camera);
}

async function loadMessages() {
  try {
    const response = await fetch("./messages.txt", { cache: "no-cache" });
    if (!response.ok) return;
    const lines = (await response.text())
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
    if (lines.length) snowMessages.splice(0, snowMessages.length, ...lines);
  } catch {
    // The built-in messages remain available offline.
  }
}

function showSnowMessage() {
  messageIndex = (messageIndex + 1) % snowMessages.length;
  message.textContent = snowMessages[messageIndex];
  message.classList.add("visible");
  window.clearTimeout(messageTimeout);
  messageTimeout = window.setTimeout(() => message.classList.remove("visible"), 3700);
}

function shakeSnow(strength = 0.9) {
  const now = performance.now();
  if (now - lastShake < 420) return;
  lastShake = now;
  shakeEnergy = Math.min(1.8, Math.max(shakeEnergy, strength));
  snowAccumulation = Math.max(0.02, snowAccumulation - 0.025 * strength);
  for (const particle of particles) {
    const angle = Math.atan2(particle.z, particle.x) + Math.PI / 2;
    const force = randomBetween(0.08, 0.2) * strength;
    particle.vx += Math.cos(angle) * force + randomBetween(-0.07, 0.07) * strength;
    particle.vy += randomBetween(0.12, 0.34) * strength;
    particle.vz += Math.sin(angle) * force + randomBetween(-0.07, 0.07) * strength;
  }
  showSnowMessage();
  if ("vibrate" in navigator) navigator.vibrate?.(Math.round(45 + strength * 70));
}

function getAngleDifference(angle, baseline) {
  return ((angle - baseline + 540) % 360) - 180;
}

function onDeviceOrientation(event) {
  if (event.beta == null || event.gamma == null) return;
  const alpha = event.alpha ?? 0;
  if (!orientationCalibrated) {
    orientationBaseline = { alpha, beta: event.beta, gamma: event.gamma };
    orientationCalibrated = true;
    return;
  }

  const beta = getAngleDifference(event.beta, orientationBaseline.beta);
  const gamma = getAngleDifference(event.gamma, orientationBaseline.gamma);
  const heading = getAngleDifference(alpha, orientationBaseline.alpha);
  targetMotionTilt.x = THREE.MathUtils.clamp(beta * 0.0028, -0.13, 0.13);
  targetMotionTilt.y = THREE.MathUtils.clamp(heading * 0.0015, -0.12, 0.12);
  targetMotionTilt.z = THREE.MathUtils.clamp(-gamma * 0.0028, -0.13, 0.13);

  if (lastOrientation) {
    const changeBeta = THREE.MathUtils.clamp(getAngleDifference(event.beta, lastOrientation.beta), -12, 12) * Math.PI / 180;
    const changeGamma = THREE.MathUtils.clamp(getAngleDifference(event.gamma, lastOrientation.gamma), -12, 12) * Math.PI / 180;
    const change = Math.hypot(changeBeta, changeGamma);
    if (change > 0.008) {
      shakeEnergy = Math.max(shakeEnergy, Math.min(0.55, change * 1.5));
      for (const particle of particles) {
        particle.vx -= changeGamma * 0.8;
        particle.vz += changeBeta * 0.8;
      }
    }
  }
  lastOrientation = { beta: event.beta, gamma: event.gamma };
}

function onDeviceMotion(event) {
  const hasLinearAcceleration = event.acceleration?.x != null
    && event.acceleration.y != null
    && event.acceleration.z != null;
  const acceleration = hasLinearAcceleration ? event.acceleration : event.accelerationIncludingGravity;
  if (!acceleration || acceleration.x == null || acceleration.y == null || acceleration.z == null) return;

  const current = [acceleration.x, acceleration.y, acceleration.z];
  const elapsed = lastMotionTime ? THREE.MathUtils.clamp((event.timeStamp - lastMotionTime) / 1000, 0, 0.1) : 0.02;
  lastMotionTime = event.timeStamp;
  if (!hasLinearAcceleration) {
    if (!gravityCalibrated) {
      gravityEstimate = current.slice();
      gravityCalibrated = true;
      return;
    }
    const gravityBlend = 1 - Math.exp(-elapsed / 0.8);
    for (let axis = 0; axis < 3; axis += 1) {
      gravityEstimate[axis] += (current[axis] - gravityEstimate[axis]) * gravityBlend;
      current[axis] -= gravityEstimate[axis];
    }
  }
  const movement = Math.hypot(...current);
  if (movement > 4.5 && performance.now() - lastShake > 520) {
    shakeSnow(THREE.MathUtils.clamp((movement - 3.5) / 7, 0.45, 1.35));
  }
}

function startMusicAutomatically() {
  if (!music.paused) return;
  const request = ++musicRequestToken;
  music.volume = 0.48;
  music.play().then(() => {
    if (request !== musicRequestToken) return;
    musicHint.hidden = true;
  }).catch((error) => {
    if (request !== musicRequestToken) return;
    if (error.name === "NotAllowedError") {
      musicHint.textContent = "Touchez la boule pour lancer la musique";
      musicHint.hidden = false;
      console.info("Le navigateur bloque la musique automatique sans interaction.");
      return;
    }
    musicHint.textContent = "La musique est indisponible sur cet appareil";
    musicHint.hidden = false;
    console.error("La musique n’a pas pu démarrer.", error);
  });
}

function resumeMusicOnTouch() {
  if (music.paused) startMusicAutomatically();
}

function fitCameraToZoom() {
  if (!camera) return;
  camera.position.z = baseCameraDistance / zoom;
  camera.updateProjectionMatrix();
}

function onPointerDown(event) {
  canvas.setPointerCapture(event.pointerId);
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (activePointers.size === 2) {
    const points = Array.from(activePointers.values());
    pinchStartDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    pinchStartZoom = zoom;
  }
}

function onPointerMove(event) {
  const point = activePointers.get(event.pointerId);
  if (!point) return;
  const dx = event.clientX - point.x;
  const dy = event.clientY - point.y;
  point.x = event.clientX;
  point.y = event.clientY;

  if (activePointers.size >= 2) {
    const points = Array.from(activePointers.values());
    const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    if (pinchStartDistance > 0) {
      zoom = THREE.MathUtils.clamp(pinchStartZoom * distance / pinchStartDistance, 0.86, 1.1);
      fitCameraToZoom();
    }
    return;
  }

  manualRotation.y += dx * 0.007;
  manualRotation.x = THREE.MathUtils.clamp(manualRotation.x + dy * 0.005, -0.48, 0.48);
}

function onPointerUp(event) {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) pinchStartDistance = 0;
}

async function start() {
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.info("Le mode hors ligne ne peut pas être activé ici.", error);
    });
  }
  await document.fonts.ready;
  if (!createScene()) return;

  window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
  window.addEventListener("deviceorientation", onDeviceOrientation, { passive: true });
  canvas.addEventListener("click", resumeMusicOnTouch);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoom = THREE.MathUtils.clamp(zoom - Math.sign(event.deltaY) * 0.045, 0.86, 1.1);
    fitCameraToZoom();
  }, { passive: false });

  window.addEventListener("resize", resizeScene, { passive: true });
  window.addEventListener("orientationchange", () => window.setTimeout(resizeScene, 150), { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) previousFrame = 0;
  });

  loadMessages();
  window.requestAnimationFrame(animate);
  startMusicAutomatically();
}

start().catch((error) => {
  fallback.hidden = false;
  console.error("La scène 3D n’a pas pu démarrer.", error);
});
