import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { readHand, readClick, zoomFromHands, rollFromHands, swipeHitsObject, sustainOpen } from './gestures.js';
import './style.css';

const video = document.querySelector('#camera');
const skeleton = document.querySelector('#skeleton');
const context = skeleton.getContext('2d');
const layer = document.querySelector('#three-layer');
const cursor = document.querySelector('#hand-cursor');
const buttons = [...document.querySelectorAll('.shape-button')];
const clearButton = document.querySelector('#clear-button');
const hint = document.querySelector('#hint');
const startScreen = document.querySelector('#start-screen');
const startButton = document.querySelector('#start-button');
const startError = document.querySelector('#start-error');

const scene = new THREE.Scene();
const edgePoint = new THREE.Vector3();
const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
camera.position.z = 12;
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
layer.appendChild(renderer.domElement);

const BONES = [
  [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12],
  [0, 13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17, 5],
];
const SHAPE_NAMES = {
  cube: 'KUBUS',
  sphere: 'BOLA',
  cylinder: 'TABUNG',
  pyramid: 'PIRAMIDA SEGITIGA',
};

let handLandmarker;
let hologram;
let activeShape;
let targetScale = 1.1;
let fitScale = 1;
let zoomStartSpan = null;
let zoomStartScale = 1;
let rotateStartAngle = null;
let rotateStartRoll = 0;
let targetRoll = 0;
let lastTwoHandsAt = -Infinity;
let dragStartPalmX = null;
let dragStartX = 0;
let targetX = 0;
let swipeSamples = [];
const openConfirmedAt = new Map();
let pinchArmed = false;
let lastVideoTime = -1;
let aimedButton;
let aimedAt = 0;
let explosion;
let lastRenderAt = performance.now();

function setHint(message) {
  if (hint.textContent !== message) hint.textContent = message;
}

function resize() {
  const width = layer.clientWidth;
  const height = layer.clientHeight;
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  camera.left = -4 * width / height;
  camera.right = 4 * width / height;
  camera.top = 4;
  camera.bottom = -4;
  camera.updateProjectionMatrix();
  fitScale = Math.min(1, (camera.right - camera.left) / 5.2);
  skeleton.width = Math.round(width * pixelRatio);
  skeleton.height = Math.round(height * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function videoPoint(point) {
  const width = layer.clientWidth;
  const height = layer.clientHeight;
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  return {
    x: point.x * video.videoWidth * scale + (width - video.videoWidth * scale) / 2,
    y: point.y * video.videoHeight * scale + (height - video.videoHeight * scale) / 2,
  };
}

function drawSkeleton(hands) {
  context.clearRect(0, 0, layer.clientWidth, layer.clientHeight);
  context.strokeStyle = 'rgba(212, 227, 230, .42)';
  context.fillStyle = 'rgba(233, 241, 242, .82)';
  context.lineWidth = 1.25;
  context.shadowColor = '#b7cdd1';
  context.shadowBlur = 7;
  for (const points of hands) {
    for (const bone of BONES) {
      context.beginPath();
      bone.forEach((index, i) => {
        const point = videoPoint(points[index]);
        if (i === 0) context.moveTo(point.x, point.y);
        else context.lineTo(point.x, point.y);
      });
      context.stroke();
    }
    for (const index of [4, 8, 12, 16, 20]) {
      const { x, y } = videoPoint(points[index]);
      context.beginPath();
      context.arc(x, y, 2.3, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.shadowBlur = 0;
}

function addPath(group, points, material, closed = false) {
  const positions = [...points, ...(closed ? [points[0]] : [])].flatMap(point => [point.x, point.y, point.z]);
  const geometry = new LineGeometry();
  geometry.setPositions(positions);
  const line = new Line2(geometry, material);
  line.userData.points = points;
  group.add(line);
  return line;
}

function circle(radius, y, segments = 80) {
  return Array.from({ length: segments }, (_, i) => {
    const angle = i / segments * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  });
}

function makeHologram(type) {
  const group = new THREE.Group();
  const lines = new THREE.Group();
  const core = new LineMaterial({ color: 0xe4eeef, linewidth: 5.5, transparent: true, opacity: .96, depthWrite: false, alphaToCoverage: true });
  const accent = new LineMaterial({ color: 0xaabfc4, linewidth: 2.2, transparent: true, opacity: .38, depthWrite: false, blending: THREE.AdditiveBlending });
  group.add(lines);

  if (type === 'cube') {
    for (const z of [-1.2, 1.2]) {
      addPath(lines, [
        new THREE.Vector3(-1.2, -1.2, z), new THREE.Vector3(1.2, -1.2, z),
        new THREE.Vector3(1.2, 1.2, z), new THREE.Vector3(-1.2, 1.2, z),
      ], core, true);
    }
    for (const x of [-1.2, 1.2]) for (const y of [-1.2, 1.2]) {
      addPath(lines, [new THREE.Vector3(x, y, -1.2), new THREE.Vector3(x, y, 1.2)], core);
    }
  } else if (type === 'sphere') {
    const radius = 1.36;
    for (const latitude of [-Math.PI / 3, -Math.PI / 6, 0, Math.PI / 6, Math.PI / 3]) {
      addPath(lines, circle(Math.cos(latitude) * radius, Math.sin(latitude) * radius), core, true);
    }
    for (let i = 0; i < 6; i++) {
      const angle = i / 6 * Math.PI;
      addPath(lines, Array.from({ length: 80 }, (_, j) => {
        const arc = j / 80 * Math.PI * 2;
        return new THREE.Vector3(
          Math.cos(arc) * Math.cos(angle) * radius,
          Math.sin(arc) * radius,
          Math.cos(arc) * Math.sin(angle) * radius
        );
      }), core, true);
    }
  } else if (type === 'cylinder') {
    for (const y of [-1.35, 1.35]) addPath(lines, circle(1.12, y), core, true);
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * Math.PI * 2;
      const x = Math.cos(angle) * 1.12;
      const z = Math.sin(angle) * 1.12;
      addPath(lines, [new THREE.Vector3(x, -1.35, z), new THREE.Vector3(x, 1.35, z)], core);
    }
  } else {
    const base = Array.from({ length: 3 }, (_, i) => {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / 3;
      return new THREE.Vector3(Math.cos(angle) * 1.5, -1.15, Math.sin(angle) * 1.5);
    });
    const apex = new THREE.Vector3(0, 1.5, 0);
    addPath(lines, base, core, true);
    for (const vertex of base) addPath(lines, [vertex, apex], core);
  }

  addPath(group, circle(1.65, -1.7), accent, true);
  const scan = addPath(group, circle(1.48, 0), accent, true);
  group.userData.scan = scan;
  group.position.set(-Math.min(.35, (camera.right - camera.left) * .07), .3, 0);
  group.rotation.order = 'ZYX';
  group.rotation.set(-.18, .48, 0);
  group.scale.setScalar(.95 * fitScale);
  return group;
}

function disposeGroup(group) {
  const geometries = new Set();
  const materials = new Set();
  group.traverse(child => {
    if (child.geometry) geometries.add(child.geometry);
    if (child.material) materials.add(child.material);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}

function resetSelection() {
  activeShape = undefined;
  targetScale = 1.1;
  zoomStartSpan = null;
  rotateStartAngle = null;
  targetRoll = 0;
  lastTwoHandsAt = -Infinity;
  dragStartPalmX = null;
  swipeSamples = [];
  clearButton.disabled = true;
  buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
}

function clearObject() {
  if (hologram) {
    scene.remove(hologram);
    disposeGroup(hologram);
  }
  hologram = null;
  resetSelection();
  setHint('Pilih bentuk di kanan dengan telunjuk dan jepit.');
}

function burstObject(now, reason = 'BATAS LAYAR') {
  if (!hologram) return;
  if (explosion) {
    scene.remove(explosion.group);
    disposeGroup(explosion.group);
  }
  const group = hologram;
  const fragments = [];
  group.traverse(child => {
    if (child instanceof Line2) {
      fragments.push({
        line: child,
        velocity: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(1.5 + Math.random() * 1.5),
        spin: (Math.random() - .5) * 2,
      });
    }
  });
  const origins = new Float32Array(90);
  const velocities = new Float32Array(90);
  for (let i = 0; i < 30; i++) {
    const direction = new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize();
    for (let axis = 0; axis < 3; axis++) {
      origins[i * 3 + axis] = direction.getComponent(axis) * Math.random() * .4;
      velocities[i * 3 + axis] = direction.getComponent(axis) * (2 + Math.random() * 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(origins.slice(), 3).setUsage(THREE.DynamicDrawUsage));
  const sparks = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xe1ebed, size: 5, sizeAttenuation: false, transparent: true,
    opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  group.add(sparks);
  const materials = new Map();
  group.traverse(child => {
    if (child.material) materials.set(child.material, child.material.opacity);
  });
  explosion = { group, fragments, sparks, origins, velocities, materials, started: now, startScale: group.scale.x, reason };
  hologram = null;
  resetSelection();
  setHint(`${reason} · hologram pecah`);
}

function showShape(type) {
  clearObject();
  hologram = makeHologram(type);
  scene.add(hologram);
  targetX = hologram.position.x;
  activeShape = type;
  clearButton.disabled = false;
  buttons.find(button => button.dataset.shape === type).setAttribute('aria-pressed', 'true');
  setHint(`${SHAPE_NAMES[type]} AKTIF · satu tangan geser, dua tangan zoom / putar`);
}

buttons.forEach(button => button.addEventListener('click', () => {
  if (button === clearButton) clearObject();
  else showShape(button.dataset.shape);
}));

function buttonAt(x, y) {
  let closest;
  let best = Infinity;
  for (const button of buttons) {
    if (button.disabled) continue;
    const rect = button.getBoundingClientRect();
    const dx = Math.abs(x - (rect.left + rect.right) / 2) / (rect.width / 2 + 16);
    const dy = Math.abs(y - (rect.top + rect.bottom) / 2) / (rect.height / 2 + 8);
    const score = dx * dx + dy * dy;
    if (dx <= 1 && dy <= 1 && score < best) {
      closest = button;
      best = score;
    }
  }
  return closest;
}

function clearHover() {
  buttons.forEach(button => button.classList.remove('is-targeted'));
  cursor.classList.remove('is-targeted', 'is-pressed');
}

function hologramBounds() {
  hologram.updateWorldMatrix(true, true);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  hologram.traverse(child => {
    for (const point of child.userData.points ?? []) {
      edgePoint.copy(point).applyMatrix4(child.matrixWorld);
      minX = Math.min(minX, edgePoint.x);
      maxX = Math.max(maxX, edgePoint.x);
      minY = Math.min(minY, edgePoint.y);
      maxY = Math.max(maxY, edgePoint.y);
    }
  });
  return {
    left: (minX - camera.left) / (camera.right - camera.left) * layer.clientWidth,
    right: (maxX - camera.left) / (camera.right - camera.left) * layer.clientWidth,
    top: (camera.top - maxY) / (camera.top - camera.bottom) * layer.clientHeight,
    bottom: (camera.top - minY) / (camera.top - camera.bottom) * layer.clientHeight,
  };
}

function trackOneHand(hand, now) {
  if (now - lastTwoHandsAt > 150) {
    zoomStartSpan = null;
    rotateStartAngle = null;
  }
  const point = videoPoint(hand.pointer);
  const bounds = layer.getBoundingClientRect();
  const x = layer.clientWidth - point.x;
  const y = point.y;
  const candidate = buttonAt(bounds.left + x, bounds.top + y);
  if (hologram && hand.open && !candidate) {
    const rawPalm = videoPoint(hand.palm);
    const palm = { x: layer.clientWidth - rawPalm.x, y: rawPalm.y, at: now, bounds: hologramBounds() };
    swipeSamples.push(palm);
    while (swipeSamples.length > 1 && now - swipeSamples[0].at > 400) swipeSamples.shift();
    if (swipeSamples.some(sample => swipeHitsObject(sample, palm, sample.bounds, now - sample.at, layer.clientWidth))) {
      cursor.hidden = true;
      clearHover();
      pinchArmed = false;
      aimedButton = undefined;
      burstObject(now, 'SAPUAN TERDETEKSI');
      return;
    }
    if (dragStartPalmX === null) {
      dragStartPalmX = palm.x;
      dragStartX = targetX;
    }
    targetX = dragStartX + (palm.x - dragStartPalmX) / layer.clientWidth * (camera.right - camera.left);
    cursor.hidden = true;
    clearHover();
    pinchArmed = false;
    aimedButton = undefined;
    setHint('GESER PELAN · sapu cepat melintasi bangun untuk hapus');
    return;
  }
  dragStartPalmX = null;
  swipeSamples = [];
  cursor.style.left = `${x}px`;
  cursor.style.top = `${y}px`;
  cursor.hidden = !hand.pointing && hand.pinch > .62;
  if (candidate && hand.pointing && hand.pinch > .62) {
    aimedButton = candidate;
    aimedAt = now;
  }
  const target = aimedButton && now - aimedAt < 450 ? aimedButton : candidate;
  clearHover();
  const highlighted = hand.pinch < .62 ? target : candidate;
  if (highlighted && (hand.pointing || hand.pinch < .62)) {
    highlighted.classList.add('is-targeted');
    cursor.classList.add('is-targeted');
    setHint(`JEPIT UNTUK ${highlighted === clearButton ? 'HAPUS' : `PILIH ${SHAPE_NAMES[highlighted.dataset.shape]}`}`);
  } else if (activeShape) {
    setHint(`${SHAPE_NAMES[activeShape]} AKTIF · satu tangan geser, dua tangan zoom / putar`);
  } else if (explosion) {
    setHint(`${explosion.reason} · hologram pecah`);
  } else {
    setHint('Arahkan telunjuk ke pilihan di kanan, lalu jepit.');
  }
  const click = readClick(pinchArmed, hand.pinch, hand.pointing, !!target);
  pinchArmed = click.armed;
  if (hand.pinch < .48) {
    cursor.classList.add('is-pressed');
    if (click.click) {
      target.click();
      aimedButton = undefined;
    }
  }
}

function trackTwoHands(hands, now = performance.now()) {
  dragStartPalmX = null;
  swipeSamples = [];
  cursor.hidden = true;
  clearHover();
  pinchArmed = false;
  aimedButton = undefined;
  if (!hologram) {
    setHint('Pilih bentuk di kanan untuk mulai.');
    return;
  }
  if (!hands.every(hand => hand.open)) {
    zoomStartSpan = null;
    rotateStartAngle = null;
    lastTwoHandsAt = -Infinity;
    setHint('Buka kedua telapak untuk zoom dan putar.');
    return;
  }
  const rawA = videoPoint(hands[0].palm);
  const rawB = videoPoint(hands[1].palm);
  const a = { x: layer.clientWidth - rawA.x, y: rawA.y };
  const b = { x: layer.clientWidth - rawB.x, y: rawB.y };
  const [left, right] = hands[0].side && hands[1].side && hands[0].side !== hands[1].side
    ? (hands[0].side < hands[1].side ? [a, b] : [b, a])
    : (a.x < b.x ? [a, b] : [b, a]);
  const span = Math.hypot(right.x - left.x, right.y - left.y) / layer.clientWidth;
  const angle = Math.atan2(right.y - left.y, right.x - left.x);
  lastTwoHandsAt = now;
  if (zoomStartSpan === null) {
    zoomStartSpan = span;
    zoomStartScale = targetScale;
    rotateStartAngle = angle;
    rotateStartRoll = targetRoll;
  }
  targetScale = zoomFromHands(zoomStartScale, zoomStartSpan, span);
  targetRoll = rollFromHands(rotateStartRoll, rotateStartAngle, angle);
  setHint(`ZOOM ${Math.round(targetScale * 10) * 10}% · putar searah / berlawanan jarum jam`);
}

function renderLoop(now) {
  const follow = 1 - Math.exp(-Math.min(100, Math.max(0, now - lastRenderAt)) / 45);
  lastRenderAt = now;
  if (hologram) {
    const scale = THREE.MathUtils.lerp(hologram.scale.x, targetScale * fitScale, follow);
    hologram.scale.setScalar(scale);
    hologram.position.x = THREE.MathUtils.lerp(hologram.position.x, targetX, follow);
    hologram.rotation.z = THREE.MathUtils.lerp(hologram.rotation.z, targetRoll, follow);
    hologram.userData.scan.position.y = Math.sin(now * .0014) * 1.15;
    if (dragStartPalmX !== null) {
      const { left, right } = hologramBounds();
      if (left <= 53 || right >= layer.clientWidth - 53) burstObject(now);
    }
  }
  if (explosion) {
    const progress = Math.min(1, (now - explosion.started) / 650);
    const spread = 1 - (1 - progress) ** 3;
    explosion.group.scale.setScalar(explosion.startScale * (1 + spread * .2));
    for (const fragment of explosion.fragments) {
      fragment.line.position.copy(fragment.velocity).multiplyScalar(spread);
      fragment.line.rotation.z = fragment.spin * spread;
    }
    const positions = explosion.sparks.geometry.attributes.position;
    for (let i = 0; i < positions.array.length; i++) {
      positions.array[i] = explosion.origins[i] + explosion.velocities[i] * spread;
    }
    positions.needsUpdate = true;
    explosion.materials.forEach((opacity, material) => { material.opacity = opacity * (1 - progress) ** 2; });
    if (progress === 1) {
      scene.remove(explosion.group);
      disposeGroup(explosion.group);
      explosion = undefined;
    }
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(renderLoop);

function track() {
  if (!handLandmarker) return;
  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const result = handLandmarker.detectForVideo(video, performance.now());
    const points = result.landmarks.slice(0, 2);
    drawSkeleton(points);
    const now = performance.now();
    const hands = points.map((landmarks, index) => {
      const side = result.handedness[index]?.[0]?.categoryName ?? String(index);
      const hand = readHand(landmarks, result.worldLandmarks?.[index] ?? landmarks);
      if (hand.extended >= 3) openConfirmedAt.set(side, now);
      else if (hand.extended <= 1) openConfirmedAt.delete(side);
      hand.open = sustainOpen(hand.extended, openConfirmedAt.get(side) ?? -Infinity, now);
      return { ...hand, side };
    });
    if (hands.length === 2) trackTwoHands(hands, now);
    else if (hands.length === 1) trackOneHand(hands[0], now);
    else {
      cursor.hidden = true;
      clearHover();
      pinchArmed = false;
      aimedButton = undefined;
      if (now - lastTwoHandsAt > 150) {
        zoomStartSpan = null;
        rotateStartAngle = null;
      }
      dragStartPalmX = null;
      swipeSamples = [];
      setHint(activeShape ? `${SHAPE_NAMES[activeShape]} AKTIF · tampilkan tangan untuk mengontrol` : 'Arahkan tangan ke kamera untuk mulai.');
    }
  }
  requestAnimationFrame(track);
}

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  startButton.firstChild.textContent = 'Menyiapkan kamera ';
  startError.textContent = '';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera butuh HTTPS atau localhost.');
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    await video.play();
    startButton.firstChild.textContent = 'Memuat model tangan ';
    const vision = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}wasm`);
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugInfo && gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    const options = {
      baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/hand_landmarker.task`, delegate: /SwiftShader|llvmpipe|Software/i.test(rendererName ?? '') ? 'CPU' : 'GPU' },
      runningMode: 'VIDEO',
      numHands: 2,
    };
    try {
      handLandmarker = await HandLandmarker.createFromOptions(vision, options);
    } catch {
      options.baseOptions.delegate = 'CPU';
      handLandmarker = await HandLandmarker.createFromOptions(vision, options);
    }
    startScreen.hidden = true;
    setHint('Arahkan telunjuk ke pilihan di kanan, lalu jepit.');
    requestAnimationFrame(track);
  } catch (error) {
    video.srcObject?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    startButton.disabled = false;
    startButton.firstChild.textContent = 'Coba lagi ';
    startError.textContent = error.message || 'Kamera atau model gagal dimuat.';
  }
});
