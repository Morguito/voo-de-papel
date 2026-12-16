// Gera os PNGs do ícone a partir dos SVGs, usando o Edge já instalado.
// Uso: npm run icons

import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const jobs = [
  { svg: "icon.svg", out: "icon-192.png", size: 192 },
  { svg: "icon.svg", out: "icon-512.png", size: 512 },
  { svg: "icon-maskable.svg", out: "maskable-512.png", size: 512 },
];

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.size, height: job.size }, deviceScaleFactor: 1 });
  const svg = await readFile(path.join(ROOT, "assets", "icons", job.svg), "utf8");
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#111b30}svg{display:block;width:${job.size}px;height:${job.size}px}</style>${svg}`
  );
  await page.screenshot({ path: path.join(ROOT, "assets", "icons", job.out), clip: { x: 0, y: 0, width: job.size, height: job.size } });
  await page.close();
  console.log(`ícone: ${job.out} (${job.size}px)`);
}
await browser.close();
