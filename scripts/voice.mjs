#!/usr/bin/env node
// Giọng đọc + mốc thời gian.
//   node scripts/voice.mjs du-an/<ten>/story.json [--voice ke-chuyen-vi] [--rate +10%]
// Đọc từng câu `say` bằng giọng Edge (miễn phí, cần mạng), lấy mốc thời gian từng chữ,
// rồi ghi build/timeline.json (độ dài mỗi cảnh, phụ đề) và build/voice.wav.
// Câu nào đã đọc thì lưu lại, chạy lại không tốn thêm. Dịch vụ lỗi thì tự thử lại;
// sau vài lần vẫn lỗi thì đọc không kèm mốc chữ và ước lượng mốc theo khoảng có tiếng.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, runFfmpeg, probeDuration, ffmpegBin } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const storyPath = args._[0];
if (!storyPath) {
  console.error('Cách dùng: node scripts/voice.mjs du-an/<ten>/story.json [--voice ke-chuyen-vi] [--rate +10%]');
  process.exit(1);
}
const story = JSON.parse(fs.readFileSync(storyPath, 'utf8'));
const dir = path.dirname(storyPath);
const build = path.join(dir, 'build');
const vdir = path.join(build, 'voice');
fs.mkdirSync(vdir, { recursive: true });
const lang = story.lang || 'vi';

// Tên gọi nhanh cho giọng. Edge chỉ chỉnh được tốc độ và cao độ.
const VOICE_PRESETS = {
  'ke-chuyen-vi': { voice: 'vi-VN-NamMinhNeural', rate: '+12%', pitch: '-4Hz' },
  'nam-vi': { voice: 'vi-VN-NamMinhNeural' },
  'nu-vi': { voice: 'vi-VN-HoaiMyNeural' },
  'ke-chuyen-en': { voice: 'en-US-ChristopherNeural', rate: '+8%', pitch: '-2Hz' },
  'nam-en': { voice: 'en-US-GuyNeural' },
  'tram-en': { voice: 'en-US-RogerNeural', rate: '+6%', pitch: '-6Hz' },
  'anh-en': { voice: 'en-GB-RyanNeural', rate: '+8%' },
  'nu-en': { voice: 'en-US-JennyNeural' },
};
// Giọng clone: "voice": "clone:<tên>". Chỉ dùng giọng của mình hoặc giọng đã được chủ giọng cho phép.
const SKILL_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cloneDir = path.resolve(dir, story.cloneDir || process.env.GIONG_CLONE_DIR || [path.join(SKILL_ROOT, 'giong-clone'), path.join(SKILL_ROOT, '..', 'giong-clone')].find((d) => fs.existsSync(d)) || path.join(SKILL_ROOT, 'giong-clone'));
let cloneVoices = null;
function cloneOf(name) {
  if (!cloneVoices) {
    const reg = path.join(cloneDir, 'voices.json');
    if (!fs.existsSync(reg)) throw new Error(`Không thấy ${reg} (giọng clone). Cài theo giong-clone-mau/README.md, hoặc đặt story.cloneDir / GIONG_CLONE_DIR.`);
    cloneVoices = JSON.parse(fs.readFileSync(reg, 'utf8'));
  }
  const c = cloneVoices[name];
  if (!c) throw new Error(`Không có giọng clone "${name}" trong voices.json (có: ${Object.keys(cloneVoices).join(', ')})`);
  return c;
}
function voiceOf(name, r, p) {
  if (name.startsWith('clone:')) return { voice: name, rate: '', pitch: '', clone: cloneOf(name.slice(6)) };
  const preset = VOICE_PRESETS[name] || { voice: name };
  return { voice: preset.voice, rate: r || preset.rate || '+8%', pitch: p || preset.pitch || '+0Hz' };
}
const base = voiceOf(args.voice || story.voice || (lang === 'en' ? 'ke-chuyen-en' : 'ke-chuyen-vi'), args.rate || story.rate, story.pitch);
const shotVoice = (shot) => (shot.voice || shot.rate || shot.pitch ? voiceOf(shot.voice || story.voice || base.voice, shot.rate || story.rate, shot.pitch || story.pitch) : base);
const lineFile = (n, v, say) => {
  const key = v.clone ? `${v.voice}|${v.clone.ref}|${v.clone.temperature}|${say}` : `${v.voice}|${v.rate}|${v.pitch}|${say}`;
  const hash = crypto.createHash('sha1').update(key).digest('hex').slice(0, 10);
  return path.join(vdir, `${v.clone ? '' : n + '-'}${hash}.${v.clone ? 'wav' : 'mp3'}`);
};

const LEAD = story.lead ?? 0.06; // giây lặng trước mỗi câu
const TAIL = story.tail ?? 0.18; // sau chữ cuối
const TIMEOUT = 25000;

async function tts(text, file, boundaries, v) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  const t = new MsEdgeTTS();
  const tmp = fs.mkdtempSync(path.join(vdir, '.tmp-'));
  try {
    const job = (async () => {
      await t.setMetadata(v.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: boundaries });
      return t.toFile(tmp, text, { rate: v.rate, pitch: v.pitch });
    })();
    const { audioFilePath, metadataFilePath } = await Promise.race([job, new Promise((_, rej) => setTimeout(() => rej(new Error('quá thời gian chờ')), TIMEOUT))]);
    if (!fs.existsSync(audioFilePath) || fs.statSync(audioFilePath).size < 800) throw new Error('âm thanh rỗng');
    fs.copyFileSync(audioFilePath, file);
    if (!boundaries) return estimateWords(text, file);
    const meta = JSON.parse(fs.readFileSync(metadataFilePath, 'utf8'));
    const words = meta.Metadata.filter((m) => m.Type === 'WordBoundary').map((m) => ({ text: m.Data.text.Text, start: m.Data.Offset / 1e7, end: (m.Data.Offset + m.Data.Duration) / 1e7 }));
    if (!words.length) throw new Error('không có mốc chữ');
    return words;
  } finally {
    try { t.close?.(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Khi dịch vụ trả âm thanh mà không có mốc chữ: tìm khoảng có tiếng rồi chia cho các chữ theo độ dài.
function estimateWords(text, file) {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-'], { encoding: 'utf8' });
  const total = probeDuration(file);
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const starts = [...r.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const a = ends.length && starts[0] < 0.05 ? ends[0] : 0.05;
  const b = starts.length && starts[starts.length - 1] > a ? starts[starts.length - 1] : total;
  const tokens = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const weight = (w) => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2 + (/[,.!?…;:]$/.test(w) ? 3 : 0);
  const sum = tokens.reduce((s, w) => s + weight(w), 0);
  let t = a;
  return tokens.map((w) => {
    const len = ((b - a) * weight(w)) / sum;
    const out = { text: w.replace(/[^\p{L}\p{N}]/gu, ''), start: t, end: t + len * 0.85, estimated: true };
    t += len;
    return out;
  });
}

const bare = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// "*từ khóa*" trong câu đọc = tô vàng trên phụ đề
function parseSay(raw) {
  const tokens = [];
  let inEm = false;
  for (const tok of raw.split(/\s+/).filter(Boolean)) {
    let t = tok;
    const open = t.startsWith('*') || /^["“(]\*/.test(t);
    if (open) { inEm = true; t = t.replace('*', ''); }
    const close = /\*[.,!?…:;"”)]*$/.test(t);
    if (close) t = t.replace(/\*(?=[.,!?…:;"”)]*$)/, '');
    tokens.push({ text: t, em: inEm });
    if (close) inEm = false;
  }
  return { text: tokens.map((t) => t.text).join(' '), tokens };
}
// Gắn chữ của dịch vụ đọc về đúng chữ đã viết (giữ dấu câu, đánh dấu từ khóa)
function attach(tokens, words) {
  let ti = 0;
  return words.map((w) => {
    const target = bare(w.text);
    let shown = w.text, em = false;
    for (let k = ti; k < Math.min(tokens.length, ti + 4); k++) {
      if (bare(tokens[k].text) === target || (target && bare(tokens[k].text).startsWith(target))) { shown = tokens[k].text; em = tokens[k].em; ti = k + 1; break; }
    }
    return { ...w, shown, em };
  });
}
function chunkWords(words, { maxWords, maxChars }) {
  const chunks = [];
  let cur = [];
  const len = (arr) => arr.map((w) => w.shown).join(' ').length;
  for (const w of words) {
    if (cur.length && (cur.length >= maxWords || len([...cur, w]) > maxChars)) { chunks.push(cur); cur = []; }
    cur.push(w);
    if (/[.!?…:;"”]$/.test(w.shown) || (/,$/.test(w.shown) && cur.length >= 3)) { chunks.push(cur); cur = []; }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}
const capOpts = { maxWords: story.captionWords || (lang === 'en' ? 5 : 7), maxChars: story.captionChars || 28 };
const emList = (shot) => (shot.em || []).map((s) => bare(s));

// Mọi phần tử có "onWord": "chữ" → hiện đúng lúc giọng đọc nói chữ đó (đổi thành "at" tính từ đầu cảnh)
function resolveOnWord(shot, words, start) {
  const find = (txt) => {
    const want = String(txt).split(/\s+/).map(bare).filter(Boolean);
    for (let k = 0; k < words.length; k++) {
      if (want.every((w, j) => words[k + j] && bare(words[k + j].shown) === w)) return Math.max(0, words[k].start - start - 0.04);
    }
    return undefined;
  };
  const fix = (el, key = 'at') => { if (el && typeof el === 'object' && el.onWord !== undefined) { const a = find(el.onWord); if (a !== undefined) el[key] = a; else console.log(`  ! không thấy chữ "${el.onWord}" trong câu: "${shot.say}"`); } };
  for (const k of ['heading', 'word', 'tag']) fix(shot[k]);
  for (const k of ['tags', 'stamps']) for (const el of [].concat(shot[k] || [])) fix(el);
  // người, đội quân, đồ vật: "at" là vị trí, nên onWord = lúc bắt đầu di chuyển (delay)
  for (const k of ['props', 'actors', 'army']) for (const el of [].concat(shot[k] || [])) {
    fix(el, 'delay');
    for (const s of el?.seq || []) fix(s);
    if (el && el.chayOnWord) { const a = find(el.chayOnWord); if (a !== undefined) el.chayAt = a; }
  }
}

// Chữ viết khác cách đọc: story.doc = {"freeship": "phờ ri síp"}. Số chữ hai bên phải bằng nhau để khớp phụ đề.
function doc(say) {
  let t = say;
  for (const [k, v] of Object.entries(story.doc || {})) t = t.replace(new RegExp(`(?<![\\p{L}])${k}(?![\\p{L}])`, 'giu'), v);
  return t;
}
// Giọng clone: gom mọi câu chưa có sẵn, chạy model một lần cho mỗi giọng.
async function synthClones() {
  const groups = new Map();
  for (const [i, shot] of story.shots.entries()) {
    if (!shot.say) continue;
    const v = shotVoice(shot);
    if (!v.clone) continue;
    const say = doc(parseSay(shot.say).text);
    const out = lineFile('', v, say);
    if (fs.existsSync(out)) continue;
    const key = `${v.clone.python}|${v.clone.script}`;
    if (!groups.has(key)) groups.set(key, { c: v.clone, jobs: [] });
    const { lang, python, script, note, ...knobs } = v.clone;
    groups.get(key).jobs.push({ ...knobs, text: say, out, ref: path.resolve(cloneDir, v.clone.ref) });
  }
  for (const { c, jobs } of groups.values()) {
    const jf = path.join(vdir, `.clone-${Date.now()}.json`);
    fs.writeFileSync(jf, JSON.stringify(jobs));
    console.log(`… clone ${jobs.length} câu (${c.lang})`);
    // Lần đầu model được tải về (cần mạng); các lần sau đọc từ bộ nhớ đệm của Hugging Face.
    const env = { ...process.env, PYTHONIOENCODING: 'utf-8' };
    // Biến chứng chỉ trỏ tới file không còn (thường do phần mềm khác cài) làm Python không tải được model: bỏ qua.
    for (const k of ['REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE', 'SSL_CERT_FILE']) if (env[k] && !fs.existsSync(env[k])) delete env[k];
    const r = spawnSync(c.python, [path.resolve(cloneDir, c.script), jf], { env, encoding: 'utf8', maxBuffer: 64 << 20 });
    fs.rmSync(jf, { force: true });
    if (r.status !== 0) throw new Error(`Clone giọng lỗi:\n${(r.stderr || '').split('\n').slice(-12).join('\n')}`);
  }
}
// Mốc từng chữ bằng faster-whisper (cùng môi trường Python); máy không có thì ước lượng theo khoảng lặng.
function canMoc() {
  const can = story.shots.filter((x) => x.say).map((x) => ({ v: shotVoice(x), text: doc(parseSay(x.say).text) })).filter((x) => x.v.clone)
    .map((x) => ({ c: x.v.clone, text: x.text, wav: lineFile('', x.v, x.text) })).filter((x) => !fs.existsSync(x.wav.replace(/wav$/, 'json')));
  if (!can.length) return;
  const mf = path.join(vdir, '.moc.json');
  fs.writeFileSync(mf, JSON.stringify(can.map(({ wav, text }) => ({ wav, text }))));
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' };
  for (const k of ['REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE', 'SSL_CERT_FILE']) if (env[k] && !fs.existsSync(env[k])) delete env[k];
  const m = spawnSync(can[0].c.python, [path.join(SKILL_ROOT, 'scripts/moc_chu.py'), mf], { env, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (m.status !== 0) console.log(`  mốc chữ ước lượng (${(m.stderr || '').trim().split('\n').pop()})`);
  else process.stdout.write(m.stdout);
}
if (!story.audio) { await synthClones(); canMoc(); }

const shotsOut = [];
const captions = [];
const audioParts = [];
let t = 0;

// ---- chế độ dùng âm thanh có sẵn (giọng tự thu): story.audio + shots[].t (giây bắt đầu) ----
if (story.audio) {
  const src = path.isAbsolute(story.audio) ? story.audio : path.resolve(dir, story.audio);
  const from = story.audioFrom || 0;
  const total = story.duration || probeDuration(src) - from;
  const shots = story.shots;
  for (const [i, raw] of shots.entries()) {
    const shot = JSON.parse(JSON.stringify(raw));
    const start = shot.t ?? (i ? shotsOut[i - 1].start + shotsOut[i - 1].dur : 0);
    const end = shots[i + 1]?.t ?? total;
    const dur = Math.max(0.1, end - start);
    let words = [];
    if (shot.say) {
      const { tokens } = parseSay(shot.say);
      const a = start + (shot.sayAt ?? 0.05), b = Math.min(end, start + (shot.sayEnd ?? dur)) - 0.05;
      const weight = (w) => w.text.replace(/[^\p{L}\p{N}]/gu, '').length + 2 + (/[,.!?…;:]$/.test(w.text) ? 2 : 0);
      const sum = tokens.reduce((s, w) => s + weight(w), 0);
      let tt = a;
      words = tokens.map((w) => { const len = ((b - a) * weight(w)) / sum; const o = { shown: w.text, em: w.em, start: tt, end: tt + len * 0.85 }; tt += len; return o; });
      const em = emList(shot);
      for (const ch of chunkWords(words, capOpts)) captions.push({ start: ch[0].start, words: ch.map((w) => ({ text: w.shown, em: w.em || em.includes(bare(w.shown)), s: +w.start.toFixed(3), e: +w.end.toFixed(3) })) });
      resolveOnWord(shot, words, start);
    }
    const { t: _t, ...rest } = shot;
    shotsOut.push({ ...rest, start: +start.toFixed(3), dur: +dur.toFixed(3), line: i + 1 });
  }
  for (let k = 0; k < captions.length; k++) {
    const next = captions[k + 1]?.start ?? total;
    const last = captions[k].words[captions[k].words.length - 1];
    captions[k].end = Math.min(next, Math.max(last.e + 0.35, captions[k].start + 0.5));
  }
  const wav = path.join(build, 'voice.wav');
  await runFfmpeg(['-ss', String(from), '-t', total.toFixed(3), '-i', src, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', wav]);
  writeTimeline(+total.toFixed(3));
  console.log(`✓ âm thanh có sẵn: ${shotsOut.length} cảnh, dài ${total.toFixed(1)}s, ${captions.length} cụm phụ đề`);
  process.exit(0);
}

// ---- chế độ giọng đọc Edge ----
// Có lúc dịch vụ đọc được nhưng không chịu trả mốc chữ. Hỏng hai câu liền thì thôi xin mốc, khỏi chờ từng câu.
let hongMoc = 0;
for (const [i, raw] of story.shots.entries()) {
  const shot = JSON.parse(JSON.stringify(raw));
  const n = String(i + 1).padStart(2, '0');
  let dur = shot.dur || 2;
  let words = [];
  if (shot.say) {
    const { text: say, tokens } = parseSay(shot.say);
    const v = shotVoice(shot);
    const mp3 = lineFile(n, v, v.clone ? doc(say) : say);
    const wj = mp3.replace(/\.(mp3|wav)$/, '.json');
    if (fs.existsSync(mp3) && fs.existsSync(wj)) words = JSON.parse(fs.readFileSync(wj, 'utf8'));
    else if (v.clone) words = estimateWords(say, mp3);
    else {
      const WITH_MARKS = hongMoc >= 2 ? 0 : +(process.env.TTS_MARK_TRIES || 3), MAX = +(process.env.TTS_MAX_TRIES || 20);
      let lastErr = '';
      for (let attempt = 1; ; attempt++) {
        try {
          words = await tts(say, mp3, attempt <= WITH_MARKS, v);
          if (attempt <= WITH_MARKS) hongMoc = 0;
          else if (WITH_MARKS && ++hongMoc === 2) console.log('  dịch vụ đang không trả mốc chữ: các câu còn lại dùng mốc ước lượng');
          break;
        } catch (e) {
          lastErr = e.message || String(e);
          if (attempt >= MAX) throw new Error(`Không đọc được câu ${n} sau ${MAX} lần (dịch vụ giọng đọc đang lỗi: ${lastErr}). Chạy lại sau ít phút — câu đã đọc được giữ nguyên. Hoặc dùng giọng của bạn: giong-clone-mau/README.md.`);
          process.stdout.write(`  câu ${n}: thử lại (${attempt}) — ${lastErr}\n`);
          await new Promise((r) => setTimeout(r, Math.min(10000, 900 * attempt)));
        }
      }
      fs.writeFileSync(wj, JSON.stringify(words));
    }
    if (!words.length) throw new Error(`Câu ${n} không có mốc chữ — xóa build/voice rồi thử lại.`);
    if (v.clone) words = words.length === tokens.length ? words.map((w, k) => ({ ...w, text: tokens[k].text })) : estimateWords(say, mp3);
    words = attach(tokens, words);
    const first = words[0].start;
    const last = words[words.length - 1].end;
    const cut = Math.max(0, first - LEAD);
    dur = Math.max(shot.minDur || 0.9, last - cut + TAIL + (shot.pause || 0));
    audioParts.push({ file: mp3, at: t, trim: cut, len: dur });
    words = words.map((w) => ({ ...w, start: w.start - cut + t, end: w.end - cut + t }));
    const em = emList(shot);
    for (const ch of chunkWords(words, capOpts)) captions.push({ start: ch[0].start, words: ch.map((w) => ({ text: w.shown, em: w.em || em.includes(bare(w.shown)), s: +w.start.toFixed(3), e: +w.end.toFixed(3) })) });
    resolveOnWord(shot, words, t);
  }
  shotsOut.push({ ...shot, start: +t.toFixed(3), dur: +dur.toFixed(3), line: i + 1 });
  t += dur;
}
for (let k = 0; k < captions.length; k++) {
  const next = captions[k + 1]?.start ?? t;
  const last = captions[k].words[captions[k].words.length - 1];
  captions[k].end = Math.min(next, Math.max(last.e + 0.5, captions[k].start + 0.6));
}
const duration = +t.toFixed(3);

const wav = path.join(build, 'voice.wav');
if (audioParts.length) {
  const inputs = audioParts.flatMap((p) => ['-i', p.file]);
  const filters = audioParts.map((p, k) => `[${k}:a]atrim=start=${p.trim.toFixed(3)}:duration=${p.len.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,adelay=${Math.round(p.at * 1000)}:all=1[a${k}]`);
  const mix = `${audioParts.map((_, k) => `[a${k}]`).join('')}amix=inputs=${audioParts.length}:normalize=0:duration=longest,apad=whole_dur=${duration},atrim=0:${duration}[out]`;
  const graph = path.join(build, 'voice.filter');
  fs.writeFileSync(graph, [...filters, mix].join(';\n'));
  await runFfmpeg([...inputs, '-filter_complex_script', graph, '-map', '[out]', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
  if (story.voiceFx !== 'tho') {
    // giọng kể có lực: nén, rõ chữ, thêm trầm, chuẩn âm lượng
    const dry = wav.replace(/\.wav$/, '.dry.wav');
    fs.renameSync(wav, dry);
    await runFfmpeg(['-i', dry, '-af', 'acompressor=threshold=-22dB:ratio=4:attack=5:release=100:makeup=2,equalizer=f=3000:t=q:w=1.2:g=3,equalizer=f=130:t=q:w=1:g=3,loudnorm=I=-14:TP=-1.2:LRA=7', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
    fs.rmSync(dry, { force: true });
  }
}
writeTimeline(duration);
console.log(`✓ ${story.shots.length} câu, dài ${duration.toFixed(1)}s (giọng ${base.voice}, tốc độ ${base.rate})`);
if (audioParts.length) console.log(`✓ ${wav}`);
process.exit(0); // ổ cắm của dịch vụ giọng đọc có khi còn mở

function writeTimeline(duration) {
  const keep = ['title', 'lang', 'cast', 'scene', 'mood', 'hero', 'country', 'flag', 'series', 'part', 'music', 'musicVolume', 'tranAuto', 'tranStart', 'tranEnd', 'hideCaptions', 'captionY', 'captionSize', 'captionWidth', 'captionCase'];
  const timeline = { duration };
  for (const k of keep) if (story[k] !== undefined) timeline[k] = story[k];
  timeline.shots = shotsOut;
  timeline.captions = captions;
  fs.writeFileSync(path.join(build, 'timeline.json'), JSON.stringify(timeline, null, 1));
}
