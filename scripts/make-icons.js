// Genera public/icon-192.png e icon-512.png sin dependencias (PNG dibujado a mano):
// fondo oscuro con un prompt "›_" en verde azulado (acento del tema) dentro de un marco
// redondeado, como el logo de la cabecera. Todo cabe en la zona segura de "maskable"
// (círculo de radio 0.4), así los launchers circulares no recortan el marco.
//
// Diseño anterior (hasta dic 2026), por si se quiere volver: sin marco, BG = [0x11, 0x11, 0x11]
// (casi negro), FG = [0xff, 0x7a, 0x45] (naranja), trazo w = u(0.07) y el prompt a tamaño
// completo con u() en vez de gx()/gy(). Lo más rápido es revertir el commit que cambió este
// archivo y luego correr `node scripts/make-icons.js`.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
const BG = [0x0c, 0x0f, 0x13];
const FG = [0x3f, 0xd1, 0xb5];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// Distancia de un punto a un segmento.
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// Distancia al borde de un cuadrado redondeado centrado (semilado h, radio r).
function frameDist(px, py, c, h, r) {
  const qx = Math.abs(px - c) - (h - r), qy = Math.abs(py - c) - (h - r);
  return Math.abs(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
}

function icon(size) {
  const row = size * 3 + 1;
  const raw = Buffer.alloc(row * size);
  const u = (v) => v * size;
  // El prompt se dibuja al 75 % y centrado para dejar sitio al marco.
  const gx = (v) => u(0.5 + (v - 0.51) * 0.75), gy = (v) => u(0.5 + (v - 0.5) * 0.75);
  const w = u(0.06), fw = u(0.05);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0; // filtro PNG "None"
    for (let x = 0; x < size; x++) {
      const d = Math.min(
        segDist(x, y, gx(0.28), gy(0.32), gx(0.48), gy(0.5)),
        segDist(x, y, gx(0.48), gy(0.5), gx(0.28), gy(0.68)),
        segDist(x, y, gx(0.55), gy(0.68), gx(0.74), gy(0.68)),
      );
      const f = frameDist(x, y, u(0.5), u(0.3), u(0.12));
      const a = Math.max(0, Math.min(1, Math.max(w / 2 - d, fw / 2 - f) + 0.5)); // antialias simple
      const o = y * row + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(BG[i] * (1 - a) + FG[i] * a);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const s of [192, 512]) fs.writeFileSync(path.join(OUT, `icon-${s}.png`), icon(s));
console.log('íconos generados en public/');
