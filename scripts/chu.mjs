// Lớp chữ trong suốt: phụ đề IN HOA có ô trắng chạy theo chữ đang đọc, nhãn hai tầng ở trên.
//   node scripts/chu.mjs <dự án>   → build/chu/*.png + build/chu.txt (danh sách cho ffmpeg)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT, serve } from './lib.mjs';

const FPS = 30;

const TRANG = (font) => `<!doctype html><meta charset="utf8"><style>
@font-face{font-family:BVP;font-weight:800;src:url(${font}/BeVietnamPro-ExtraBold.ttf)}
@font-face{font-family:BVP;font-weight:700;src:url(${font}/BeVietnamPro-Bold.ttf)}
*{margin:0;box-sizing:border-box}html,body{background:transparent}
body{width:1080px;height:1920px;position:relative;overflow:hidden;font-family:BVP;text-transform:uppercase}
#nhan{position:absolute;top:212px;left:0;right:0;text-align:center}
#nhan .a{font-weight:700;font-size:44px;letter-spacing:.02em;color:#fff;-webkit-text-stroke:9px rgba(10,12,18,.78);paint-order:stroke fill;text-shadow:0 3px 14px rgba(0,0,0,.6),0 0 3px rgba(0,0,0,.5)}
#nhan .b{display:inline-block;margin-top:12px;padding:8px 34px 12px;border-radius:20px;font-weight:800;font-size:74px;line-height:1.16;box-shadow:0 12px 34px rgba(0,0,0,.32)}
.vang{background:#FFC93C;color:#1d1608}.do{background:#D8222B;color:#fff}
#pd{position:absolute;left:36px;right:36px;top:1290px;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 2px;font-weight:800;font-size:70px;line-height:1.2}
#pd span{padding:2px 12px 8px;border-radius:16px;color:#fff;-webkit-text-stroke:12px rgba(16,14,12,.92);paint-order:stroke fill;text-shadow:0 6px 16px rgba(0,0,0,.35)}
#pd span.em{color:#FFC93C}
#pd span.noi{background:#fff;color:#15120e;-webkit-text-stroke:0;text-shadow:none;box-shadow:0 8px 22px rgba(0,0,0,.3)}
#pd span.noi.em{background:#FFC93C}
</style><div id="nhan"></div><div id="pd"></div>`;

const SO = /^(không|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|triệu|tỷ|tỉ|phần|xu|đồng|[\d.,%]+)$/i;
const tran = (w) => w.text.replace(/[^\p{L}\p{N}.,%]/gu, '').replace(/[.,]+$/, '');
const dau = (w) => /[.,!?…:;]$/.test(w.text);

// Chia lại phụ đề trong từng câu: không cắt giữa cụm tô vàng hay cụm số, ngắt ở dấu câu, tránh để lẻ một chữ.
export function ngatCum(TL, maxChu = 4, maxKyTu = 20, ghep = []) {
  const dinh = new Set(ghep.flatMap((g) => { const x = g.toLowerCase().split(' '); return x.slice(1).map((y, i) => `${x[i]} ${y}`); }));
  const ra = [];
  for (const sh of TL.shots) {
    const w = TL.captions.flatMap((c) => c.words).filter((x) => x.s >= sh.start - 0.01 && x.s < sh.start + sh.dur - 0.01);
    const n = w.length, gia = Array(n + 1).fill(Infinity), lui = Array(n + 1).fill(0);
    gia[0] = 0;
    for (let j = 1; j <= n; j++) for (let i = Math.max(0, j - maxChu - 1); i < j; i++) {
      const c = w.slice(i, j);
      const tron = c.every((x) => x.em); // cụm tô vàng được dài hơn một chút, tự xuống dòng
      if (c.length > maxChu && !tron) continue;
      if (c.length > 1 && c.map((x) => x.text).join(' ').length > maxKyTu + (tron ? 5 : 0)) continue;
      let p = 1 + c.slice(0, -1).filter(dau).length * 4;
      if (c.length === 1) p += 1.5;
      if (j < n && !dau(w[j - 1])) {
        if (w[j - 1].em && w[j].em) p += 3;
        if (SO.test(tran(w[j - 1])) && SO.test(tran(w[j]))) p += 3;
        if (dinh.has(`${tran(w[j - 1])} ${tran(w[j])}`.toLowerCase())) p += 3;
        p += 0.4;
      }
      if (gia[i] + p < gia[j]) { gia[j] = gia[i] + p; lui[j] = i; }
    }
    const cum = [];
    for (let j = n; j > 0; j = lui[j]) cum.unshift(w.slice(lui[j], j));
    ra.push(...cum.map((c) => ({ start: c[0].s, words: c })));
  }
  ra.forEach((c, k) => { c.end = Math.min(ra[k + 1]?.start ?? TL.duration, Math.max(c.words.at(-1).e + 0.5, c.start + 0.6)); });
  return ra;
}

// Dùng Chrome hoặc Edge có sẵn trên máy; không có thì mới cần bản của Playwright.
async function moTrinhDuyet() {
  for (const channel of ['chrome', 'msedge', undefined]) {
    try { return await chromium.launch({ channel }); } catch { /* thử trình duyệt kế */ }
  }
  throw new Error('Không tìm thấy Chrome hay Edge. Cài Chrome, hoặc chạy: npx playwright install chromium');
}

export async function chu(da) {
  const TL = JSON.parse(fs.readFileSync(path.join(da, 'build/timeline.json'), 'utf8'));
  const S = JSON.parse(fs.readFileSync(path.join(da, 'story.json'), 'utf8'));
  TL.captions = ngatCum(TL, S.captionWords || 4, S.captionChars || 20, S.ghep);
  const ra = path.join(da, 'build/chu');
  fs.rmSync(ra, { recursive: true, force: true });
  fs.mkdirSync(ra, { recursive: true });
  const nhan = (S.nhan || []).map((n) => ({ ...n, a: TL.shots[n.tu].start + (n.tre ?? 0.25), b: TL.shots[n.den].start + TL.shots[n.den].dur }));

  const { server, url } = await serve();
  const trinh = await moTrinhDuyet();
  const trang = await trinh.newPage({ viewport: { width: 1080, height: 1920 } });
  await trang.goto(`${url}/package.json`); // cùng gốc để nạp được phông
  await trang.setContent(TRANG('/engine/fonts'));
  await trang.evaluate(() => Promise.all(['800 20px BVP', '700 20px BVP'].map((f) => document.fonts.load(f, 'Ắ'))));

  const nay = (u) => (u >= 1 ? 1 : 1 + 2.6 * (u - 1) ** 3 + 1.6 * (u - 1) ** 2);
  const tron = (x) => Math.round(x * 100) / 100;
  const tong = Math.ceil(TL.duration * FPS);
  const dong = [];
  let khoa = null, ten = null;
  for (let f = 0; f < tong; f++) {
    const t = f / FPS;
    const c = TL.captions.find((x) => t >= x.start - 0.02 && t < x.end);
    const n = nhan.find((x) => t >= x.a && t < x.b);
    const tt = {
      n: n && { a: n.dong1, b: n.dong2, mau: n.mau || 'vang', s: tron(Math.max(0.01, nay((t - n.a) / 0.3))) },
      c: c && { w: c.words.map((w, i) => ({ t: w.text.replace(/[.,!?…:;]+$/, (m) => (/[?!]/.test(m) ? m : '')), em: w.em, noi: t >= w.s - 0.02 && (i === c.words.length - 1 || t < c.words[i + 1].s - 0.02) })), s: tron(0.82 + 0.18 * nay(Math.min(1, (t - c.start) / 0.16))) },
    };
    const k = JSON.stringify(tt);
    if (k !== khoa) {
      khoa = k;
      ten = `${String(f).padStart(5, '0')}.png`;
      await trang.evaluate(({ n, c }) => {
        const e = (x) => x.replace(/[&<>]/g, (m) => `&#${m.charCodeAt(0)};`);
        const N = document.getElementById('nhan'), P = document.getElementById('pd');
        N.innerHTML = n ? `<div class="a">${e(n.a)}</div><div class="b ${n.mau}">${e(n.b)}</div>` : '';
        N.style.transform = n ? `scale(${n.s})` : '';
        P.innerHTML = c ? c.w.map((w) => `<span class="${w.em ? 'em ' : ''}${w.noi ? 'noi' : ''}">${e(w.t)}</span>`).join('') : '';
        P.style.transform = c ? `scale(${c.s})` : '';
      }, tt);
      await trang.screenshot({ path: path.join(ra, ten), omitBackground: true });
      dong.push({ ten, so: 1 });
    } else dong[dong.length - 1].so++;
  }
  await trinh.close();
  server.close();
  const ds = dong.map((d) => `file 'chu/${d.ten}'\nduration ${(d.so / FPS).toFixed(6)}`).join('\n');
  fs.writeFileSync(path.join(da, 'build/chu.txt'), `ffconcat version 1.0\n${ds}\nfile 'chu/${dong.at(-1).ten}'\n`);
  return dong.length;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  console.log(`✓ ${await chu(path.resolve(process.argv[2]))} hình chữ (${ROOT})`);
}
