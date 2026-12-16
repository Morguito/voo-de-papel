// Gera um QR code para abrir o protótipo no celular.
// Uso: node tools/qr.mjs [url] [arquivo-de-saída]

import QRCode from "qrcode";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.argv[2] || process.env.VOO_URL || "https://morguito.github.io/voo-de-papel/";
const out = process.argv[3] || path.join(ROOT, "shots", "qr-voo-de-papel.png");

await QRCode.toFile(out, url, {
  width: 720,
  margin: 3,
  errorCorrectionLevel: "M",
  color: { dark: "#101a30", light: "#fff4e2" },
});
console.log(`QR de ${url}`);
console.log(`salvo em ${out}`);
