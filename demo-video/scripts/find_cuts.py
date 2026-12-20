"""Find clean cut points between sentences of a one-take TTS narration.

Usage: python3 find_cuts.py take.mp3 sentences.json cuts.json [tempo]
sentences.json: [{"n": 1, "t0": sec, "t1": sec, ...}] from the ElevenLabs alignment (times of the ORIGINAL take;
pass tempo=1.2 if take.mp3 was sped up with atempo). Writes {"<n>-<n+1>": {"end": sec, "start": sec}}:
end = where sentence n stops, start = where sentence n+1 begins, both inside the real silence.
"""
import json, subprocess, sys
import numpy as np

take, sents, out = sys.argv[1:4]
tempo = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
SR = 16000
pcm = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', take, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
x = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768
k = int(0.02 * SR)
env = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, mode='same'))
vo = sorted(json.load(open(sents)), key=lambda v: v['t0'])
cuts = {}
for a, b in zip(vo, vo[1:]):
    t1, t0 = a['t1'] / tempo, b['t0'] / tempo
    lo, hi = int((t1 - 0.3) * SR), int((t0 + 0.12) * SR)
    quiet = list(env[lo:hi] < 0.004) + [False]
    best, s = (0, 0, 0), None
    for i, q in enumerate(quiet):
        if q and s is None: s = i
        if not q and s is not None:
            if i - s > best[0]: best = (i - s, s, i)
            s = None
    if best[0] == 0:
        m = lo + int(np.argmin(env[lo:hi])); q0 = q1 = m
    else:
        q0, q1 = lo + best[1], lo + best[2]
    mid = (q0 + q1) / 2 / SR
    cuts[f"{a['n']}-{b['n']}"] = {'end': round(min(mid, q0 / SR + 0.15), 3), 'start': round(max(mid, q1 / SR - 0.08), 3)}
json.dump(cuts, open(out, 'w'), indent=1)
print(f'{len(cuts)} cuts -> {out}')
