"""Split an ElevenLabs convert_with_timestamps answer into sentences.

Usage: python3 split_sentences.py take.json sentences.json
Writes [{"n", "section", "t0", "t1", "text", "chars": [char start times relative to t0]}].
A sentence ends at . ! ? followed by whitespace or the end; a newline also starts a new section.
"""
import json, sys

src, out = sys.argv[1:3]
a = json.load(open(src))['alignment']
ch, st, en = a['characters'], a['character_start_times_seconds'], a['character_end_times_seconds']
sents, cur, section, n = [], [], 0, 0

def flush():
    global n
    idx = [i for i in cur if not ch[i].isspace()]
    if not idx:
        return
    n += 1
    t0 = st[idx[0]]
    text = ''.join(ch[i] for i in cur).strip()
    first = cur.index(idx[0])
    sents.append({'n': n, 'section': section, 't0': round(t0, 3), 't1': round(en[idx[-1]], 3), 'text': text,
                  'chars': [round(st[i] - t0, 3) for i in cur[first:]]})

for i, c in enumerate(ch):
    if c == '\n':
        flush(); cur = []; section += 1
        continue
    cur.append(i)
    nxt = ch[i + 1] if i + 1 < len(ch) else ' '
    if c in '.!?' and nxt.isspace():
        flush(); cur = []
flush()
json.dump(sents, open(out, 'w'), ensure_ascii=False, indent=1)
for s in sents:
    print(s['n'], s['section'], s['t0'], s['t1'], s['text'][:60])
