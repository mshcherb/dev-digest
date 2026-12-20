# demo-video

Product demo videos of DevDigest features, built with Remotion (React → MP4) from real screenshots of the running
studio and a Ukrainian ElevenLabs voice-over. Made with the `feature-demo-video` skill
(`.claude/skills/feature-demo-video/SKILL.md`), which holds the workflow and rules.

Current video: **Eval Pipeline** (1:52, 1920×1080).

| Path | What |
|---|---|
| `story.md`, `narration.md` | Approved story and narration text |
| `capture/capture.mjs` | Playwright capture (dark theme, read-only) → `public/shots/*.png` + `meta.json` |
| `audio/` | Voice text, the raw take (`take.mp3`, `gag.mp3`), sentences, cuts, assembled `vo.mp3` |
| `scripts/` | `split_sentences.py`, `find_cuts.py`, `assemble_vo.py` (Python + numpy, ffmpeg) |
| `src/` | `kit.tsx` (DevDigest dark tokens), `scenes.tsx`, `EvalDemo.tsx` (timeline from `vo.json`), `Root.tsx` |

## Commands (from `demo-video/`)

```bash
npm install
node capture/capture.mjs        # needs the dev stack on :3000 and ~/.agent-browser Chromium
npm run studio                  # preview in Remotion Studio
npm run draft                   # half-scale draft → out/draft.mp4
npm run render                  # final → out/eval-pipeline-demo.mp4
```

Rebuild the voice track without new credits (after changing tempo or pauses):

```bash
uv run --no-project --with numpy python -I scripts/assemble_vo.py audio audio/vo.mp3 audio/vo.json 1.1 0.7 1.0 -1.3
ffmpeg -y -i audio/vo.mp3 -af "volume=8dB,alimiter=limit=0.89:level=false" -b:a 192k public/vo.mp3 && cp audio/vo.json src/vo.json
```

New voice clips spend ElevenLabs credits: generate only text the person approved. Remotion is free for individuals
and companies up to 3 people.
