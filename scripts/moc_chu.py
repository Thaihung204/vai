"""Mốc thời gian từng chữ cho giọng clone. vào: [{wav, text}] → ghi <wav>.json cạnh file tiếng."""
import difflib, json, os, re, sys
import librosa, numpy as np
from faster_whisper import WhisperModel

viec = json.load(open(sys.argv[1], encoding='utf8'))
m = WhisperModel(os.environ.get('WHISPER', 'small'), device='cpu', compute_type='int8')
sach = lambda s: re.sub(r'[^\w]', '', s.lower())
for j in viec:
    y, _ = librosa.load(j['wav'], sr=16000)
    chu = j['text'].split()
    nghe = [w for s in m.transcribe(y, language='vi', word_timestamps=True, beam_size=5, initial_prompt=j['text'])[0] for w in s.words]
    A, B = [sach(c) for c in chu], [sach(w.word) for w in nghe]
    moc = [None] * len(chu)
    for op, a0, a1, b0, b1 in difflib.SequenceMatcher(None, A, B, autojunk=False).get_opcodes():
        if op == 'equal' or (op == 'replace' and a1 - a0 == b1 - b0):
            for a, b in zip(range(a0, a1), range(b0, b1)): moc[a] = [nghe[b].start, nghe[b].end]
    # đầu và cuối theo tiếng thật; chữ nào không khớp thì chia đều chỗ trống giữa hai chữ đã khớp
    k = np.flatnonzero(np.abs(y) > .03 * np.abs(y).max()) / 16000
    dau, cuoi = float(k[0]), float(k[-1])
    i = 0
    while i < len(moc):
        if moc[i]: i += 1; continue
        e = i
        while e < len(moc) and not moc[e]: e += 1
        a = moc[i - 1][1] if i else dau
        b = moc[e][0] if e < len(moc) else cuoi
        b = max(b, a + .08 * (e - i))
        for q in range(i, e): moc[q] = [a + (b - a) * (q - i) / (e - i), a + (b - a) * (q - i + 1) / (e - i)]
        i = e
    moc[0][0], moc[-1][1] = min(dau, moc[0][0]) if moc[0][0] < dau + .4 else dau, cuoi
    lech = sum(1 for a in A if a not in B)
    json.dump([{'text': c, 'start': round(s, 3), 'end': round(max(t, s + .05), 3)} for c, (s, t) in zip(chu, moc)], open(j['wav'].rsplit('.', 1)[0] + '.json', 'w', encoding='utf8'), ensure_ascii=False)
    if lech: print(f"  nghe lại lệch {lech}/{len(chu)} chữ: {j['text']} → {' '.join(w.word.strip() for w in nghe)}", flush=True)
