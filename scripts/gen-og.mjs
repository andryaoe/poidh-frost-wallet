import fs from "node:fs";
import zlib from "node:zlib";

const W = 1200;
const H = 630;
const buf = Buffer.alloc(W * H * 4);

function setPx(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 4;
  if (a === 255) {
    buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
  } else {
    const k = a / 255;
    buf[i] = Math.round(buf[i] * (1 - k) + r * k);
    buf[i + 1] = Math.round(buf[i + 1] * (1 - k) + g * k);
    buf[i + 2] = Math.round(buf[i + 2] * (1 - k) + b * k);
    buf[i + 3] = 255;
  }
}

function rect(x, y, w, h, r, g, b, a = 255) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) setPx(xx, yy, r, g, b, a);
  }
}

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx1 = (x - 200) / 520;
    const dy1 = (y - 110) / 360;
    const g1 = Math.max(0, 1 - (dx1 * dx1 + dy1 * dy1));
    const dx2 = (x - 980) / 520;
    const dy2 = (y - 460) / 360;
    const g2 = Math.max(0, 1 - (dx2 * dx2 + dy2 * dy2));
    const r = Math.min(255, Math.round(8 + g1 * 24 + g2 * 10));
    const g = Math.min(255, Math.round(11 + g1 * 42 + g2 * 44));
    const b = Math.min(255, Math.round(15 + g1 * 20 + g2 * 96));
    setPx(x, y, r, g, b, 255);
  }
}

rect(56, 48, W - 112, H - 96, 14, 18, 26, 235);
rect(56, 48, W - 112, 3, 200, 245, 59, 170);
rect(56, H - 51, W - 112, 3, 125, 211, 252, 150);
rect(56, 48, 3, H - 96, 125, 211, 252, 120);
rect(W - 59, 48, 3, H - 96, 125, 211, 252, 120);

const FONT = {
  A: ["01110","10001","10001","11111","10001","10001","10001"],
  B: ["11110","10001","10001","11110","10001","10001","11110"],
  C: ["01111","10000","10000","10000","10000","10000","01111"],
  D: ["11110","10001","10001","10001","10001","10001","11110"],
  E: ["11111","10000","10000","11110","10000","10000","11111"],
  F: ["11111","10000","10000","11110","10000","10000","10000"],
  G: ["01111","10000","10000","10111","10001","10001","01111"],
  H: ["10001","10001","10001","11111","10001","10001","10001"],
  I: ["01110","00100","00100","00100","00100","00100","01110"],
  K: ["10001","10010","10100","11000","10100","10010","10001"],
  L: ["10000","10000","10000","10000","10000","10000","11111"],
  M: ["10001","11011","10101","10101","10001","10001","10001"],
  N: ["10001","11001","10101","10011","10001","10001","10001"],
  O: ["01110","10001","10001","10001","10001","10001","01110"],
  P: ["11110","10001","10001","11110","10000","10000","10000"],
  R: ["11110","10001","10001","11110","10100","10010","10001"],
  S: ["01111","10000","10000","01110","00001","00001","11110"],
  T: ["11111","00100","00100","00100","00100","00100","00100"],
  U: ["10001","10001","10001","10001","10001","10001","01110"],
  V: ["10001","10001","10001","10001","10001","01010","00100"],
  W: ["10001","10001","10001","10101","10101","11011","10001"],
  Y: ["10001","10001","01010","00100","00100","00100","00100"],
  "0": ["01110","10001","10011","10101","11001","10001","01110"],
  "1": ["00100","01100","00100","00100","00100","00100","01110"],
  "2": ["01110","10001","00001","00110","01000","10000","11111"],
  "3": ["11110","00001","00001","01110","00001","00001","11110"],
  "4": ["10001","10001","10001","11111","00001","00001","00001"],
  "7": ["11111","00001","00010","00100","01000","01000","01000"],
  ".": ["00000","00000","00000","00000","00000","01100","01100"],
  "-": ["00000","00000","00000","11111","00000","00000","00000"],
  "+": ["00000","00100","00100","11111","00100","00100","00000"],
  "|": ["00100","00100","00100","00100","00100","00100","00100"],
  " ": ["00000","00000","00000","00000","00000","00000","00000"],
};

function drawText(str, cx, y, scale, r, g, b) {
  const chars = str.toUpperCase().split("");
  const totalW = chars.length * 6 * scale - scale;
  let x = Math.round(cx - totalW / 2);
  for (const ch of chars) {
    const gl = FONT[ch] || FONT[" "];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (gl[row][col] === "1") {
          rect(x + col * scale, y + row * scale, scale, scale, r, g, b, 255);
        }
      }
    }
    x += 6 * scale;
  }
}

drawText("POIDH.FROST", W / 2, 114, 12, 248, 250, 252);
drawText("SMART WALLET COMPATIBILITY LAYER", W / 2, 226, 4, 125, 211, 252);
drawText("EIP-7702  |  SAFE V1.4.1  |  ERC-4337  |  BASE", W / 2, 288, 3, 200, 245, 59);

rect(150, 368, W - 300, 152, 15, 32, 58, 255);
rect(150, 368, W - 300, 2, 147, 197, 253, 120);
rect(150, 518, W - 300, 2, 147, 197, 253, 120);
rect(W / 2 - 1, 370, 2, 148, 147, 197, 253, 60);

function drawGoal(gx, gy, right) {
  const dir = right ? -1 : 1;
  rect(gx, gy - 24, 6, 48, 239, 68, 68, 255);
  rect(gx - (right ? 18 : -6), gy - 24, 18, 6, 239, 68, 68, 255);
  rect(gx + dir * 2, gy - 18, 16, 40, 226, 232, 240, 60);
}
function drawPlayer(px, py, blue) {
  const [jr, jg, jb] = blue ? [59, 130, 246] : [239, 68, 68];
  rect(px - 8, py - 24, 16, 8, jr, jg, jb, 255);
  rect(px - 6, py - 16, 12, 8, 254, 215, 170, 255);
  rect(px - 10, py - 8, 20, 14, jr, jg, jb, 255);
  rect(px - 8, py + 6, 16, 8, 30, 41, 59, 255);
  rect(px - 8, py + 14, 6, 4, 203, 213, 225, 255);
  rect(px + 2, py + 14, 6, 4, 203, 213, 225, 255);
}

drawGoal(190, 444, false);
drawGoal(W - 190, 444, true);
drawPlayer(420, 442, true);
drawPlayer(520, 462, true);
drawPlayer(680, 428, false);
drawPlayer(780, 458, false);
rect(W / 2 - 6, 450, 12, 6, 226, 232, 240, 255);

drawText("NON-CUSTODIAL - ATOMIC NFT DELIVERY", W / 2, 540, 3, 167, 243, 208);

function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c ^= data[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0;
  buf.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw)),
  chunk("IEND", Buffer.alloc(0)),
]);

fs.writeFileSync("public/og-image.png", png);
console.log("Generated public/og-image.png (" + png.length + " bytes)");
