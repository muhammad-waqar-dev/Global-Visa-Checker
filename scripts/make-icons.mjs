// Draws the extension icon (green rounded square, white globe with a check) as PNGs.
// No image libraries: pixels are computed directly and written with zlib.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { ROOT } from './lib/common.mjs';

const GREEN = [29, 128, 72];
const WHITE = [255, 255, 255];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const distSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

// Shape in unit coordinates (0..1). Returns [r,g,b,a] or null for transparent.
function shade(x, y) {
  const r = 0.2, inset = 0.02;
  const qx = Math.max(Math.abs(x - 0.5) - (0.5 - inset - r), 0);
  const qy = Math.max(Math.abs(y - 0.5) - (0.5 - inset - r), 0);
  if (Math.hypot(qx, qy) > r) return null;

  const cx = 0.5, cy = 0.5, R = 0.33, w = 0.045;
  const d = Math.hypot(x - cx, y - cy);
  // Globe outline, equator and meridian ellipse.
  const ring = Math.abs(d - R) < w / 2;
  const equator = Math.abs(y - cy) < w / 2.4 && d < R;
  const ex = (x - cx) / (R * 0.45), ey = (y - cy) / R;
  const meridian = Math.abs(Math.hypot(ex, ey) - 1) < (w / 2.4) / (R * 0.45) && d < R;
  // Check mark drawn over the lower right.
  const tick = Math.min(distSeg(x, y, 0.52, 0.72, 0.64, 0.84), distSeg(x, y, 0.64, 0.84, 0.9, 0.56));
  if (tick < 0.075) return tick < 0.05 ? WHITE : GREEN; // green halo separates tick from globe
  if (ring || equator || meridian) return WHITE;
  return GREEN;
}

mkdirSync(path.join(ROOT, 'icons'), { recursive: true });
for (const size of [16, 48, 128]) {
  const S = 4; // supersampling
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = shade((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size);
        if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
      }
      const i = (py * size + px) * 4;
      if (a) { buf[i] = r / a; buf[i + 1] = g / a; buf[i + 2] = b / a; buf[i + 3] = (255 * a) / (S * S); }
    }
  }
  writeFileSync(path.join(ROOT, 'icons', `icon${size}.png`), png(size, buf));
  console.log(`icons/icon${size}.png`);
}
