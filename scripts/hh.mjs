#!/usr/bin/env node
// Hoạt hình 3D bằng C++:
//   node scripts/hh.mjs cai                          cài trình biên dịch (một lần)
//   node scripts/hh.mjs tim "clay bakery morning"    tìm phong cách (tiếng Anh: chất liệu, ánh sáng, chuyển động)
//   node scripts/hh.mjs xem 370                      đọc công thức một phong cách
//   node scripts/hh.mjs lay 370 du-an/x/canh/01      chép mã C++ ra để sửa
//   node scripts/hh.mjs anh du-an/x/canh/01 0,72,143 [--ngang] [--rong 720]   ảnh thử vài khung
//   node scripts/hh.mjs quay du-an/x/canh/01 [--ngang] [--tu 0] [--khung 144] clip không tiếng
//   node scripts/hh.mjs phim du-an/x                 ghép cả phim theo story.json → du-an/x/ra.mp4
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ffmpegBin, parseArgs, probeDuration, runFfmpeg } from './lib.mjs';

const WIN = process.platform === 'win32';
const VPY = path.join(ROOT, '.venv', WIN ? 'Scripts/python.exe' : 'bin/python');
const a = parseArgs(process.argv.slice(2));
const [viec, x, y] = a._;
const FPS = 24, TONG = 144; // mỗi mẫu gốc dài 6 giây

const chay = (cmd, args, opt = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opt });
  if (r.error) throw new Error(`Không chạy được ${cmd}: ${r.error.message}`);
  if (r.status) throw new Error(`${path.basename(cmd)} lỗi:\n${((r.stderr || '') + (r.stdout || '')).slice(-2500)}`);
  return r.stdout || '';
};
// Git Bash, không phải bash của WSL nằm trong System32.
function bash() {
  if (!WIN) return 'bash';
  const thu = [process.env.CLAUDE_CODE_GIT_BASH_PATH, 'C:/Program Files/Git/bin/bash.exe', 'C:/Program Files (x86)/Git/bin/bash.exe'];
  const g = spawnSync('git', ['--exec-path'], { encoding: 'utf8' });
  if (g.stdout) thu.push(path.resolve(g.stdout.trim(), '../../../bin/bash.exe'));
  const b = thu.find((f) => f && fs.existsSync(f));
  if (!b) throw new Error('Cần Git for Windows (có Git Bash): https://git-scm.com');
  return b;
}
const coClang = () => !WIN && spawnSync('clang++', ['--version']).status === 0;
const py = (...args) => {
  if (!fs.existsSync(VPY)) throw new Error('Chưa cài. Chạy: node scripts/hh.mjs cai');
  return chay(VPY, args, { env: { ...process.env, PYTHONUTF8: '1' } });
};
const styles = (...args) => py(path.join(ROOT, 'thu-vien/scripts/styles.py'), ...args);

function cai() {
  if (!fs.existsSync(VPY)) {
    if (spawnSync('uv', ['--version']).status !== 0) throw new Error('Cần uv: https://docs.astral.sh/uv (Windows: winget install astral-sh.uv)');
    chay('uv', ['venv', '--python', '3.11', path.join(ROOT, '.venv')]);
  }
  if (!coClang()) chay('uv', ['pip', 'install', '--python', VPY, 'ziglang==0.17.1']);
  const ff = spawnSync(ffmpegBin(), ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  if (!/libx264/.test(ff.stdout || '')) throw new Error('Cần ffmpeg có libx264 (Windows: winget install Gyan.FFmpeg · macOS: brew install ffmpeg)');
  bash();
  console.log('✓ Đủ đồ nghề. Lần biên dịch đầu mất 1 đến 2 phút, các lần sau nhanh hơn.');
}

// Biên dịch lại khi mã nguồn mới hơn file chạy.
function bien(canh) {
  const goc = path.join(path.resolve(canh), 'src');
  if (!fs.existsSync(goc)) throw new Error(`${canh} không phải cảnh lấy từ thư viện (thiếu src/)`);
  const d = fs.readdirSync(goc).map((f) => path.join(goc, f)).find((f) => fs.existsSync(path.join(f, 'build.sh')));
  const studio = fs.readdirSync(path.join(canh, 'tools')).find((f) => f.endsWith('.py'));
  const cung = fs.readFileSync(path.join(canh, 'tools', studio), 'utf8').match(/'render'\),'([a-d])'\]/);
  const chuCai = cung ? cung[1] : fs.readdirSync(d).find((f) => /^[a-d]\.json$/.test(f))[0];
  const exe = path.join(d, WIN ? 'render.exe' : 'render');
  const moi = Math.max(...fs.readdirSync(d).filter((f) => /\.(c|h|i)\w*$|\.sh$/.test(f)).map((f) => fs.statSync(path.join(d, f)).mtimeMs));
  if (!fs.existsSync(exe) || fs.statSync(exe).mtimeMs < moi) {
    const t = Date.now();
    const env = { ...process.env, HH_PYTHON: VPY.replaceAll('\\', '/'), HH_ENGINE: path.join(ROOT, 'engine').replaceAll('\\', '/') };
    const K = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
    if (!coClang()) env[K] = path.join(ROOT, 'engine/bin') + path.delimiter + env[K];
    const sh = fs.readFileSync(path.join(d, 'build.sh'), 'utf8');
    if (/\r/.test(sh)) fs.writeFileSync(path.join(d, 'build.sh'), sh.replaceAll('\r', ''));
    fs.mkdirSync(path.join(d, 'scratch'), { recursive: true });
    chay(bash(), ['build.sh'], { cwd: d, env });
    if (WIN && fs.existsSync(path.join(d, 'render'))) fs.renameSync(path.join(d, 'render'), exe); // Windows chỉ chạy file có đuôi .exe
    fs.utimesSync(exe, new Date(), new Date());
    console.log(`  biên dịch ${path.basename(canh)} (${((Date.now() - t) / 1000).toFixed(0)}s)`);
  }
  return { exe, chuCai, d };
}
// Cỡ khung: dọc 9:16 là mặc định. Chiều rộng và cao phải chia hết cho 16.
function co() {
  const r = +(a.rong || (a.ngang ? 1024 : 720)), n = (v) => Math.round(v / 16) * 16;
  return a.ngang ? [n(r), n((r * 9) / 16)] : [n(r), n((r * 16) / 9)];
}
function ve(canh, W, H, tu, so, vao) {
  const { exe, chuCai, d } = bien(canh);
  return new Promise((ok, hong) => {
    const r = spawn(exe, [chuCai, W, H, tu, so].map(String), { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] });
    const f = spawn(ffmpegBin(), ['-hide_banner', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-framerate', String(FPS), '-i', 'pipe:0', ...vao], { stdio: ['pipe', 'inherit', 'inherit'] });
    let byte = 0, loi = '';
    r.stdout.on('data', (b) => (byte += b.length));
    r.stderr.on('data', (b) => (loi = (loi + b).slice(-1500)));
    f.stdin.on('error', () => {});
    r.stdout.pipe(f.stdin);
    let ma = null;
    r.on('close', (c) => (ma = c));
    r.on('error', hong);
    f.on('close', (c) => (c || ma || byte !== W * H * 3 * so ? hong(new Error(`Quay ${canh} lỗi (C++ ${ma}, ffmpeg ${c}, ${byte}/${W * H * 3 * so} byte)\n${loi}`)) : ok()));
  });
}
const X264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p'];

async function anh(canh, khung) {
  const [W, H] = co(), ra = [];
  fs.mkdirSync(path.join(canh, 'anh'), { recursive: true });
  for (const k of String(khung || '0,72,143').split(',')) {
    const f = path.join(canh, 'anh', `${k.padStart(3, '0')}${a.ngang ? '-ngang' : ''}.png`);
    await ve(canh, W, H, +k, 1, ['-frames:v', '1', f]);
    ra.push(f);
  }
  console.log(ra.map((f) => `✓ ${f}`).join('\n'));
}

async function phim(da) {
  da = path.resolve(da);
  const B = path.join(da, 'build'), S = path.join(da, 'story.json'), T = path.join(B, 'timeline.json');
  if (!fs.existsSync(T) || fs.statSync(T).mtimeMs < fs.statSync(S).mtimeMs) chayHien(process.execPath, [path.join(ROOT, 'scripts/voice.mjs'), S]);
  const TL = JSON.parse(fs.readFileSync(T, 'utf8')), [W, H] = co();
  fs.mkdirSync(path.join(B, 'canh'), { recursive: true });
  const ds = [];
  let moc = 0; // số khung hình đã ghép, để cảnh không trôi khỏi lời
  for (const [i, s] of TL.shots.entries()) {
    if (!s.canh) throw new Error(`Câu ${i + 1} thiếu "canh"`);
    const canh = path.resolve(da, s.canh), tu = s.tu || 0;
    const het = Math.round((s.start + s.dur) * FPS), can = Math.max(1, het - moc), so = Math.min(can, TONG - tu);
    moc = het;
    const { exe } = bien(canh);
    const ten = `${String(i).padStart(2, '0')}.mp4`, f = path.join(B, 'canh', ten), khoa = JSON.stringify([s.canh, tu, can, W, H, fs.statSync(exe).mtimeMs]);
    if (!fs.existsSync(f) || !fs.existsSync(f + '.txt') || fs.readFileSync(f + '.txt', 'utf8') !== khoa) {
      const t = Date.now();
      // Câu dài hơn phần còn lại của cảnh: giữ khung cuối.
      await ve(canh, W, H, tu, so, ['-vf', `scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920${can > so ? `,tpad=stop_mode=clone:stop=${can - so}` : ''}`, '-frames:v', String(can), ...X264, f]);
      fs.writeFileSync(f + '.txt', khoa);
      console.log(`  cảnh ${i + 1}/${TL.shots.length} (${((Date.now() - t) / 1000).toFixed(0)}s)${can > so ? `: thiếu ${can - so} khung, giữ khung cuối` : ''}`);
    }
    ds.push(`file 'canh/${ten}'`);
  }
  fs.writeFileSync(path.join(B, 'canh.txt'), ds.join('\n'));
  const { chu } = await import('./chu.mjs');
  const { tieng } = await import('./tieng.mjs');
  console.log(`✓ ${await chu(da)} hình chữ`);
  if (!fs.existsSync(path.join(B, 'tieng.json'))) fs.writeFileSync(path.join(B, 'tieng.json'), '[]');
  tieng(da);
  const truyen = JSON.parse(fs.readFileSync(S, 'utf8'));
  const nhac = truyen.nhac ? path.resolve(da, truyen.nhac) : path.join(B, 'nhac.wav'), ra = path.join(da, 'ra.mp4');
  await runFfmpeg(['-f', 'concat', '-safe', '0', '-i', path.join(B, 'canh.txt'), '-f', 'concat', '-safe', '0', '-i', path.join(B, 'chu.txt'), '-i', path.join(B, 'voice.wav'), '-stream_loop', '-1', '-i', nhac, '-filter_complex',
    '[0:v]fps=30[h];[1:v]fps=30,format=rgba[c];[h][c]overlay=eof_action=repeat,format=yuv420p[v];'
    + `[2:a]aresample=48000,asplit=2[g][k];[3:a]aresample=48000,volume=${truyen.nhacTo ?? 0.2}[n];[n][k]sidechaincompress=threshold=0.04:ratio=5:release=250[nn];`
    + '[g][nn]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.2:LRA=9,aresample=48000[a]',
    '-map', '[v]', '-map', '[a]', '-t', TL.duration.toFixed(3), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', ra]);
  console.log(`✓ ${ra} (${probeDuration(ra).toFixed(1)}s)`);
}
function chayHien(cmd, args) { const r = spawnSync(cmd, args, { stdio: 'inherit' }); if (r.status) process.exit(r.status); }

try {
  if (viec === 'cai') cai();
  else if (viec === 'tim' && x) process.stdout.write(styles('find', x));
  else if (viec === 'xem' && x) process.stdout.write(styles('show', x));
  else if (viec === 'lay' && y) { fs.mkdirSync(path.dirname(path.resolve(y)), { recursive: true }); styles('extract', x, path.resolve(y)); process.stdout.write(styles('code', x)); console.log(`✓ ${y}`); }
  else if (viec === 'anh' && x) await anh(x, y);
  else if (viec === 'quay' && x) {
    const [W, H] = co(), tu = +(a.tu || 0), so = +(a.khung || TONG - tu), f = path.join(x, a.ngang ? 'clip-ngang.mp4' : 'clip.mp4');
    await ve(x, W, H, tu, so, [...X264, '-movflags', '+faststart', f]);
    console.log(`✓ ${f}`);
  } else if (viec === 'phim' && x) await phim(x);
  else { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 9).map((l) => l.slice(3)).join('\n')); process.exitCode = 1; }
} catch (e) { console.error(`✗ ${e.message}`); process.exitCode = 1; }
if (viec === 'phim') process.exit();
