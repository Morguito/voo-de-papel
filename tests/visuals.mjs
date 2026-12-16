// Capturas de revisão visual: rocha chegando perto, voo inclinado, pausa.
import { chromium } from "playwright-core";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:4173";
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "pt-BR" });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("ERR", e.message));
await page.goto(`${BASE}/?debug=1`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await page.evaluate(() => {
  window.__sendTilt = (g) => { const ev = new Event("deviceorientation"); Object.defineProperties(ev, { gamma: { value: g }, beta: { value: 48 }, alpha: { value: 0 } }); window.dispatchEvent(ev); };
  window.__holdTilt = (g) => { clearInterval(window.__tiltTimer); window.__tiltValue = g; window.__sendTilt(g); window.__tiltTimer = setInterval(() => window.__sendTilt(window.__tiltValue), 40); };
});
await page.screenshot({ path: path.join(ROOT, "shots", "v1-intro.png") });
await page.click("#btn-start");
await page.waitForFunction(() => window.__voo.game.state === "prepare");
await page.evaluate(() => window.__holdTilt(3));
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(ROOT, "shots", "v2-prepare.png") });
await page.waitForFunction(() => window.__voo.game.state === "flying", null, { timeout: 8000 });
// Rocha se aproximando: quando z < 12 (cerca de 2 s depois de aparecer).
await page.waitForFunction(() => window.__voo.game.obstacles.some((o) => o.z < 12 && o.z > 8), null, { timeout: 8000 });
await page.screenshot({ path: path.join(ROOT, "shots", "v3-rock-far.png") });
// Vai para a esquerda, longe da primeira rocha à direita.
await page.evaluate(() => window.__holdTilt(3 - 19));
await page.waitForTimeout(620);
await page.screenshot({ path: path.join(ROOT, "shots", "v4-rock-closer-left.png") });
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(ROOT, "shots", "v5-passing.png") });
// Mais tarde: obstáculo central, sonda.
await page.waitForFunction(() => window.__voo.game.obstacles.some((o) => Math.abs(o.x) < 0.05 && o.z < 15 && o.z > 6), null, { timeout: 10000 }).catch(() => {});
await page.screenshot({ path: path.join(ROOT, "shots", "v6-center-rock.png") });
await page.click("#btn-pause").catch(() => {});
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(ROOT, "shots", "v7-pause.png") });
await browser.close();
console.log("visual captures done");
