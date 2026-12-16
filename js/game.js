// Voo de Papel — protótipo 01
// A lógica do voo: o sensor vira um leme, o leme vira inclinação, a inclinação vira caminho.

import { Scenery, TAU, clamp } from "./scenery.js";
import { SoundScape } from "./audio.js";

const $ = (id) => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has("debug");
const LS_KEY = "voo-de-papel:settings:v1";

/* ── Constantes de voo ───────────────────────────────────────────── */

const RANGE = 1.12;              // meia-largura do corredor, em unidades do mundo
const PLANE_HALF = 0.24;         // metade da largura "de colisão" do avião
const MAX_VX = 1.72;             // velocidade lateral máxima (unidades/s)
const MAX_BANK = 0.6;            // inclinação máxima do avião (rad)
const START_SPEED = 10.8;        // velocidade de avanço inicial (unidades/s)
const END_SPEED = 15.4;
const SPEED_RAMP = 42;           // segundos até a velocidade máxima
const PREP_SECONDS = 3.0;
const CRASH_ANIM = 0.56;
const DEADZONE_DEG = 2.2;
const MAX_TRAIL = 30;
const SENSITIVITIES = [
  { label: "Suave", deg: 27 },
  { label: "Equilibrada", deg: 19 },
  { label: "Ágil", deg: 13.5 },
];
const DEFAULTS = { mode: "tilt", sensitivity: 1, invert: false, sound: true };

const START_OBSTACLES = [
  { x: 0.62, half: 0.25, kind: "spire", seed: 1101 },
  { x: -0.62, half: 0.25, kind: "spire", seed: 1102 },
  { x: 0.0, half: 0.31, kind: "monolith", seed: 1103 },
  { x: 0.67, half: 0.24, kind: "spire", seed: 1104 },
  { x: -0.67, half: 0.24, kind: "spire", seed: 1105 },
  { x: 0.0, half: 0.3, kind: "monolith", seed: 1106 },
];

/* ── Elementos ───────────────────────────────────────────────────── */

const app = $("app");
const canvas = $("scene");
const hud = $("hud");
const hudTime = $("hud-time");
const toastEl = $("toast");
const announcer = $("announcer");
const countdownEl = $("countdown");
const countdownRing = $("countdown-ring");
const ringLength = 2 * Math.PI * 68;
const screens = {
  intro: $("screen-intro"),
  prepare: $("screen-prepare"),
  pause: $("screen-pause"),
  settings: $("screen-settings"),
  crash: $("screen-crash"),
};
const r = {
  start: $("btn-start"),
  install: $("btn-install"),
  introSettings: $("btn-intro-settings"),
  prepareCancel: $("btn-prepare-cancel"),
  pause: $("btn-pause"),
  resume: $("btn-resume"),
  recalibrate: $("btn-recalibrate"),
  pauseSettings: $("btn-pause-settings"),
  quit: $("btn-quit"),
  retry: $("btn-retry"),
  crashSettings: $("btn-crash-settings"),
  crashHome: $("btn-crash-home"),
  settingsDone: $("btn-settings-done"),
  modeTilt: $("mode-tilt"),
  modeTouch: $("mode-touch"),
  sens: $("sens"),
  sensLabel: $("sens-label"),
  sensSetting: $("sens-setting"),
  controlNote: $("control-note"),
  invert: $("chk-invert"),
  sound: $("chk-sound"),
  diagText: $("diag-text"),
  diagDetails: $("diag-details"),
  statTime: $("stat-time"),
  statPassed: $("stat-passed"),
  statPassedLabel: $("stat-passed-label"),
  crashLine: $("crash-line"),
  prepareEyebrow: $("prepare-eyebrow"),
  prepareTitle: $("prepare-title"),
  prepareText: $("prepare-text"),
  prepareHint: $("prepare-hint"),
};

const scenery = new Scenery(canvas);
const sound = new SoundScape();

/* ── Ajustes ─────────────────────────────────────────────────────── */

function loadSettings() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw);
    return {
      mode: p.mode === "touch" ? "touch" : "tilt",
      sensitivity: clamp(Math.round(Number(p.sensitivity ?? 1)), 0, 2),
      invert: !!p.invert,
      sound: p.sound !== false,
    };
  } catch (_) {
    return { ...DEFAULTS };
  }
}
function saveSettings() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(settings)); } catch (_) { /* modo privado */ }
}
let settings = loadSettings();
sound.enabled = settings.sound;

/* ── Estado ──────────────────────────────────────────────────────── */

const game = {
  state: "intro",              // intro | prepare | flying | paused | crashing | crashed
  screen: "intro",             // intro | prepare | pause | settings | crash | null
  settingsFrom: "intro",
  preparePurpose: "fresh",     // fresh | resume
  now: 0,
  flightTime: 0,
  passed: 0,
  speed: START_SPEED,
  obstacles: [],
  nextObstacle: 0,
  spawnTimer: 0,
  spawnSeq: 10,
  particles: [],
  trailL: [],
  trailR: [],
  neutral: 0,
  samples: [],
  lastSampleAt: -1,
  prepareCountdown: PREP_SECONDS,
  prepareShown: 4,
  crashAt: 0,
  plane: { x: 0, vx: 0, roll: 0, crash: null, yShift: 0 },
  summary: { time: 0, passed: 0 },
  lastHudText: "",
  uiTick: 0,
};
let currentScreen = "intro";

const input = {
  gamma: null,
  beta: null,
  alpha: null,
  lastOrientationAt: 0,
  eventCount: 0,
  motion: null,
  lastMotionAt: 0,
  motionCount: 0,
  sensorSeen: false,
  sensorRuntime: false,
  smoothGamma: 0,
  keysLeft: false,
  keysRight: false,
  pointerId: null,
  pointerTarget: 0,
  staleWarned: false,
  installEvent: null,
};

/* ── Utilidades pequenas ─────────────────────────────────────────── */

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
function median(values) {
  if (!values.length) return 0;
  const a = values.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function announce(text) {
  if (!announcer) return;
  announcer.textContent = "";
  window.setTimeout(() => { announcer.textContent = text; }, 30);
}
let toastTimer = 0;
function toast(text, ms = 2600) {
  toastEl.textContent = text;
  toastEl.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  if (ms > 0) toastTimer = window.setTimeout(() => toastEl.classList.remove("is-visible"), ms);
}
function hideToast() {
  toastEl.classList.remove("is-visible");
  window.clearTimeout(toastTimer);
}
function showScreen(name) {
  currentScreen = name;
  game.screen = name;
  for (const key of Object.keys(screens)) screens[key].hidden = key !== name;
  app.dataset.screen = name || "flight";
  if (name === "settings") {
    game.uiTick = 0;
    updateDiag();
  }
}
function setHud(show) { hud.hidden = !show; }
function isStandalone() {
  return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
}
function setInstallAvailable(available) {
  r.install.hidden = !available;
  const dot = document.querySelector(".intro__links .dot");
  if (dot) dot.hidden = !available;
}

/* ── Sensor ──────────────────────────────────────────────────────── */

function onOrientation(e) {
  const g = Number(e.gamma);
  if (!Number.isFinite(g)) return;
  const nowMs = performance.now();
  input.gamma = g;
  if (Number.isFinite(Number(e.beta))) input.beta = Number(e.beta);
  if (Number.isFinite(Number(e.alpha))) input.alpha = Number(e.alpha);
  input.lastOrientationAt = nowMs;
  input.eventCount++;
  input.sensorSeen = true;
  if (!game.sensorLiveLogged) game.sensorLiveLogged = true;
}
function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a) return;
  input.motion = { x: Number(a.x) || 0, y: Number(a.y) || 0, z: Number(a.z) || 0 };
  input.lastMotionAt = performance.now();
  input.motionCount++;
}

function attachSensorListeners() {
  window.addEventListener("deviceorientation", onOrientation, { passive: true });
  window.addEventListener("devicemotion", onMotion, { passive: true });
}

async function ensureSensorPermission() {
  if (!window.isSecureContext) return false;
  if (!("DeviceOrientationEvent" in window)) return false;
  const DOE = window.DeviceOrientationEvent;
  if (typeof DOE.requestPermission === "function") {
    try {
      const result = await DOE.requestPermission();
      return result === "granted";
    } catch (_) {
      return false;
    }
  }
  return true;
}

function sensorIsLive(nowMs) {
  return settings.mode === "tilt" && input.sensorRuntime && input.lastOrientationAt > 0 && (nowMs - input.lastOrientationAt) < 650;
}

/* ── Partículas ──────────────────────────────────────────────────── */

function makeParticle(z) {
  const warm = Math.random() < 0.78;
  const alpha = 0.26 + Math.random() * 0.42;
  return {
    x: (Math.random() * 2 - 1) * 1.95,
    yOff: (Math.random() * 2 - 1) * 0.46,
    z: z ?? 0.5 + Math.random() * 46,
    size: 0.009 + Math.random() * 0.024,
    alpha,
    phase: Math.random() * TAU,
    color: (warm ? "rgba(255,222,180,ALPHA)" : "rgba(218,224,255,ALPHA)").replace("ALPHA", alpha.toFixed(3)),
  };
}
function initParticles() {
  game.particles = [];
  for (let i = 0; i < 34; i++) game.particles.push(makeParticle());
}
function updateParticles(dt, frontSpeed) {
  for (const p of game.particles) {
    p.z -= frontSpeed * dt;
    if (p.z < 0.3) {
      const fresh = makeParticle(44 + Math.random() * 12);
      Object.assign(p, fresh);
    }
  }
}

/* ── Voo ─────────────────────────────────────────────────────────── */

function nextSpec() {
  // Os primeiros seis já estão desenhados à mão. Depois, o vento escolhe.
  const planned = START_OBSTACLES;
  if (game.nextObstacle < planned.length) {
    const spec = planned[game.nextObstacle];
    game.nextObstacle++;
    return { x: spec.x, half: spec.half, kind: spec.kind, seed: spec.seed };
  }
  const choices = [-0.68, -0.36, 0.0, 0.38, 0.68];
  const x = choices[Math.floor(Math.random() * choices.length)];
  if (Math.abs(x) < 0.05) {
    return { x, half: 0.30 + Math.random() * 0.02, kind: "monolith", seed: (Math.random() * 0x7fffffff) | 0 };
  }
  return { x: x + (Math.random() - 0.5) * 0.06, half: 0.225 + Math.random() * 0.035, kind: "spire", seed: (Math.random() * 0x7fffffff) | 0 };
}

function spawnObstacle(z) {
  const spec = nextSpec();
  const ob = { x: spec.x, z, half: spec.half, kind: spec.kind, seed: spec.seed, resolved: false };
  game.obstacles.push(ob);
}
function spawnGap() {
  return Math.max(2.05, 2.52 - game.flightTime * 0.006) + Math.random() * 0.32;
}
function hitDistance(ob) {
  return ob.half + PLANE_HALF - 0.04;
}

function resetFlightState() {
  game.flightTime = 0;
  game.passed = 0;
  game.speed = START_SPEED;
  game.nextObstacle = 1;
  game.obstacles = [{ x: START_OBSTACLES[0].x, z: 36, half: START_OBSTACLES[0].half, kind: START_OBSTACLES[0].kind, seed: START_OBSTACLES[0].seed, resolved: false }];
  game.spawnTimer = 1.85;
  game.trailL = [];
  game.trailR = [];
  game.plane.x = 0;
  game.plane.vx = 0;
  game.plane.roll = 0;
  game.plane.crash = null;
  game.plane.yShift = 0;
  game.lastHudText = "";
  input.keysLeft = false;
  input.keysRight = false;
  input.pointerId = null;
  input.pointerTarget = 0;
  input.smoothGamma = game.neutral;
  input.staleWarned = false;
  initParticles();
  hudTime.textContent = "00:00";
}

function startFreshFlight() {
  hideToast();
  resetFlightState();
  game.state = "flying";
  showScreen(null);
  setHud(true);
  sound.setActive(true);
  sound.leaf();
  announce("O voo começou.");
}

function triggerCrash() {
  if (game.state !== "flying") return;
  game.state = "crashing";
  game.crashAt = performance.now();
  game.plane.crash = 0;
  game.plane.vx = 0;
  game.trailL = [];
  game.trailR = [];
  input.keysLeft = false;
  input.keysRight = false;
  input.pointerId = null;
  input.pointerTarget = 0;
  sound.setActive(false);
  sound.crumple();
  try { if (navigator.vibrate) navigator.vibrate(30); } catch (_) { /* ignore */ }
  setHud(false);
  announce("O papel amassou.");
}

function finishCrash() {
  game.state = "crashed";
  game.summary = { time: game.flightTime, passed: game.passed };
  r.statTime.textContent = formatTime(game.flightTime);
  r.statPassed.textContent = String(game.passed);
  r.statPassedLabel.textContent = game.passed === 1 ? "pedra para trás" : "pedras para trás";
  if (game.passed === 0) r.crashLine.textContent = "Não faz mal. As asas aprendem rápido.";
  else if (game.passed >= 8) r.crashLine.textContent = "O vento já reconhece o seu nome.";
  else r.crashLine.textContent = "Não faz mal. As asas aprendem rápido.";
  showScreen("crash");
  setHud(false);
  sound.setActive(false);
  announce(`O papel amassou. Você voou por ${formatTime(game.flightTime)} e passou por ${game.passed} ${game.passed === 1 ? "pedra" : "pedras"}.`);
}

function updateFlying(dt, now) {
  const nowMs = performance.now();
  const live = sensorIsLive(nowMs);

  if (settings.mode === "tilt" && input.sensorRuntime && !live) {
    if (!input.staleWarned) {
      input.staleWarned = true;
      toast("O sensor ficou em silêncio — use o toque ou as setas.", 3200);
    }
  } else if (live && input.staleWarned) {
    input.staleWarned = false;
  }

  // O leme: inclinação lateral (ou teclado/toque quando não há sensor)
  let target = 0;
  if (live) {
    const tau = 0.055;
    input.smoothGamma += (input.gamma - input.smoothGamma) * (1 - Math.exp(-dt / tau));
    let d = input.smoothGamma - game.neutral;
    if (settings.invert) d = -d;
    const range = SENSITIVITIES[settings.sensitivity].deg;
    const mag = Math.max(0, Math.abs(d) - DEADZONE_DEG) / (range - DEADZONE_DEG);
    target = Math.sign(d) * Math.min(1, mag);
    if (Math.abs(d) <= DEADZONE_DEG) target = 0;
  } else {
    const keys = (input.keysRight ? 1 : 0) - (input.keysLeft ? 1 : 0);
    target = clamp(keys + input.pointerTarget, -1, 1);
  }

  // A asa responde ao leme, e o avião responde à asa.
  const plane = game.plane;
  plane.roll += (target * MAX_BANK - plane.roll) * (1 - Math.exp(-dt / 0.1));
  const vxTarget = (plane.roll / MAX_BANK) * MAX_VX;
  plane.vx += (vxTarget - plane.vx) * (1 - Math.exp(-dt / 0.1));
  plane.x += plane.vx * dt;
  if (plane.x > RANGE) { plane.x = RANGE; if (plane.vx > 0) plane.vx = 0; }
  if (plane.x < -RANGE) { plane.x = -RANGE; if (plane.vx < 0) plane.vx = 0; }

  game.flightTime += dt;
  game.speed = START_SPEED + (END_SPEED - START_SPEED) * clamp(game.flightTime / SPEED_RAMP, 0, 1);

  // Rochas avançam na direção do avião.
  let crashed = false;
  for (const ob of game.obstacles) {
    const prevZ = ob.z;
    ob.z -= game.speed * dt;
    if (!ob.resolved && prevZ > 0 && ob.z <= 0) {
      ob.resolved = true;
      if (Math.abs(plane.x - ob.x) < hitDistance(ob)) {
        crashed = true;
      } else {
        game.passed++;
        sound.chime(game.passed - 1);
      }
    }
  }
  if (crashed) {
    triggerCrash();
    return;
  }
  if (game.obstacles.some((o) => o.z < -3.2)) {
    game.obstacles = game.obstacles.filter((o) => o.z > -3.2);
  }

  game.spawnTimer -= dt;
  if (game.spawnTimer <= 0) {
    spawnObstacle(42);
    game.spawnTimer = spawnGap();
  }

  // Rastro das pontas das asas
  game.trailL.push(scenery.wingTip(plane, now, -1));
  game.trailR.push(scenery.wingTip(plane, now, 1));
  if (game.trailL.length > MAX_TRAIL) game.trailL.shift();
  if (game.trailR.length > MAX_TRAIL) game.trailR.shift();

  // Relógio da HUD
  const label = formatTime(game.flightTime);
  if (label !== game.lastHudText) {
    game.lastHudText = label;
    hudTime.textContent = label;
  }

  updateParticlesWithSpeed(dt, game.speed * 0.9);
  sound.update(now, Math.min(1, game.flightTime / SPEED_RAMP) * 0.5 + Math.abs(plane.roll) / MAX_BANK * 0.5, plane.roll, MAX_BANK);
}

function updateParticlesWithSpeed(dt, frontSpeed) {
  updateParticles(dt, frontSpeed);
}

/* ── Preparação / calibração ─────────────────────────────────────── */

function configurePrepareCopy(purpose) {
  if (purpose === "resume") {
    r.prepareEyebrow.textContent = "um novo neutro";
    r.prepareTitle.textContent = "Solte os ombros. Encontre o seu centro.";
    r.prepareText.textContent = "Segure o celular do jeito que pretende voar. Vou aprender de novo o seu ponto de equilíbrio.";
    r.prepareHint.textContent = "o vento está te ouvindo de novo";
  } else {
    r.prepareEyebrow.textContent = "antes de soltar";
    r.prepareTitle.textContent = "Encontre uma posição confortável.";
    r.prepareText.textContent = "Segure o celular como pretende voar. Vou aprender o seu ponto de equilíbrio.";
    r.prepareHint.textContent = "o vento está ouvindo";
  }
}

function beginPrepare(purpose) {
  game.preparePurpose = purpose;
  game.state = "prepare";
  game.samples = [];
  game.lastSampleAt = -1;
  game.prepareCountdown = PREP_SECONDS;
  game.prepareShown = 4;
  game.plane.crash = null;
  game.plane.vx = 0;
  input.pointerId = null;
  input.pointerTarget = 0;
  input.keysLeft = false;
  input.keysRight = false;
  input.smoothGamma = game.neutral;
  input.staleWarned = false;
  if (purpose === "fresh") {
    game.flightTime = 0;
    game.passed = 0;
    game.obstacles = [];
    game.trailL = [];
    game.trailR = [];
    game.plane.x = 0;
    game.plane.roll = 0;
  } else {
    game.trailL = [];
    game.trailR = [];
  }
  configurePrepareCopy(purpose);
  countdownEl.textContent = "3";
  countdownRing.style.strokeDasharray = `${ringLength} ${ringLength}`;
  countdownRing.style.strokeDashoffset = "0";
  setHud(false);
  showScreen("prepare");
  sound.setActive(false);
  hideToast();
  announce("Encontre uma posição confortável. A contagem começa em três.");
}

function finishPrepare() {
  const purpose = game.preparePurpose;
  const n = game.samples.length;
  const ok = n >= 5;
  if (ok) {
    game.neutral = median(game.samples);
    input.sensorRuntime = true;
  } else {
    // Sem amostras: o teste continua com toque e teclado.
    input.sensorRuntime = false;
  }
  input.smoothGamma = game.neutral;
  game.plane.vx = 0;
  game.plane.roll = 0;

  if (purpose === "resume") {
    game.state = "flying";
    showScreen(null);
    setHud(true);
    sound.setActive(true);
    game.lastHudText = "";
    if (ok) toast("Neutro novo aprendido.", 1800);
    else toast("Não senti o sensor — guie com o toque ou as setas.", 3400);
    announce("De volta ao voo.");
  } else {
    startFreshFlight();
    if (!ok && settings.mode === "tilt") {
      toast("Sem sinal do sensor aqui — guie com o toque ou as setas.", 3800);
    }
  }
}

function cancelPrepare() {
  if (game.state !== "prepare") return;
  game.plane.vx = 0;
  if (game.preparePurpose === "resume") {
    game.state = "paused";
    showScreen("pause");
    setHud(false);
    sound.setActive(false);
  } else {
    resetToIntro();
  }
}

function updatePrepare(dt, now) {
  game.prepareCountdown -= dt;

  // Coleta o gamma enquanto o jogador segura o celular na posição de voo.
  const freshMs = performance.now() - input.lastOrientationAt;
  if (input.gamma != null && input.lastOrientationAt > 0 && freshMs < 420) {
    if (game.lastSampleAt < 0 || now - game.lastSampleAt >= 0.035) {
      game.samples.push(input.gamma);
      game.lastSampleAt = now;
    }
  }

  const remain = Math.max(0, game.prepareCountdown);
  const shown = Math.max(1, Math.min(3, Math.ceil(remain)));
  if (shown !== game.prepareShown) {
    game.prepareShown = shown;
    countdownEl.textContent = String(shown);
    countdownEl.style.animation = "none";
    void countdownEl.offsetWidth;
    countdownEl.style.animation = "";
    announce(String(shown));
  }
  countdownRing.style.strokeDashoffset = String(ringLength * (1 - remain / PREP_SECONDS));

  if (remain <= 0) finishPrepare();
}

/* ── Pausa, ajustes e navegação ─────────────────────────────────── */

function clearHeldInputs() {
  input.keysLeft = false;
  input.keysRight = false;
  input.pointerId = null;
  input.pointerTarget = 0;
}

function pauseFlight() {
  if (game.state !== "flying") return;
  game.state = "paused";
  clearHeldInputs();
  setHud(false);
  showScreen("pause");
  sound.setActive(false);
}

function resumeFromPause() {
  if (game.state !== "paused") return;
  game.state = "flying";
  showScreen(null);
  setHud(true);
  game.lastHudText = "";
  if (input.gamma != null && sensorIsLive(performance.now())) input.smoothGamma = input.gamma;
  else input.smoothGamma = game.neutral;
  input.staleWarned = false;
  sound.setActive(true);
}

function resetToIntro() {
  clearHeldInputs();
  game.state = "intro";
  game.plane.crash = null;
  game.plane.x = 0;
  game.plane.vx = 0;
  game.plane.roll = 0;
  game.obstacles = [];
  game.trailL = [];
  game.trailR = [];
  game.flightTime = 0;
  game.passed = 0;
  hideToast();
  setHud(false);
  showScreen("intro");
  sound.setActive(false);
}

function openSettings(from) {
  game.settingsFrom = from;
  updateSettingsUI();
  showScreen("settings");
}

function closeSettings() {
  const from = game.settingsFrom;
  if (from === "pause") showScreen("pause");
  else if (from === "crashed") showScreen("crash");
  else showScreen("intro");
}

/* ── Ajustes: interface ──────────────────────────────────────────── */

function setMode(mode) {
  settings.mode = mode;
  saveSettings();
  updateSettingsUI();
}

function updateSettingsUI() {
  const isTilt = settings.mode === "tilt";
  r.modeTilt.setAttribute("aria-checked", String(isTilt));
  r.modeTouch.setAttribute("aria-checked", String(!isTilt));
  r.sens.value = String(settings.sensitivity);
  r.sens.disabled = !isTilt;
  r.sensLabel.textContent = SENSITIVITIES[settings.sensitivity].label;
  r.sensSetting.style.opacity = isTilt ? "1" : "0.48";
  r.controlNote.textContent = isTilt
    ? "Incline o celular para os lados. O neutro é aprendido antes de cada voo."
    : "Deslize o dedo para os lados, na tela, durante o voo.";
  r.invert.checked = settings.invert;
  r.sound.checked = settings.sound;
  r.recalibrate.hidden = !isTilt;
  updateDiag();
}

function updateDiag() {
  if (!r.diagText) return;
  const fmt = (v, digits = 1) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(digits));
  const nowMs = performance.now();
  const since = input.lastOrientationAt > 0 ? Math.round(nowMs - input.lastOrientationAt) : null;
  const d = input.gamma != null ? input.gamma - game.neutral : null;
  const m = input.motion;
  const screenNames = { intro: "início", prepare: "preparação", pause: "pausa", settings: "ajustes", crash: "pouso" };
  const lines = [
    `sensor: ${input.sensorSeen ? "orientação recebida" : "sem sinal de orientação"}`,
    `gamma: ${fmt(input.gamma)}°   beta: ${fmt(input.beta)}°   alpha: ${fmt(input.alpha)}°`,
    `neutro: ${fmt(game.neutral)}°   inclinação usada: ${d == null ? "—" : `${d >= 0 ? "+" : ""}${d.toFixed(1)}°`}`,
    `eventos: ${input.eventCount}   último: ${since == null ? "—" : `${since} ms`}`,
    `modo: ${settings.mode}   sensor nesta sessão: ${input.sensorRuntime ? "sim" : "não"}   sens.: ${SENSITIVITIES[settings.sensitivity].deg}°`,
    `gravidade (m/s²): ${m ? `${m.x.toFixed(1)}, ${m.y.toFixed(1)}, ${m.z.toFixed(1)}` : "—"}   eventos: ${input.motionCount}`,
    `conexão segura: ${window.isSecureContext ? "sim" : "não"}   instalado como app: ${isStandalone() ? "sim" : "não"}`,
    `tela: ${screenNames[currentScreen] || "voo"}`,
  ];
  r.diagText.textContent = lines.join("\n");
}

/* ── Entradas: teclado, toque, botões ────────────────────────────── */

function onKeyDown(e) {
  const tag = e.target && e.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) return;
  if (e.code === "ArrowLeft" || e.code === "KeyA") {
    input.keysLeft = true;
    if (game.state === "flying") e.preventDefault();
  } else if (e.code === "ArrowRight" || e.code === "KeyD") {
    input.keysRight = true;
    if (game.state === "flying") e.preventDefault();
  } else if (e.code === "Escape") {
    if (game.state === "flying") pauseFlight();
    else if (currentScreen === "settings") closeSettings();
    else if (game.state === "paused" && currentScreen === "pause") resumeFromPause();
  }
}
function onKeyUp(e) {
  if (e.code === "ArrowLeft" || e.code === "KeyA") input.keysLeft = false;
  else if (e.code === "ArrowRight" || e.code === "KeyD") input.keysRight = false;
}

function onPointerDown(e) {
  if (game.state !== "flying") return;
  if (sensorIsLive(performance.now())) return;
  if (input.pointerId !== null) return;
  input.pointerId = e.pointerId;
  updatePointerTarget(e);
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  e.preventDefault();
}
function updatePointerTarget(e) {
  const rect = canvas.getBoundingClientRect();
  const nx = (e.clientX - rect.left - rect.width / 2) / (rect.width * 0.3);
  input.pointerTarget = clamp(nx, -1, 1);
}
function onPointerMove(e) {
  if (input.pointerId !== e.pointerId || game.state !== "flying") return;
  updatePointerTarget(e);
  e.preventDefault();
}
function releasePointer(e) {
  if (input.pointerId === null) return;
  if (e && e.pointerId !== undefined && e.pointerId !== input.pointerId) return;
  input.pointerId = null;
  input.pointerTarget = 0;
}
function clearPointerForBlur() {
  input.pointerId = null;
  input.pointerTarget = 0;
}

async function handleStart() {
  sound.unlock();
  if (settings.mode === "touch") {
    startFreshFlight();
    return;
  }
  const allowed = await ensureSensorPermission();
  if (!allowed) {
    input.sensorRuntime = false;
    startFreshFlight();
    toast("O sensor não foi liberado — guie com o toque ou as setas.", 3600);
    return;
  }
  beginPrepare("fresh");
}

function wireEvents() {
  r.start.addEventListener("click", () => { handleStart(); });
  r.install.addEventListener("click", async () => {
    if (!input.installEvent) return;
    const ev = input.installEvent;
    input.installEvent = null;
    try {
      ev.prompt();
      await ev.userChoice;
    } catch (_) { /* ignore */ }
    setInstallAvailable(false);
  });
  r.introSettings.addEventListener("click", () => openSettings("intro"));
  r.prepareCancel.addEventListener("click", cancelPrepare);
  r.pause.addEventListener("click", pauseFlight);
  r.resume.addEventListener("click", resumeFromPause);
  r.recalibrate.addEventListener("click", () => {
    sound.unlock();
    if (settings.mode !== "tilt") return;
    beginPrepare("resume");
  });
  r.pauseSettings.addEventListener("click", () => openSettings("pause"));
  r.quit.addEventListener("click", resetToIntro);
  r.retry.addEventListener("click", () => {
    sound.unlock();
    startFreshFlight();
  });
  r.crashSettings.addEventListener("click", () => openSettings("crashed"));
  r.crashHome.addEventListener("click", resetToIntro);
  r.settingsDone.addEventListener("click", closeSettings);

  r.modeTilt.addEventListener("click", () => setMode("tilt"));
  r.modeTouch.addEventListener("click", () => setMode("touch"));
  r.sens.addEventListener("input", () => {
    settings.sensitivity = clamp(Math.round(Number(r.sens.value)), 0, 2);
    saveSettings();
    updateSettingsUI();
  });
  r.invert.addEventListener("change", () => {
    settings.invert = r.invert.checked;
    saveSettings();
    updateSettingsUI();
  });
  r.sound.addEventListener("change", () => {
    settings.sound = r.sound.checked;
    saveSettings();
    sound.setEnabled(settings.sound);
    if (settings.sound) sound.unlock();
    updateSettingsUI();
  });

  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => { clearHeldInputs(); clearPointerForBlur(); });
  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  canvas.addEventListener("pointermove", onPointerMove, { passive: false });
  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);
  canvas.addEventListener("lostpointercapture", releasePointer);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearHeldInputs();
      clearPointerForBlur();
      if (game.state === "flying") pauseFlight();
    }
  });

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    input.installEvent = e;
    if (!isStandalone()) setInstallAvailable(true);
  });
  window.addEventListener("appinstalled", () => {
    input.installEvent = null;
    setInstallAvailable(false);
    toast("O voo está na sua tela inicial.", 2800);
  });

  attachSensorListeners();
}

/* ── Redimensionamento ───────────────────────────────────────────── */

function resizeToWindow() {
  const rect = app.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width || window.innerWidth));
  const h = Math.max(480, Math.round(rect.height || window.innerHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (w === scenery.w && h === scenery.h && dpr === scenery.dpr) return;
  scenery.resize(w, h, dpr);
}
function watchResize() {
  window.addEventListener("resize", resizeToWindow);
  window.addEventListener("orientationchange", () => window.setTimeout(resizeToWindow, 180));
  if ("ResizeObserver" in window) {
    try { new ResizeObserver(resizeToWindow).observe(app); } catch (_) { /* ignore */ }
  }
}

/* ── Laço principal ──────────────────────────────────────────────── */

let lastTs = 0;

function step(dt, now) {
  // O mundo de fundo continua vivo mesmo em pausa (nuvens, estrelas), mas
  // as partículas e o avião obedecem ao estado do jogo.
  switch (game.state) {
    case "intro": {
      game.plane.x = Math.sin(now * 0.22) * 0.05;
      game.plane.roll = Math.sin(now * 0.55) * 0.075;
      game.plane.vx = 0;
      game.plane.crash = null;
      game.plane.yShift = -Math.max(scenery.unit * 0.62, scenery.h * 0.115);
      pushTrails(now);
      updateParticles(dt, 2.6);
      break;
    }
    case "prepare": {
      if (game.preparePurpose === "fresh") {
        game.plane.x = Math.sin(now * 0.22) * 0.05;
        game.plane.roll = Math.sin(now * 0.55) * 0.075;
        game.plane.vx = 0;
        game.plane.yShift = -Math.max(scenery.unit * 0.62, scenery.h * 0.115);
        pushTrails(now);
      }
      updateParticles(dt, 2.6);
      updatePrepare(dt, now);
      break;
    }
    case "flying": {
      updateFlying(dt, now);
      break;
    }
    case "crashing": {
      game.plane.crash += dt;
      updateParticles(dt, Math.max(2.0, game.speed * 0.35));
      if (game.plane.crash >= CRASH_ANIM) finishCrash();
      break;
    }
    case "crashed": {
      game.plane.crash = Math.min((game.plane.crash ?? 0) + dt, 1.5);
      break;
    }
    case "paused":
    default:
      break;
  }

  // Diagnóstico vivo enquanto a folha de ajustes estiver aberta.
  if (currentScreen === "settings") {
    game.uiTick += dt;
    if (game.uiTick > 0.16) {
      game.uiTick = 0;
      updateDiag();
    }
  }
}

function pushTrails(now) {
  const plane = game.plane;
  game.trailL.push(scenery.wingTip(plane, now, -1));
  game.trailR.push(scenery.wingTip(plane, now, 1));
  if (game.trailL.length > MAX_TRAIL) game.trailL.shift();
  if (game.trailR.length > MAX_TRAIL) game.trailR.shift();
}

function frame(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(Math.max((ts - lastTs) / 1000, 0), 0.05);
  lastTs = ts;
  const now = ts / 1000;
  game.now = now;
  step(dt, now);
  scenery.draw(now, game);
  window.requestAnimationFrame(frame);
}

/* ── Inicialização ───────────────────────────────────────────────── */

function boot() {
  resizeToWindow();
  watchResize();
  initParticles();
  wireEvents();
  sound.enabled = settings.sound;
  setInstallAvailable(false);
  if (isStandalone()) setInstallAvailable(false);
  updateSettingsUI();
  showScreen("intro");
  setHud(false);
  announce("Voo de Papel. Um teste de sensação. Incline o celular para guiar o avião.");
  window.requestAnimationFrame(frame);

  if ("serviceWorker" in navigator && window.isSecureContext) {
    const register = () => navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register);
  }

  if (DEBUG) {
    window.__voo = {
      game, input, settings, scenery, sound, r, screens,
      beginPrepare, startFreshFlight, finishPrepare, pauseFlight, resumeFromPause,
      resetToIntro, openSettings, closeSettings, triggerCrash, updateDiag,
    };
  }
}

boot();
