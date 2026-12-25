// Tiếng động và nhạc nền, tổng hợp bằng công thức nên không dính bản quyền.
// Mốc tiếng lấy từ build/tieng.json do engine/quay.py ghi: vật chạm đất, xu rơi, máy quay lia.
import fs from 'node:fs';
import path from 'node:path';

const SR = 48000;
let hat = 7;
const ngau = () => ((hat = (hat * 16807) % 2147483647) / 2147483647) * 2 - 1;
const sin = (f, t) => Math.sin(2 * Math.PI * f * t);

// mỗi kiểu: [độ dài, hàm(t) → biên độ]
const KIEU = {
  dap: () => [0.28, (t) => (sin(150 * Math.exp(-t * 9) + 55, t) * 0.75 + ngau() * 0.35 * Math.exp(-t * 70)) * Math.exp(-t * 17)],
  ram: () => { let l = 0; return [1.5, (t) => ((l += (ngau() - l) * 0.06), (sin(62 * Math.exp(-t * 2.2) + 30, t) * 1.0 + l * 2.2 * Math.exp(-t * 3)) * Math.exp(-t * 3.2))]; },
  bup: () => [0.16, (t) => sin(380 + 2600 * t, t) * Math.exp(-t * 24) * 0.6],
  nhay: () => [0.18, (t) => sin(260 + 1500 * t, t) * Math.sin(Math.PI * Math.min(1, t / 0.18)) * 0.28],
  xu: () => { const f = 2300 + 500 * ngau(); return [0.5, (t) => (sin(f, t) + 0.6 * sin(f * 1.52, t) + 0.35 * sin(f * 2.41, t)) * Math.exp(-t * 13) * 0.2]; },
  lia: () => { let l = 0, b = 0; return [0.34, (t) => { const u = t / 0.34, k = 0.04 + 0.35 * Math.sin(Math.PI * u); l += (ngau() - l) * k; b += (l - b) * 0.03; return (l - b) * Math.sin(Math.PI * u) ** 2 * 0.85; }]; },
};

function them(buf, t0, [dai, ham], to = 1) {
  const a = Math.max(0, Math.round(t0 * SR)), n = Math.round(dai * SR);
  for (let i = 0; i < n && a + i < buf.length; i++) buf[a + i] += ham(i / SR) * to * Math.min(1, (n - i) / 400);
}

// Nhạc: gảy dây tinh nghịch ở giọng La thứ, 112 nhịp một phút
function nhac(buf, dai) {
  const nhip = 60 / 112 / 2, nen = [[45, 60, 64], [41, 57, 60], [48, 60, 67], [43, 59, 62]];
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const day = (m, to) => { const f = hz(m); return [0.5, (t) => (sin(f, t) + 0.45 * sin(2 * f, t) * Math.exp(-t * 9) + 0.2 * sin(3 * f, t) * Math.exp(-t * 18)) * Math.exp(-t * 8) * Math.min(1, t * 400) * to]; };
  for (let i = 0; i * nhip < dai; i++) {
    const h = nen[Math.floor(i / 8) % 4], k = i % 8;
    if (k === 0 || k === 3) them(buf, i * nhip, day(h[0], 0.9));
    if (k === 2 || k === 4 || k === 6) them(buf, i * nhip, day(h[1 + (k === 4 ? 1 : 0)], 0.5));
    if (k === 7 && i % 16 === 15) them(buf, i * nhip, day(h[2] + 12, 0.4));
    if (k % 2 === 1) them(buf, i * nhip, [0.05, (t) => ngau() * Math.exp(-t * 110) * 0.1]);
  }
}

function wav(file, buf) {
  const b = Buffer.alloc(44 + buf.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + buf.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(buf.length * 2, 40);
  for (let i = 0; i < buf.length; i++) b.writeInt16LE(Math.round(Math.tanh(buf[i]) * 32000), 44 + i * 2);
  fs.writeFileSync(file, b);
}

export function tieng(da) {
  const { duration } = JSON.parse(fs.readFileSync(path.join(da, 'build/timeline.json'), 'utf8'));
  const moc = JSON.parse(fs.readFileSync(path.join(da, 'build/tieng.json'), 'utf8'));
  const n = Math.ceil(duration * SR);
  const dong = new Float32Array(n), nen = new Float32Array(n);
  let truoc = {};
  for (const [t, k] of moc) {
    const day = t - (truoc[k] ?? -9); // nhiều vật rơi dồn dập thì từng tiếng nhỏ lại
    truoc[k] = t;
    if (day < 0.03) continue;
    them(dong, t, KIEU[k](), day < 0.15 ? 0.45 : 1);
  }
  nhac(nen, duration);
  wav(path.join(da, 'build/dong.wav'), dong);
  wav(path.join(da, 'build/nhac.wav'), nen);
}
