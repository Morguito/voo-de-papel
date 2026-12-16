// Confere se os ecrãs cabem em alturas menores (celular com barra de endereço).
import { chromium } from "playwright-core";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const browser = await chromium.launch({ executablePath: EDGE, headless: true });

for (const [w, h] of [[360, 740], [360, 640], [320, 568], [393, 852]]) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "pt-BR" });
  const page = await context.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:4173/?debug=1", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const metrics = async (tag) => {
    const m = await page.evaluate((tag) => {
      const vis = [...document.querySelectorAll("section.screen:not([hidden])")][0];
      const buttons = [...vis.querySelectorAll("button")].filter((b) => !b.hidden).map((b) => {
        const r = b.getBoundingClientRect();
        return { t: (b.id || b.textContent.trim().slice(0, 20)), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      });
      return { tag, vh: innerHeight, vw: innerWidth, docW: document.documentElement.scrollWidth, scrollH: vis.scrollHeight, clientH: vis.clientHeight, buttons };
    }, tag);
    console.log(JSON.stringify(m));
  };
  await metrics(`${w}x${h} intro`);
  await page.screenshot({ path: path.join(ROOT, "shots", `layout-${w}x${h}-intro.png`) });

  await page.click("#btn-intro-settings");
  await page.waitForTimeout(700);
  await metrics(`${w}x${h} settings`);
  await page.screenshot({ path: path.join(ROOT, "shots", `layout-${w}x${h}-settings.png`) });
  await page.click("#btn-settings-done");

  // Vai direto para um voo e força o amasso para ver a folha.
  await page.evaluate(() => { const v = window.__voo; v.startFreshFlight(); v.triggerCrash(); });
  await page.waitForFunction(() => window.__voo.game.state === "crashed");
  await page.waitForTimeout(800);
  await metrics(`${w}x${h} crash`);
  await page.screenshot({ path: path.join(ROOT, "shots", `layout-${w}x${h}-crash.png`) });
  if (errs.length) console.log("ERROS", errs);
  await context.close();
}
await browser.close();
