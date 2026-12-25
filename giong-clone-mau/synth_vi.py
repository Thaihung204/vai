"""VieNeu: clone giọng tiếng Việt từ một đoạn mẫu. jobs.json: [{text, out, ref, temperature}]"""
import json, sys
import numpy as np, soundfile as sf
from vieneu import Vieneu
jobs = json.load(open(sys.argv[1], encoding="utf-8"))
e = Vieneu()
voices = {}
for j in jobs:
    if j["ref"] not in voices:
        emb, codes = e.encode_reference(j["ref"], denoise=True)
        voices[j["ref"]] = {"speaker_emb": emb, "codes": codes}
    y = e.infer(j["text"], voice=voices[j["ref"]], temperature=j.get("temperature", 0.9))
    if hasattr(y, "detach"): y = y.detach().cpu().numpy()
    sf.write(j["out"], np.asarray(y, np.float32), e.sample_rate)
    print("ok", j["out"], flush=True)
