// 西周宴会 · 数字展厅 —— realtime renderer
//
// Rendering strategy
// ------------------
// The hall keeps every authored object, material and UV from Blender. Lighting
// is rebuilt from the 22 area lights that Cycles was using: each one becomes a
// three.js RectAreaLight with the same position, orientation, size, colour and
// power. For a Lambertian emitter of power P over area A the radiance is
// P / (pi * A), and feeding that straight into RectAreaLight.intensity makes the
// browser integrate the same irradiance Cycles did, so the exposure matches
// without hand-tuned magic numbers.
//
// A fixed subset of those lights (chosen once by coverage of the whole walk) is
// kept alive; the rest of the rig is folded into the environment fill. Nothing
// changes as the visitor moves, so the room never "lights up behind you".
//
// On top of the direct lights the hall's own Cycles panorama is used as an
// environment map, which supplies the indirect bounce and the reflections that
// make the glass and polished stone read correctly.

import * as THREE from 'three';
import { installGuestbookBoard } from './guestbook-board.js?v=5';
import { installEpilogueBoard } from './epilogue-board.js?v=2';
import { installBanquetWallVideos } from './banquet-wall-videos.js?v=1';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js?v=21';
import { EXRLoader } from '../vendor/three/EXRLoader.js?v=21';
import { RectAreaLightUniformsLib } from '../vendor/three/RectAreaLightUniformsLib.js?v=21';

RectAreaLightUniformsLib.init();

const canvas = document.getElementById('scene');
const loadingBar = document.getElementById('loading-bar');
const loadingText = document.getElementById('loading-text');
const loadingEl = document.getElementById('loading');

const params = new URLSearchParams(window.location.search);
// v11: the defaults below were raised (exp 0.80->1.20, env 0.66->0.85, fill
// 0.36->0.42) after the 2026-12 rebuild.
// v18: calibrated against fresh Cycles reference frames of the formal model
// (build/cyc17_*.png at spawn / mid / case / gauze), not by eye. Blade v15-17
// had drifted flat: environment 0.95 + hemisphere fill 0.38 lifted every
// shadow (entrance read brighter and more orange than Cycles) while the 600 W
// lamps were too weak to make pools of light (case zone ~25% too dark, low
// contrast). Cycles is grey-world (0.051) with almost all light from lamps.
// So: exposure 1.35, environment 0.50, amber fill 0.20, ceiling bounce 0.30,
// lamp scale 0.88->1.15, lamps at their authored warm white (no extra tint).
// v19: v18's numbers still measured ~15% brighter than the Cycles frames at
// spawn/mid (lum mean 0.26 vs 0.18-0.23) and the visitor said the ambient was
// still a touch bright. So the ambient half of the rig comes down again —
// exposure 1.35->1.20, environment 0.50->0.38, amber fill 0.20->0.14, ceiling
// bounce 0.30->0.24 — with lamps at 1.12: the pools of warm light keep their
// contrast instead of the whole room being lifted evenly.
const params_exposure = params.get('exp') || '1.20';
const params_env = params.get('env') || '0.38';
const params_fill = params.get('fill') || '0.14';
const params_bounce = params.get('bounce') || '0.24';
// A coarse pointer is what actually decides whether the visitor needs touch
// controls. `ontouchstart` is also true on touch-capable laptops, which showed
// the wrong hint on desktop.
const isTouch = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
const isSmall = Math.min(window.innerWidth, window.innerHeight) < 720;
const lowPower = params.get('quality') === 'low' || (isTouch && isSmall);

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !lowPower,
  powerPreference: 'high-performance',
});
// The frame cost here is fill-rate bound, not geometry bound: on Intel UHD the
// same scene runs 56 fps at 1.0x and 27 fps at 1.5x pixel ratio. So the pixel
// ratio is chosen from the actual GPU instead of a fixed guess.
function gpuProfile(gl) {
  let name = '';
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
  } catch (e) { /* extension blocked, treat as unknown */ }
  const weak = /intel|uhd|hd graphics|basic render|swiftshader|mali|adreno|apple gpu/i.test(name);
  return { name, weak };
}
const gpu = gpuProfile(renderer.getContext());

// The frame cost here is fill-rate bound, not geometry bound: the same scene
// runs 50 fps at 1.0x and 19 fps at 1920x1080 on an Intel UHD 620. So the
// starting pixel ratio depends on both the GPU and the window area, and the
// adaptive step below can drop it further.
function startingPixelRatio() {
  if (params.has('pr')) return parseFloat(params.get('pr'));
  const cap = gpu.weak || lowPower ? 1.0 : 1.5;
  const dpr = Math.min(window.devicePixelRatio || 1, cap);
  const area = window.innerWidth * window.innerHeight;
  if (area > 1500000) return Math.min(dpr, 0.85);   // full-screen 1080p+
  if (area > 1000000) return Math.min(dpr, 0.95);   // 1440x900-ish
  return dpr;
}
// v20: the Cycles/Eevee reference frames sit around Lab chroma 13-14 on the
// walls; v19's flat lamp falloff read greyer than that (the visitor said
// saturation felt low). A mild canvas saturate keeps every authored texture
// intact and costs one compositor op, unlike re-authoring every albedo.
const SATURATION = params.has('sat') ? parseFloat(params.get('sat')) : 1.08;
if (SATURATION !== 1) canvas.style.filter = `saturate(${SATURATION})`;

renderer.setPixelRatio(startingPixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// AgX matches Blender's default view transform, so the web frame grades the
// same way the Cycles preview did. Fall back to ACES on older builds.
renderer.toneMapping = THREE.AgXToneMapping || THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = parseFloat(params_exposure);
// RectAreaLights cannot cast shadows in three.js, so the shadow pass would
// only cost time and change nothing.
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
// The hall has real openings (above the inner display case, over the roof)
// that open onto empty space. Blender's world is a neutral grey (linear
// 0.051), so Cycles paints those gaps as a soft blue-grey. A near-black
// background made them read as holes punched through the model.
scene.background = new THREE.Color(0x2e2d2c);
// The panorama was rendered *with* the hall lights, so using it at full
// strength lights the room a second time and washes every surface towards
// white. It is kept only as a soft fill + reflection source.
scene.environmentIntensity = parseFloat(params_env);

// Dim warm bounce standing in for the multi-bounce global illumination that
// realtime rendering has no way to compute. The hall was lit by candles and
// oil lamps, so the fill is deliberately amber rather than neutral grey: a
// neutral fill is what drained the warmth out of the room.
// v21: the ground half of the hemisphere light was almost black (linear 0.01),
// so anything facing sideways/down inside a corner or under the roof eaves fell
// to pure black. A warm dark-brown ground keeps those corners in soft shadow.
const bounce = new THREE.HemisphereLight(0x9a4726, 0x3a2318, parseFloat(params_fill));
scene.add(bounce);

// The ceiling in Cycles is lit entirely by light bouncing off the red floor.
// With no GI the vault reads as a black hole, so one cheap directional light
// aimed straight up stands in for that bounce. Only downward-facing surfaces
// (the ceiling, soffits, arch undersides) receive it.
const bounceUp = new THREE.DirectionalLight(0xffd6a8, parseFloat(params_bounce));
bounceUp.position.set(0, -8, 10);
bounceUp.target.position.set(0, 24, 10);
scene.add(bounceUp);
scene.add(bounceUp.target);
// v21: even with the 3 m LTC fade and the warm hemisphere ground, spots that
// no panel can reach at a useful angle — the roof-eave underside beside the
// gate, wall/ceiling corners behind a beam — stayed dead black (no GI, no
// shadows). One soft warm ambient (0.30, ~6x less than a sun) lifts those
// crushed corners to dark brown while the lit walls barely move. ?amb=0 turns
// it off, ?amb=0.5 pushes it further.
const AMBIENT = params.has('amb') ? parseFloat(params.get('amb')) : 0.30;
if (AMBIENT > 0) scene.add(new THREE.AmbientLight(0x9a6a4a, AMBIENT));

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 400);
camera.rotation.order = 'YXZ';
// Bump this on every deploy: it is printed to the console and exposed as
// window.__showroomBuild, so it is obvious whether a browser is running a stale
// cached renderer (the cause of "textures disappeared" reports on the user's
// machine while a fresh load looked fine).
const BUILD = 'v23.24.10-epilogue-wall';

// v17: the formal model extends the entrance hall to z~63 (two tall glass
// cases at z=50..52, screens and long cases at z=45..47). The old spawn sat at
// z=46 right on top of the long case and the walk clamp stopped at z=49, so
// the visitor started inside an "air wall" and could not see the entrance
// corridor at all. Spawn now sits at the real threshold (z=58) with a higher,
// commanding eye (4.0 m) that looks down the whole corridor.
// v19: the visitor asked for an even higher eye after 4.0; 4.8 m sits above
// the case tops and just under the 5 m halfway line to the 10.7 m lamp canopy,
// so the cases read from above while the full wall panels stay in frame.
const EYE_HEIGHT = params.has('eye') ? parseFloat(params.get('eye')) : 4.8;
const SPAWN_Z = 58;
camera.position.set(0, EYE_HEIGHT, SPAWN_Z);

if (params.has('x')) camera.position.x = parseFloat(params.get('x'));
if (params.has('z')) camera.position.z = parseFloat(params.get('z'));
if (params.has('y')) camera.position.y = parseFloat(params.get('y'));
let yaw = params.has('yaw') ? parseFloat(params.get('yaw')) : 0;
let pitch = params.has('pitch') ? parseFloat(params.get('pitch')) : 0;

const LIGHT_SCALE = params.has('lights') ? parseFloat(params.get('lights')) : 1.12;

// RectAreaLight evaluates an LTC integral per light per fragment, so cost grows
// linearly with the light count. 22 of them (the full Blender rig) pulls any
// laptop into single-digit fps.
// Measured on an Intel UHD 620 at 1280x720: 5 lights = 60 fps, 8 = 59, 10 = 47.
// Eight static lights are therefore essentially free up to 8; the earlier
// frame-rate collapse came from 22 lights plus transmission glass, not from
// this count.
const MAX_AREA_LIGHTS = params.has('maxlights')
  ? parseInt(params.get('maxlights'), 10)
  : (lowPower ? 4 : 8);

// ---------------------------------------------------------------------------
// Walk controls: desktop drag-to-look + WASD, touch one finger look / two move.
//
// Pointer lock was the previous scheme, but it needs a click on the canvas and
// hides the cursor, so most visitors never discovered it and the view felt
// stuck. Dragging is self-evident: press the left button anywhere on the scene
// and slide left/right to turn, up/down to look.
// ---------------------------------------------------------------------------
const keys = new Set();
const clock = new THREE.Clock();

function clampCamera() {
  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -6.6, 6.6);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -47, 61.5);
  camera.position.y = EYE_HEIGHT;
}

const LOOK_SPEED = params.has('sens') ? parseFloat(params.get('sens')) : 0.0042;
let dragging = false;
let lastPointer = { x: 0, y: 0 };

canvas.addEventListener('mousedown', (event) => {
  if (event.button !== 0) return;
  dragging = true;
  lastPointer = { x: event.clientX, y: event.clientY };
  canvas.style.cursor = 'grabbing';
});

window.addEventListener('mouseup', () => {
  if (!dragging) return;
  dragging = false;
  canvas.style.cursor = 'grab';
});

window.addEventListener('blur', () => { dragging = false; canvas.style.cursor = 'grab'; });

document.addEventListener('mousemove', (event) => {
  if (!dragging) return;
  const dx = event.clientX - lastPointer.x;
  const dy = event.clientY - lastPointer.y;
  lastPointer = { x: event.clientX, y: event.clientY };
  yaw -= dx * LOOK_SPEED;
  pitch -= dy * LOOK_SPEED * 0.85;
  pitch = THREE.MathUtils.clamp(pitch, -1.05, 1.05);
});

document.addEventListener('keydown', (event) => { if (!window.__museumInteractionOpen) keys.add(event.code); });
document.addEventListener('keyup', (event) => keys.delete(event.code));

const touches = new Map();
let moveVector = { forward: 0, strafe: 0 };

canvas.addEventListener('touchstart', (event) => {
  for (const touch of event.changedTouches) {
    touches.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
  }
}, { passive: true });

canvas.addEventListener('touchmove', (event) => {
  for (const touch of event.changedTouches) {
    const previous = touches.get(touch.identifier);
    if (!previous) continue;
    const dx = touch.clientX - previous.x;
    const dy = touch.clientY - previous.y;
    touches.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
    if (touches.size === 1) {
      yaw -= dx * 0.005;
      pitch -= dy * 0.005;
      pitch = THREE.MathUtils.clamp(pitch, -1.1, 1.1);
    } else {
      moveVector.forward = THREE.MathUtils.clamp(moveVector.forward - dy * 0.06, -1, 1);
      moveVector.strafe = THREE.MathUtils.clamp(moveVector.strafe + dx * 0.06, -1, 1);
    }
  }
  event.preventDefault();
}, { passive: false });

function endTouch(event) {
  for (const touch of event.changedTouches) touches.delete(touch.identifier);
  if (touches.size < 2) moveVector = { forward: 0, strafe: 0 };
}
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// ---------------------------------------------------------------------------
// Light rig: a *static* subset of the 22 area lights, chosen once at load.
//
// The hall has 22 area lights. Keeping all of them alive is what tanked the
// frame rate (each one is a full LTC integral per fragment), but a fixed pool
// of the strongest few leaves the far end pitch black, because the strongest
// ones all hang over the entrance.
//
// The previous build solved that by re-targeting a small pool to whichever
// lights were nearest the camera, which meant the hall lit up ~6 m *behind*
// the visitor: surfaces you had already walked past brightened while the ones
// ahead stayed dark. That is what reads as "laggy / unnatural".
//
// Instead the N lights are chosen once by greedy coverage of the whole walk,
// and they never change. Every metre of the hall is lit by the same rig the
// moment it loads, exactly like the Cycles reference (where all 22 are on),
// and there is no switching at all — so nothing can pop.
// ---------------------------------------------------------------------------
const lights = [];
let lightSpecs = [];

function specIntensity(spec) {
  const area = Math.max(0.05, spec.size * (spec.sizeY || spec.size));
  return (spec.energy / (Math.PI * area)) * LIGHT_SCALE;
}

// Points along the walkable corridor: what the rig has to cover.
const WALK_SAMPLES = (() => {
  const pts = [];
  for (let z = -48; z <= 60; z += 2) {
    for (const x of [-4.5, 0, 4.5]) pts.push([x, 4.2, z]);
  }
  return pts;
})();

// Greedy set cover: pick the lights that light the most *under-lit* metres of
// the corridor. Irradiance falls off with 1/(1 + d²/24), i.e. roughly
// inverse-square with a 5 m half-value distance, weighted by lamp power.
// v19: 面光.002 is the one 15.5 m panel that is *tilted* 33° into the room
// (pos z=23.5, plane dipping from y=14.8 at z=16.8 down to y=6.8 at z=30.2).
// three.js clips a RectAreaLight at the horizon of its own emitting plane, so
// that plane sliced diagonally through the right-hand wall of hall 1 and left
// a razor-sharp dark triangle across the panels above the 礼/敬 figures —
// something Cycles never showed because 21 other lamps + GI filled behind it.
// The panel's coverage is almost identical to the horizontal 面光.003/面光.001
// (mean coverage 445 vs 448 across the walk), so leave the tilted one out.
const TILTED_PLANE_SKIP = new Set(['面光.002']);

function chooseStaticLights(specs, count) {
  const pool = specs.map((s, i) => i).filter((i) => !TILTED_PLANE_SKIP.has(specs[i].name));
  const irradiance = specs.map((spec) => WALK_SAMPLES.map(([x, y, z]) => {
    const dx = spec.pos[0] - x;
    const dy = spec.pos[1] - y;
    const dz = spec.pos[2] - z;
    return spec.energy / (1 + (dx * dx + dy * dy + dz * dz) / 24);
  }));
  const covered = new Array(WALK_SAMPLES.length).fill(0);
  const chosen = [];
  while (chosen.length < Math.min(count, pool.length)) {
    let bestIdx = -1;
    let bestGain = -1;
    for (const i of pool) {
      if (chosen.includes(i)) continue;
      let gain = 0;
      const row = irradiance[i];
      for (let s = 0; s < row.length; s += 1) {
        // Only the deficit below "well lit" counts, so a second lamp over an
        // already bright patch earns nothing.
        gain += Math.min(row[s], Math.max(0, 260 - covered[s]));
      }
      if (gain > bestGain) { bestGain = gain; bestIdx = i; }
    }
    if (bestIdx < 0) break;
    chosen.push(bestIdx);
    const row = irradiance[bestIdx];
    for (let s = 0; s < row.length; s += 1) covered[s] += row[s];
  }
  return chosen.map((i) => specs[i]);
}

// The authored lamps are a warm white (RGB ~1.0/0.93/0.745) sitting in a
// neutral panorama, so the room reads amber only where a lamp hits it and
// grey everywhere the environment does. Pushing the lamps themselves a step
// warmer restores the candlelit colour the Blender render had.
const WARM_TINT = new THREE.Color(
  1.0,
  params.has('wg') ? parseFloat(params.get('wg')) : 1.0,
  params.has('wb') ? parseFloat(params.get('wb')) : 1.0
);

// v20: three.js clips a RectAreaLight at the horizon of its own emitting plane
// with a hard `return 0` (LTC_Evaluate), which put razor lines across the hall
// wherever a 15 m panel's plane crossed a wall, column or the ceiling cove.
// `vendor/three/three.module.js` now replaces that hard cut with `ltcSide`: a
// 0.6 m smooth fade behind the lamp plane down to a 6% spill. Front-side
// lighting is untouched; no surface ever ends on a hard line again. All 8 lamps
// keep their authored Blender positions.
const LIGHT_GAIN = {
  // No shadows in WebGL: the entrance 800 W panel reaches the corridor walls
  // that Cycles occludes behind the ceiling frame, so it over-lights the
  // spawn view (mean 0.26 vs 0.18-0.20 Eevee/Cycles). Held back to match.
  // v21: 0.52 -> 0.38 together with the 0.30 ambient lift (which also reaches
  // the entrance), keeping the spawn frame at mean 0.194 vs Eevee 0.186 /
  // Cycles 0.190.
  // v23: entrance gallery fill raised only on its authored z=45.05 panel.
  // Trial: calibrated target of approximately +40% brighter entrance view.
  '聚光': 0.97,
  // v21: the visitor asked for halls 2 and 4 to sit darker.
  // Hall 2 (figure standees, z 12-33): 面光.003 + 面光 are the two 600 W
  //   panels directly over it, but 面光.001 (over the sand-table room, z 7.5)
  //   leaked through the open partition and was the single biggest
  //   contributor there (+0.095 mean luminance vs +0.040 / +0.037 for the two
  //   local panels — WebGL has no shadows), so all three come down.
  // Hall 4 (curved screen, z -53..-33): 面光.004 alone contributes +0.126 of
  //   its +0.144 mean; at 0.62 the room matches Eevee/Cycles (0.107 vs 0.106).
  '面光.003': 0.72,
  '面光': 0.72,
  '面光.001': 0.70,
  '面光.004': 0.62,
};
// Tuning aid: ?lgt=<灯名>:<倍率>,<灯名>:<倍率> (URL-encoded) overrides LIGHT_GAIN.
if (params.has('lgt')) {
  for (const pair of params.get('lgt').split(',')) {
    const [n, v] = pair.split(':');
    if (n && Number.isFinite(parseFloat(v))) LIGHT_GAIN[n] = parseFloat(v);
  }
}

function buildLights(data) {
  lightSpecs = data;
  const chosen = chooseStaticLights(data, MAX_AREA_LIGHTS);

  chosen.forEach((spec) => {
    const light = new THREE.RectAreaLight(0xffffff, 0, 1, 1);
    const c = spec.color;
    light.color.setRGB(c[0] * WARM_TINT.r, c[1] * WARM_TINT.g, c[2] * WARM_TINT.b);
    // First hall only: warmer amber-white fill, preserving the tuned gain.
    if (spec.name === '聚光') light.color.setHex(0xffdead);
    light.width = spec.size;
    light.height = spec.sizeY || spec.size;
    light.intensity = specIntensity(spec) * (LIGHT_GAIN[spec.name] ?? 1);
    light.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    // RectAreaLight emits along its local -Z; its local X is the width axis
    // and local Y the height axis. Prefer the lamp's real axes from the blend:
    // lookAt() with the default +Y up collapses when a lamp points straight up
    // or down, and it loses the lamp's roll around its beam.
    if (spec.xAxis && spec.yAxis) {
      const ax = new THREE.Vector3().fromArray(spec.xAxis).normalize();
      const ay = new THREE.Vector3().fromArray(spec.yAxis).normalize();
      const az = new THREE.Vector3().crossVectors(ax, ay).normalize();
      light.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, ay, az));
    } else {
      const dir = new THREE.Vector3(spec.dir[0], spec.dir[1], spec.dir[2]).normalize();
      light.lookAt(light.position.clone().add(dir));
    }
    light.visible = true;
    scene.add(light);
    lights.push(light);
  });

  // Local Royal Feast ceiling downlight between header z=-5.70 and curtains z=-7.40.
  // A thin horizontal panel at the ceiling emits vertically down; this
  // reaches the cloth headings without altering any other hall lamp.
  const feastLintel = new THREE.RectAreaLight(0xffe6c6, 2.2, 12.0, 1.2);
  feastLintel.name = 'RoyalFeastLintelDownlight';
  feastLintel.position.set(0, 12.78, -6.10);
  feastLintel.rotation.x = -Math.PI / 2;
  scene.add(feastLintel);
  lights.push(feastLintel);

  console.info('[展厅布光] 静态面光 ' + lights.length + '/' + data.length,
    chosen.map((s) => s.name + '@z' + s.pos[2].toFixed(0)).join(' '));
  return lights.length;
}


// ---------------------------------------------------------------------------
// Environment: a Cycles panorama rendered from inside this exact hall.
// ---------------------------------------------------------------------------
const pmrem = new THREE.PMREMGenerator(renderer);

// The panorama exists twice: the HDR original for real hosting, and an 8-bit
// JPEG twin for sandboxes that refuse .exr/.hdr (some preview containers answer
// 404/403 on those extensions). The JPEG was baked with a fixed exposure gain,
// so its intensity is divided by that gain again here.
const ENV_JPEG_GAIN = 8.0;

function applyEnvironment(texture, gain) {
  texture.mapping = THREE.EquirectangularReflectionMapping;
  const target = pmrem.fromEquirectangular(texture);
  if (gain !== 1) {
    // PMREM already baked the encoded values; scaling the scene intensity is
    // the cheapest way to undo the JPEG's exposure lift.
    scene.environmentIntensity = parseFloat(params_env) / gain;
  }
  scene.environment = target.texture;
  scene.userData.envTexture = target.texture;
  texture.dispose();
  pmrem.dispose();
}

const envPromise = new Promise((resolve) => {
  new EXRLoader().load(
    './assets/env_hall.exr?v=21',
    (texture) => {
      applyEnvironment(texture, 1);
      resolve(true);
    },
    undefined,
    () => {
      // Fall back to the LDR twin rather than losing indirect light entirely.
      new THREE.TextureLoader().load(
        './assets/env_hall.jpg?v=21',
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          applyEnvironment(texture, ENV_JPEG_GAIN);
          console.info('[展厅] 环境贴图使用 JPEG 回退');
          resolve(true);
        },
        undefined,
        (error) => {
          console.warn('环境贴图不可用:', error);
          resolve(false);
        }
      );
    }
  );
});

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------
// Transmission needs a full extra render-target pass every frame, which on its
// own costs more than every other feature combined. Alpha glass with a strong
// environment reads as glass for a display case and keeps the frame budget.
const glassMode = params.get('glass') || 'alpha';
const glassOpacity = params.has('glassop') ? parseFloat(params.get('glassop')) : 0.20;
const stats = { glass: 0, materials: 0, meshes: 0, tris: 0, lights: 0 };

// Hall 4: play the supplied film on the authored curved screen, not a flat overlay.
let updateCurvedCinema = () => {};
let updateBanquetWalls = () => {};
function installCurvedCinema(root) {
  let screen = null;
  root.traverse(o => {
    if (o.isMesh && o.name.replace(/\./g, '') === '平面007' && o.material?.name === '材质.002') screen = o;
  });
  if (!screen) { console.warn('[弧形屏幕] 未找到原模型屏幕'); return; }
  const posterMaterial = screen.material;
  const video = document.createElement('video');
  video.src = './assets/banquet-film.mp4';
  video.preload = 'metadata';
  video.loop = true;
  video.defaultMuted = true;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  // Fit the image to the physical screen without stretching the film.
  const frame = document.createElement('canvas');
  frame.width = 1440;
  frame.height = 1008;
  const ctx = frame.getContext('2d', { alpha: false });
  const texture = new THREE.CanvasTexture(frame);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false; // glTF's UV origin is top left.
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const filmMaterial = new THREE.MeshBasicMaterial({
    map: texture, side: THREE.DoubleSide, toneMapped: false
  });
  filmMaterial.name = 'Hall4_CurvedCinema';
  let lastFrameTime = -1;
  let nextTry = 0;
  let starting = false;
  let failed = false;
  video.addEventListener('error', () => {
    failed = true;
    screen.material = posterMaterial;
    console.warn('[弧形屏幕] 视频无法播放，保留原始展板', video.error);
  });
  updateCurvedCinema = () => {
    // Automatic muted loop begins as visitors enter the final gallery.
    const nearby = camera.position.z < -38 && !document.hidden;
    if (!nearby) { if (!video.paused) video.pause(); return; }
    if (failed) return;
    if (video.paused && !starting && performance.now() >= nextTry) {
      starting = true;
      video.play().catch(() => { nextTry = performance.now() + 1500; })
        .finally(() => { starting = false; });
    }
    if (video.readyState < 2 || !video.videoWidth || lastFrameTime === video.currentTime) return;
    lastFrameTime = video.currentTime;
    const scale = Math.min(frame.width / video.videoWidth, frame.height / video.videoHeight);
    const w = video.videoWidth * scale, h = video.videoHeight * scale;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, frame.width, frame.height);
    ctx.drawImage(video, (frame.width - w) / 2, (frame.height - h) / 2, w, h);
    texture.needsUpdate = true;
    if (screen.material !== filmMaterial) screen.material = filmMaterial;
  };
  window.__museumCinema = {video, screen, texture};
}

const modelPromise = new Promise((resolve, reject) => {
  new GLTFLoader().load(
    './assets/western_zhou_hall.glb?v=21',
    (gltf) => {
      gltf.scene.traverse((child) => {
        if (!child.isMesh) return;
        stats.meshes += 1;
        const geometry = child.geometry;
        if (geometry && geometry.index) stats.tris += geometry.index.count / 3;
        else if (geometry && geometry.attributes.position) stats.tris += geometry.attributes.position.count / 3;

        const list = Array.isArray(child.material) ? child.material : [child.material];
        const converted = list.map((material) => prepareMaterial(material, child));
        child.material = Array.isArray(child.material) ? converted : converted[0];
        child.castShadow = false;
        child.receiveShadow = false;
      });
      stats.sandDrop = lowerSandTable(gltf.scene);
      sealEntrance(gltf.scene);
      installCurvedCinema(gltf.scene);
      updateBanquetWalls = installBanquetWallVideos(gltf.scene, camera, THREE);
      scene.add(gltf.scene);
      installGuestbookBoard(scene, THREE, camera);
      installEpilogueBoard(scene, THREE);
      resolve(gltf.scene);
    },
    (xhr) => {
      const percent = Math.min(99, Math.round((xhr.loaded / (xhr.total || 54163632)) * 100));
      loadingBar.style.width = `${percent}%`;
      loadingText.textContent = `正在加载展厅 / Loading gallery · ${percent}%`;
    },
    (error) => {
      loadingText.textContent = '模型加载失败 / Model loading failed: ' + (error?.message || error);
      reject(error);
    }
  );
});

// v20: the sand-table diorama sits on its display block in the middle of hall 2
// (web x +-3, z 4.3..9.8); its roof reached 4.76 m, right at the 4.8 m eye, so
// the courtyard could not be seen from above. Lower the whole installation —
// the block (庭地), the 4 label panels and all 223 diorama parts — by 0.55 m as
// one piece. The block simply sinks into the floor; nothing is squashed.
const TABLE_DROP = params.has('tabledrop') ? parseFloat(params.get('tabledrop')) : 0.55;

function lowerSandTable(root) {
  if (!TABLE_DROP) return 0;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  const hits = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    box.setFromObject(o);
    box.getCenter(center);
    box.getSize(size);
    // Compact volume around the installation; excludes the 16 m floor slab
    // (same centre, but far wider) and every wall.
    if (Math.abs(center.x) < 3.4 && center.y > 0 && center.y < 5.3
      && center.z > 4.0 && center.z < 10.1
      && size.x < 6.5 && size.z < 6.5 && size.y < 5.0) {
      hits.push(o);
    }
  });
  const hitSet = new Set(hits);
  const top = hits.filter((m) => {
    let p = m.parent;
    while (p && p !== root) {
      if (hitSet.has(p)) return false;
      p = p.parent;
    }
    return true;
  });
  const world = new THREE.Vector3();
  for (const m of top) {
    m.getWorldPosition(world);
    world.y -= TABLE_DROP;
    if (m.parent) {
      m.parent.worldToLocal(world);
      m.position.copy(world);
    }
  }
  root.updateMatrixWorld(true);
  return top.length;
}

// v17: the formal model stops at z~63 without an end cap, so turning around
// at the spawn point looked straight into the grey scene background. v18:
// the earlier wallpaper-and-frame filler read as a stray framed mural, so the
// cap is now simply the hall's own default red wall (材质.001, the material of
// the side walls and ceiling) with no pattern and no trim.
function sealEntrance(root) {
  let srcMat = null;
  if (root) {
    root.traverse((o) => {
      if (srcMat || !o.isMesh) return;
      const mm = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mm && mm.name === '材质.001') srcMat = mm;
    });
  }
  const wallMat = srcMat
    ? srcMat.clone()
    : new THREE.MeshStandardMaterial({ color: 0x7a2f25, roughness: 0.9, metalness: 0 });
  wallMat.map = null;
  wallMat.transparent = false;
  wallMat.depthWrite = true;
  wallMat.alphaTest = 0;
  wallMat.side = THREE.FrontSide;
  wallMat.envMapIntensity = 0.45;
  // No authored lamp sits behind the spawn point, so keep a little self
  // lighting in the wall's own red tone: it stays a red wall, not a black gap.
  wallMat.emissive = wallMat.color.clone().multiplyScalar(parseFloat(params.get('sealglow') || '0.40'));
  wallMat.emissiveIntensity = 1.0;
  wallMat.needsUpdate = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(17.4, 12.4), wallMat);
  wall.name = 'EntranceSeal';
  wall.position.set(-0.1, 6.1, 63.05);
  wall.rotation.y = Math.PI;
  scene.add(wall);
}

function prepareMaterial(material, mesh) {
  if (!material) return material;
  stats.materials += 1;

  // --- objects the .blend never gave a material -----------------------------
  // glTF fills an absent material with "white, metallic, rough", which renders
  // as a bright grey slab. That is what turned the wall panels white.
  const isDefault = !material.map
    && material.metalness === 1
    && material.roughness === 1
    && material.color
    && material.color.getHex() === 0xffffff;
  if (isDefault) {
    stats.defaulted = (stats.defaulted || 0) + 1;
    const name = mesh.name || '';
    const bronze = /^(Sheng|Lotus|Gong|Ding|Gui|Zun|Jue)/i.test(name);
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(bronze ? 0x6d5330 : 0x2b1a16),
      metalness: bronze ? 0.85 : 0.0,
      roughness: bronze ? 0.42 : 0.9,
      envMapIntensity: bronze ? 1.0 : 0.5,
    });
  }

  // --- glass ---------------------------------------------------------------
  if (material.name === 'Web_Glass') {
    stats.glass += 1;
    mesh.renderOrder = 2;
    if (glassMode === 'transmission') {
      // True refraction. Physically correct, but it needs a real second render
      // pass and thin single-sided boxes produce shimmer, so it is opt-in.
      const glass = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(0xf2fbfa),
        metalness: 0.0,
        roughness: 0.02,
        transmission: 1.0,
        thickness: 0.12,
        ior: 1.5,
        envMapIntensity: 1.6,
        // A pane is a single shell: rendering both faces refracts the scene
        // twice and produces bright double-image streaks.
        side: THREE.FrontSide,
        transparent: false,
        depthWrite: true,
      });
      return glass;
    }
    // Default: thin glass reads mostly through edge highlight and reflection,
    // which alpha blending + a bright environment reproduces cheaply and
    // without the transmission pass artefacts.
    // MeshStandardMaterial, not Physical: the clearcoat lobe Physical adds is
    // a second full specular evaluation per pixel, and 20 large panes of it
    // cost more than every light in the scene on an integrated GPU.
    const glass = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd7e8ea),
      metalness: 0.0,
      roughness: parseFloat(params.get('glassr') || '0.07'),
      transparent: true,
      opacity: glassOpacity,
      envMapIntensity: parseFloat(params.get('glassenv') || '2.8'),
      // Front faces only: with both faces visible the opacity stacks twice per
      // pane and the case turns into a milky white box.
      side: THREE.FrontSide,
      depthWrite: false,
    });
    return glass;
  }

  // --- wall text -----------------------------------------------------------
  if (material.name.startsWith('TextDecalMat')) {
    material.transparent = true;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.roughness = 0.9;
    material.side = THREE.DoubleSide;
    if (material.map) {
      material.emissiveMap = material.map;
      material.emissive = new THREE.Color(0xffdca8);
      material.emissiveIntensity = 1.1;
    }
    return material;
  }

  // --- other transparent (glTF BLEND) materials -----------------------------
  // The formal model marks many solid wall boards (Frame 21/23, 展板_2.1_*,
  // 方案2：展厅一左, 1*, Group 92) and the cut-out figure sheets (Group 79*) as
  // HASHED, so glTF exports them alphaMode BLEND. GLTFLoader then enables
  // alpha blending with depthWrite=false: solid boards turn see-through, the
  // wallpaper behind bleeds through, and the painter's sort lets panels cover
  // the figures that should stand in front of them — which reads as "the wall
  // textures disappeared". Only the legacy translucent families (the hanging
  // screens Frame 6* / Frame 27 and 小盂鼎铭文拓片) are meant to blend. Everything
  // else is an opaque board or a hard-edged cut-out, so it goes through alpha
  // test (alphaTest keeps cut-outs crisp) with depth writes on.
  if (material.transparent) {
    const keepBlend = /^(Frame 27$|Frame 6(\.\d+)?$|小盂鼎铭文拓片)/.test(material.name);
    if (!keepBlend) {
      material.transparent = false;
      material.depthWrite = true;
      material.alphaTest = 0.35;
      material.needsUpdate = true;
      stats.opaquePanels = (stats.opaquePanels || 0) + 1;
    }
  }

  // --- everything else: the authored PBR material --------------------------
  // Diffuse IBL is kept low on purpose: the panorama already carries the hall
  // lights, so a full-strength environment would double-expose every surface.
  // Metals are the exception — a metal has almost no diffuse response and gets
  // *all* of its colour from what it reflects, so the navy-metallic accent
  // panel (材质.012) went pitch black at 0.45 while Cycles showed it as a lit
  // blue-grey slab. Metals keep a near-full environment.
  material.envMapIntensity = material.metalness > 0.4 ? 1.5 : 0.45;
  // Translucent gauze / vellum sheets (Frame 6*, Frame 27, 拓片) keep their
  // authored alpha blend; with the dimmer 0.50 environment they need a
  // stronger IBL read to glow like back-lit fabric in the Cycles frames.
  if (material.transparent) material.envMapIntensity = parseFloat(params.get('gauzeenv') || '1.0');
  // Walls are seen at grazing angles; without anisotropic filtering the GPU
  // drops to a high mip and the concrete normal map smears into horizontal
  // streaks, which is exactly the artefact that made the textures look broken.
  const aniso = renderer.capabilities.getMaxAnisotropy();
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
    const texture = material[key];
    if (texture) {
      texture.anisotropy = aniso;
      texture.needsUpdate = true;
    }
  }
  if (material.emissive && material.emissive.getHex() !== 0x000000) {
    // The gold trim (材质.002) is the hall's only emissive surface. Keep it near
    // its authored strength: pushing it higher makes AgX desaturate the pyramid
    // of highlights towards grey-white and the gold disappears.
    material.emissiveIntensity = 1.0;
  }
  // The polished dark marble floor: Cycles reads it as a near-black mirror,
  // while the authored roughness map makes it a chalky grey slab. Sharpen the
  // specular and let the environment supply the reflection.
  if (material.name === '材质.003') {
    // The polished dark marble floor.
    //
    // MeshStandardMaterial was wrong here: its dielectric specular is fixed at
    // F0 = 0.04, and against a 16 m RectAreaLight seen at a grazing angle the
    // Fresnel term goes to nearly 1, so the whole walkway became one blown
    // white sheet of reflection. Cycles keeps the floor dark because the
    // authored gloss is much softer than a 1.0 Fresnel.
    //
    // MeshPhysicalMaterial lets specularIntensity scale F0 (and with it the
    // grazing term), which is what actually fixes the "too much reflection"
    // complaint — roughness alone only spread the highlight around.
    // v21: the visitor said the marble still read as a chalky grey slab instead
    // of polished dark stone. Darken the albedo (0.95 -> 0.65), cut the
    // roughness nearly in half (0.52 -> 0.24), raise the dielectric F0 scale
    // (0.14 -> 0.35) and the environment mirror term (0.26 -> 0.80): the floor
    // is now a deep near-black marble that catches the warm lamp reflections
    // down the nave, as in the Cycles/Eevee frames. URL: ?fa= ?fr= ?fsi= ?fe=.
    const floorMap = material.map;
    const floorNormal = material.normalMap;
    const floor = new THREE.MeshPhysicalMaterial({
      color: material.color.clone().multiplyScalar(parseFloat(params.get('fa') || '0.65')),
      map: floorMap,
      normalMap: floorNormal,
      normalScale: material.normalScale ? material.normalScale.clone() : undefined,
      roughness: parseFloat(params.get('fr') || '0.24'),
      metalness: 0.0,
      specularIntensity: parseFloat(params.get('fsi') || '0.35'),
      envMapIntensity: parseFloat(params.get('fe') || '0.80'),
    });
    floor.name = material.name;
    return floor;
  }
  return material;
}

// ---------------------------------------------------------------------------
// Adaptive quality: if the frame budget is missed, drop lights and pixel ratio.
// ---------------------------------------------------------------------------
let fpsSamples = 0;
let fpsAccum = 0;
let qualityLocked = params.has('quality');

function adaptQuality(dt) {
  if (qualityLocked || lowPower) return;
  fpsAccum += dt;
  fpsSamples += 1;
  if (fpsSamples < 90) return;
  const fps = fpsSamples / fpsAccum;
  fpsSamples = 0;
  fpsAccum = 0;
  // Only resolution is adapted. Toggling lights would change the light
  // count and force three.js to recompile every material mid-walk.
  //
  // Floor at 0.80 on purpose. The old floors (0.72 / 0.62) squeezed out a few
  // more fps on integrated GPUs (UHD 620 at 1080p: pr 0.85 = 19 fps, 0.75 =
  // 24, 0.62 = 33) but left the whole hall visibly soft, which visitors read
  // as "the picture quality got much worse". Since the formal model tripled
  // the triangle count (158.8 万) the renderer was landing on that floor every
  // session. Keeping 0.80 costs ~8 fps at fullscreen 1080p and stays crisp.
  const current = renderer.getPixelRatio();
  let next = current;
  if (fps < 30) next = Math.max(0.80, current - 0.15);
  else if (fps < 45) next = Math.max(0.80, current - 0.06);
  else if (fps > 57 && current < 1.0 && !gpu.weak) next = Math.min(1.0, current + 0.05);
  if (Math.abs(next - current) > 0.01) {
    renderer.setPixelRatio(next);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    console.info('分辨率已调整以保持流畅，fps:', fps.toFixed(1), 'pr:', next.toFixed(2));
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  let forward = 0;
  let strafe = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
  forward += moveVector.forward;
  strafe += moveVector.strafe;

  if (!window.__museumInteractionOpen && (forward || strafe)) {
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 13 : 7) * dt;
    const length = Math.hypot(forward, strafe) || 1;
    forward /= length;
    strafe /= length;
    camera.position.x += (-Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * speed;
    camera.position.z += (-Math.cos(yaw) * forward - Math.sin(yaw) * strafe) * speed;
    clampCamera();
  }
  camera.rotation.set(pitch, yaw, 0);
  updateCurvedCinema();
  updateBanquetWalls();
  renderer.render(scene, camera);
  adaptQuality(dt);
}

// ---------------------------------------------------------------------------
// Optional on-screen diagnostic (?debug=1). It reports what the *browser*
// actually decoded, which is the only way to tell a missing texture apart from
// one that is simply too dark to see.
// ---------------------------------------------------------------------------
function showDebugPanel() {
  const gl = renderer.getContext();
  let mapsOk = 0;
  const missing = [];
  const mats = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m) continue;
      mats.add(m.name || '(default)');
      if (!m.map) { missing.push(m.name || '(default)'); continue; }
      if (m.map.image && m.map.image.width > 0) mapsOk += 1;
      else missing.push(m.name + '·图片未解码');
    }
  });
  const glb = performance.getEntriesByType('resource').find((r) => r.name.indexOf('.glb') !== -1);
  const lines = [
    'GPU: ' + (gpu.name || '未知'),
    '像素比: ' + renderer.getPixelRatio() + ' · 面光: ' + lights.length,
    'GLB: ' + (glb ? (glb.transferSize / 1048576).toFixed(1) + ' MB' : '未记录'),
    '贴图解码成功: ' + mapsOk + ' · 上限: ' + gl.getParameter(gl.MAX_TEXTURE_SIZE),
    '材质数: ' + mats.size,
    '无贴图材质: ' + (missing.length ? missing.slice(0, 10).join(', ') : '无'),
  ];
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;top:8px;left:8px;z-index:99;margin:0;padding:10px 12px;'
    + 'background:rgba(0,0,0,.78);color:#8ef0a8;font:12px/1.55 ui-monospace,Consolas,monospace;'
    + 'border-radius:8px;max-width:70vw;white-space:pre-wrap;pointer-events:none;';
  box.textContent = lines.join('\n');
  document.body.appendChild(box);
  console.info('[展厅诊断]\n' + lines.join('\n'));
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  loadingText.textContent = '正在准备渲染器… / Preparing gallery…';
  const lightsPromise = fetch('./assets/lights.json?v=21')
    .then((response) => response.json())
    .catch(() => []);

  const [, specs] = await Promise.all([envPromise, lightsPromise]);
  if (specs.length) {
    stats.lights = buildLights(specs);
  }

  await modelPromise;

  // Compile every shader behind the loading screen. Without this the first
  // few seconds of walking stutter while ~150 programs are compiled.
  renderer.compile(scene, camera);

  loadingBar.style.width = '100%';
  loadingText.textContent = '加载完成 / Ready';
  setTimeout(() => loadingEl.classList.add('hidden'), 320);

  const hintEl = document.getElementById('hint');
  if (hintEl) {
    if (isTouch) hintEl.textContent = '单指拖动环视 · 双指滑动前进 / 后退 · Drag with one finger to look; two fingers to move';
    setTimeout(() => hintEl.classList.add('hidden'), 9000);
    canvas.addEventListener('mousedown', () => hintEl.classList.add('hidden'), { once: true });
    canvas.addEventListener('touchstart', () => hintEl.classList.add('hidden'), { once: true });
  }

  window.__showroom = { scene, camera, renderer, lights, stats, THREE, glassMode, gpu, build: BUILD };
  // A build stamp makes it obvious in the console whether the visitor is
  // running the current renderer or a stale cached one.
  window.__showroomBuild = BUILD;
  console.info('[展厅] build', BUILD, '· eye', EYE_HEIGHT, '· lights', lights.length, '· pr', renderer.getPixelRatio(), '· 沙盘降低', TABLE_DROP, 'm /', stats.sandDrop || 0, '块');
  window.__showroomReady = true;
  window.addEventListener('museum:interaction-open', () => { keys.clear(); dragging = false; moveVector.forward = 0; moveVector.strafe = 0; });
  window.dispatchEvent(new Event('museum:ready'));
  if (params.has('debug')) showDebugPanel();
}

animate();
boot().catch((error) => {
  console.error(error);
  loadingText.textContent = '加载失败 / Loading failed: ' + (error?.message || error);
});
