// Fumaça: percorre o fluxo principal como um celular Android faria.
// Uso: o servidor local precisa estar em BASE_URL (padrão http://127.0.0.1:4173).

import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = path.join(ROOT, "shots");
const EDGE = process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = process.env.BASE_URL || "http://127.0.0.1:4173";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const results = { checks: [], fps: null, consoleErrors: [] };

function check(name, condition, extra = "") {
  results.checks.push({ name, ok: !!condition, extra: String(extra) });
  assert.ok(condition, `${name} ${extra}`);
  console.log(`  ok  ${name}${extra ? "  — " + extra : ""}`);
}
function shot(page, name) {
  return page.screenshot({ path: path.join(SHOTS, name) });
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const context = await browser.newContext({
  viewport: { width: 360, height: 800 },
  screen: { width: 360, height: 800 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: ANDROID_UA,
  locale: "pt-BR",
  colorScheme: "dark",
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(`[console] ${m.text()}`); });

await page.goto(`${BASE}/?debug=1`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => !!window.__voo);
await page.waitForTimeout(420);

console.log("Intro");
check("a tela inicial aparece", (await page.evaluate(() => window.__voo.game.screen)) === "intro");
check("a HUD está escondida", await page.locator("#hud").isHidden());
check("o botão de começar está visível", await page.locator("#btn-start").isVisible());
await shot(page, "01-intro.png");

// Um sensor de mentira, só para o teste: eventos de orientação com o gamma que escolhemos.
await page.evaluate(() => {
  window.__sendTilt = (g, beta = 48) => {
    const ev = new Event("deviceorientation");
    Object.defineProperties(ev, { gamma: { value: g }, beta: { value: beta }, alpha: { value: 0 } });
    window.dispatchEvent(ev);
  };
  window.__holdTilt = (g) => {
    clearInterval(window.__tiltTimer);
    window.__tiltValue = g;
    window.__sendTilt(g);
    window.__tiltTimer = setInterval(() => window.__sendTilt(window.__tiltValue), 40);
  };
  window.__stopTilt = () => clearInterval(window.__tiltTimer);
});
const state = () => page.evaluate(() => {
  const v = window.__voo;
  return {
    state: v.game.state,
    screen: v.game.screen,
    x: v.game.plane.x,
    roll: v.game.plane.roll,
    t: v.game.flightTime,
    passed: v.game.passed,
    neutral: v.game.neutral,
    samples: v.game.samples.length,
    sensor: v.input.sensorRuntime,
    obstacles: v.game.obstacles.map((o) => ({ x: +o.x.toFixed(2), z: +o.z.toFixed(2), half: o.half, resolved: o.resolved })),
  };
});

console.log("Começar → preparação");
await page.click("#btn-start");
await page.waitForFunction(() => window.__voo.game.state === "prepare");
// O jogador segura o celular torto para a esquerda: o neutro deve aprender isso.
await page.evaluate(() => window.__holdTilt(5.4));
await page.waitForTimeout(650);
await shot(page, "02-prepare.png");
const count = await page.locator("#countdown").textContent();
check("a contagem aparece", ["3", "2", "1"].includes(count.trim()), count);
await page.waitForFunction(() => window.__voo.game.state === "flying", null, { timeout: 8000 });
let s = await state();
console.log("  estado depois da preparação:", JSON.stringify(s));
check("saiu voando", s.state === "flying");
check("aprendeu o neutro (gamma≈5,4°)", Math.abs(s.neutral - 5.4) < 1.2, `neutro=${s.neutral.toFixed(2)} amostras=${s.samples}`);
check("o sensor está ativo nesta sessão", s.sensor === true);
check("a HUD aparece no voo", await page.locator("#hud").isVisible());
await page.waitForTimeout(500);
await shot(page, "03-flight.png");

console.log("Inclinar para a direita");
await page.evaluate(() => window.__holdTilt(5.4 + 19));
await page.waitForTimeout(720);
s = await state();
console.log("  depois de inclinar à direita:", JSON.stringify({ x: +s.x.toFixed(2), roll: +s.roll.toFixed(2) }));
check("o avião vai para a direita", s.x > 0.25, `x=${s.x.toFixed(2)}`);
check("o avião inclina a asa", s.roll > 0.2, `roll=${s.roll.toFixed(2)}`);
await shot(page, "04-bank-right.png");

console.log("Inclinar para a esquerda");
const xBefore = s.x;
await page.evaluate(() => window.__holdTilt(5.4 - 19));
await page.waitForTimeout(900);
s = await state();
check("o avião volta para a esquerda", s.x < xBefore - 0.25, `x=${s.x.toFixed(2)}`);
check("o avião inclina para o outro lado", s.roll < -0.2, `roll=${s.roll.toFixed(2)}`);
await shot(page, "05-bank-left.png");

console.log("Pausa e ajustes");
await page.click("#btn-pause");
await page.waitForFunction(() => window.__voo.game.state === "paused");
check("a pausa abre", (await page.locator("#screen-pause").isVisible()) && (await page.locator("#hud").isHidden()));
await page.waitForTimeout(760);
await shot(page, "06-pause.png");
await page.click("#btn-pause-settings");
await page.waitForFunction(() => window.__voo.game.screen === "settings");
await page.waitForTimeout(760);
await shot(page, "07-settings.png");
await page.locator("#diag-details summary").click();
await page.waitForTimeout(250);
const diag = await page.locator("#diag-text").textContent();
check("o diagnóstico mostra o gamma", /gamma:\s*-?[\d.,]+°/.test(diag.replace(/\u00a0/g, " ")), diag.split("\n")[1] || "");
// Mexer em controles e conferir que persistem ao reabrir a folha.
await page.click("#mode-touch");
check("modo toque é selecionado", (await page.locator("#mode-touch").getAttribute("aria-checked")) === "true");
check("a sensibilidade fica desabilitada no toque", await page.locator("#sens").isDisabled());
await page.click("#mode-tilt");
await page.locator("#sens").evaluate((el) => { el.value = "2"; el.dispatchEvent(new Event("input", { bubbles: true })); });
check("sensibilidade muda para Ágil", (await page.locator("#sens-label").textContent()) === "Ágil");
await page.locator("#chk-invert").check();
check("inverter fica marcado", await page.locator("#chk-invert").isChecked());
await page.locator("#chk-invert").uncheck();
await page.locator("#sens").evaluate((el) => { el.value = "1"; el.dispatchEvent(new Event("input", { bubbles: true })); });
await shot(page, "08-settings-open.png");
await page.click("#btn-settings-done");
await page.waitForFunction(() => window.__voo.game.screen === "pause");
check("volta para a pausa", await page.locator("#screen-pause").isVisible());
check("a pausa manteve a HUD escondida", await page.locator("#hud").isHidden());
await page.click("#btn-resume");
await page.waitForFunction(() => window.__voo.game.state === "flying");
check("voltou ao voo", await page.locator("#hud").isVisible());

console.log("Voar até o próximo obstáculo (para ver o amasso)");
// Inclina o leme na direção da próxima rocha para forçar uma colisão de verdade.
const deadline = Date.now() + 13000;
let crashed = false;
while (Date.now() < deadline) {
  s = await state();
  if (s.state !== "flying") break;
  const next = s.obstacles.filter((o) => !o.resolved && o.z > -0.3).sort((a, b) => a.z - b.z)[0];
  if (next) {
    const diff = next.x - s.x;
    const g = 5.4 + (diff >= 0 ? 1 : -1) * (Math.abs(diff) < 0.08 ? 5 : 19);
    await page.evaluate((value) => window.__holdTilt(value), g);
  }
  await page.waitForTimeout(70);
  if ((await state()).state !== "flying") { crashed = true; break; }
}
check("a colisão acontece", crashed || ["crashing", "crashed"].includes((await state()).state));
await page.waitForFunction(() => window.__voo.game.state === "crashed", null, { timeout: 4000 });
await page.waitForTimeout(800);
check("a tela do amasso aparece", await page.locator("#screen-crash").isVisible());
check("o resumo mostra um tempo", /^\d\d:\d\d$/.test((await page.locator("#stat-time").textContent()).trim()));
const crashText = await page.locator("#screen-crash").innerText();
check("o texto do amasso está em português", crashText.includes("O papel amassou.") && crashText.includes("Abrir as asas de novo"));
await shot(page, "09-crash.png");
const passedShown = Number(await page.locator("#stat-passed").textContent());
check("o resumo mostra as pedras passadas", Number.isFinite(passedShown), String(passedShown));

console.log("Abrir as asas de novo");
await page.click("#btn-retry");
await page.waitForFunction(() => window.__voo.game.state === "flying");
s = await state();
check("o novo voo começa imediatamente", s.state === "flying" && s.t < 0.6, `t=${s.t.toFixed(2)}`);
check("o resumo do voo anterior foi zerado", s.passed === 0 && s.obstacles.length >= 1);

// FPS / saúde do laço durante o voo (headless; o número real no S21 deve ser parecido ou melhor).
await page.evaluate(() => window.__holdTilt(5.4));
const fps = await page.evaluate(() => new Promise((resolve) => {
  let frames = 0;
  const t0 = performance.now();
  function tick(t) {
    frames++;
    if (t - t0 < 1800) requestAnimationFrame(tick);
    else resolve(frames / ((t - t0) / 1000));
  }
  requestAnimationFrame(tick);
}));
results.fps = Math.round(fps * 10) / 10;
console.log(`  fps (headless): ${results.fps}`);

console.log("PWA");
const sw = await page.evaluate(async () => {
  if (!("serviceWorker" in navigator)) return "sem serviceWorker";
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 5000))]);
  return reg && reg.active ? reg.active.state : "não ativado";
});
check("service worker ativo", sw === "activated", String(sw));
const cdp = await context.newCDPSession(page);
const manifest = await cdp.send("Page.getAppManifest");
let parsedManifest = null;
try { parsedManifest = JSON.parse(manifest.data); } catch (_) { /* ignore */ }
check("manifesto é JSON válido", !!parsedManifest, manifest.url);
check("manifesto com nome e modo fullscreen", parsedManifest && parsedManifest.name.includes("Voo de Papel") && parsedManifest.display === "fullscreen");
let installability = null;
try { installability = await cdp.send("Page.getInstallabilityErrors"); } catch (_) { /* opcional */ }
console.log("  installability errors:", JSON.stringify(installability && installability.installabilityErrors));
results.installabilityErrors = installability && installability.installabilityErrors;

// Segunda página: sem sensor nenhum (como um desktop). O teste tem de continuar com o teclado.
console.log("Fallback sem sensor (desktop)");
const page2 = await context.newPage();
const errors2 = [];
page2.on("pageerror", (e) => errors2.push(`[pageerror] ${e.message}`));
await page2.setViewportSize({ width: 390, height: 844 });
await page2.goto(`${BASE}/?debug=1`, { waitUntil: "networkidle" });
await page2.waitForFunction(() => !!window.__voo);
await page2.click("#btn-start");
await page2.waitForFunction(() => window.__voo.game.state === "flying", null, { timeout: 8000 });
const before = await page2.evaluate(() => ({ x: window.__voo.game.plane.x, sensor: window.__voo.input.sensorRuntime, toast: document.getElementById("toast").textContent }));
check("sem sensor, o voo começa mesmo assim", before.sensor === false);
check("o aviso de fallback aparece", /toque ou as setas/.test(before.toast) || /toque ou as setas/.test(await page2.locator("#toast").textContent()), before.toast);
await page2.keyboard.down("ArrowRight");
await page2.waitForTimeout(650);
await page2.keyboard.up("ArrowRight");
const afterRight = await page2.evaluate(() => window.__voo.game.plane.x);
check("as setas guiam o avião no fallback", afterRight > 0.2, `x=${afterRight.toFixed(2)}`);
await page2.screenshot({ path: path.join(SHOTS, "10-desktop-fallback.png") });

check("sem erros de página", errors.length === 0 && errors2.length === 0, [...errors, ...errors2].join(" | "));
results.consoleErrors = [...errors, ...errors2];

await writeFile(path.join(SHOTS, "test-report.json"), JSON.stringify(results, null, 2));
await browser.close();
console.log(`\n${results.checks.filter((c) => c.ok).length}/${results.checks.length} verificações ok. FPS headless: ${results.fps}.`);
