"""Assemble the voice-over track from a one-take narration plus an optional separate sign-off line.

Usage: python assemble_vo.py <audio_dir> <out.mp3> <out.json> [tempo=1.1] [gap=0.7] [gag_gap=1.0] [gag_gain_db=0]
Reads take.mp3, sentences.json, cuts.json (from find_cuts.py on the ORIGINAL take) and optionally gag.mp3 + gag.json.
Sections (from split_sentences.py) are cut in the middle of measured silence, separated by `gap` seconds of
silence; inside a section the take plays continuously. The whole take is sped up with atempo (pitch kept).
Writes out.json: [{"n", "section", "text", "t0", "t1", "chars"}] on the FINAL timeline (seconds), gag as last.
"""
import json, subprocess, sys
import numpy as np

d, out_mp3, out_json = sys.argv[1:4]
tempo = float(sys.argv[4]) if len(sys.argv) > 4 else 1.1
gap = float(sys.argv[5]) if len(sys.argv) > 5 else 0.7
gag_gap = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
gag_db = float(sys.argv[7]) if len(sys.argv) > 7 else 0.0
SR = 44100

def load(path, t):
    pcm = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-af', f'atempo={t}', '-ac', '1', '-ar', str(SR),
                          '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(pcm, dtype=np.float32).copy()

def fade(x, n=int(0.012 * SR)):
    n = min(n, len(x) // 2)
    r = np.linspace(0, 1, n, dtype=np.float32)
    x[:n] *= r; x[-n:] *= r[::-1]
    return x

take = load(f'{d}/take.mp3', tempo)
sents = json.load(open(f'{d}/sentences.json'))
cuts = json.load(open(f'{d}/cuts.json'))
secs = {}
for s in sents:
    secs.setdefault(s['section'], []).append(s)

pieces, meta, t = [], [], 0.0
order = sorted(secs)
for k, sec in enumerate(order):
    ss = secs[sec]
    a = 0.0 if k == 0 else cuts[f"{ss[0]['n'] - 1}-{ss[0]['n']}"]['start']
    b = len(take) / SR * tempo if k == len(order) - 1 else cuts[f"{ss[-1]['n']}-{ss[-1]['n'] + 1}"]['end']
    a, b = a / tempo, b / tempo
    if k:
        pieces.append(np.zeros(int(gap * SR), np.float32)); t += gap
    seg = fade(take[int(a * SR):int(b * SR)].copy())
    for s in ss:
        meta.append({'n': s['n'], 'section': sec, 'text': s['text'], 't0': round(t + s['t0'] / tempo - a, 3),
                     't1': round(t + s['t1'] / tempo - a, 3), 'chars': [round(c / tempo, 3) for c in s['chars']]})
    pieces.append(seg); t += len(seg) / SR

try:
    gj = json.load(open(f'{d}/gag.json'))
    g = load(f'{d}/gag.mp3', tempo) * np.float32(10 ** (gag_db / 20))
    al = gj['alignment']
    pieces.append(np.zeros(int(gag_gap * SR), np.float32)); t += gag_gap
    t0 = al['character_start_times_seconds'][0] / tempo
    meta.append({'n': len(sents) + 1, 'section': order[-1] + 1, 'text': ''.join(al['characters']).strip(),
                 't0': round(t + t0, 3), 't1': round(t + al['character_end_times_seconds'][-1] / tempo, 3),
                 'chars': [round(c / tempo - t0, 3) for c in al['character_start_times_seconds']], 'gag': True})
    pieces.append(fade(g)); t += len(g) / SR
except FileNotFoundError:
    pass

pieces.append(np.zeros(int(0.5 * SR), np.float32))
y = np.concatenate(pieces)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                '-b:a', '192k', out_mp3], input=y.tobytes(), check=True)
json.dump(meta, open(out_json, 'w'), ensure_ascii=False, indent=1)
print(f'{out_mp3}: {len(y) / SR:.2f}s, {len(meta)} lines')
