---
name: feature-demo-video
description: >-
  Makes a short product demo video of one feature with Remotion (React → MP4), in the product's own visual style,
  from real screens and real data of the running app, with captions and an optional voice-over (ElevenLabs).
  Covers the story (the user's world, "until now", rules explained, live interactions, edge states, the other
  side's view, mirrored ending, optional sign-off gag), capturing screens with Playwright, building scenes (camera
  zooms, callout pills, step badges, UI-card micro-stories, illustrated scenes, data-driven animated charts), a
  one-take ElevenLabs voice-over cut by the waveform and levelled in loudness, and draft-render QA. Use whenever the
  user asks to record, film, make or polish a demo video, feature video, walkthrough, promo or explainer of an app
  feature, mentions Remotion or a voice-over for a product video, or says "зніми/зроби демо-відео", "відос про
  фічу", "озвучка", even if they do not name the skill.
---

# Feature demo video

A demo video sells **behaviour**, not screens. Every beat says one rule of the feature in one sentence, on a real
screen, with the element that proves it in focus. The video looks like the product, not like a "tech" video.

## Hard rules

1. **No development details on screen or in words.** No branch names, localhost URLs, routes, endpoints, status
   codes, test counts. The feature is simply part of the product. The browser chrome shows a neutral title
   ("AdExchange · Finance"), not a URL.
2. **The product's own style.** Take colours, font and radii from the product's tokens (e.g.
   `ui/src/design/tokens.css` and its bundled fonts), not from a generic palette or a dark "tech" template. Light
   ground, white cards, ink text, one colour per persona/side. Avoid large dark areas.
3. **Real screens, real data.** Screenshots and values come from the running app (local stack or Storybook for
   edge states). Never invent numbers; draw vector charts only from captured values.
4. **One beat = one sentence = 3–4 s.** Captions (and the voice) describe the rule ("Each cell is an average per
   day"), not the widget ("Here is the heatmap").
5. **Ask before publishing or sharing** the video anywhere; files stay local by default.
6. **Never generate voice without explicit consent.** Voice clips spend paid credits. First agree the story, then
   the narration text, then the voice; generate only after the person says to record, and only the lines they
   approved. Re-recording one line also needs a yes.
7. **A story, not a feature list.** The video follows people with a problem: what they could not do before, the
   question each persona brings, how the feature answers it, what they decide next. Every screen is a step in
   that story; a rule or detail that does not move the story is cut.
8. **Something moves every ~2 seconds.** A long sentence on a still screen feels dead. While the voice talks, the
   cursor goes to what is being named, rows light up, the camera drifts and pills appear on the word that names
   them. With voice, sync these to word timings (ElevenLabs `text-to-speech convert_with_timestamps`).
9. **Pauses and tone are part of the edit.** Record the whole narration as **one take** on an expressive model
   (`eleven_v4`, or `eleven_v3` with tags like `[excited]`, `[calm]`): the model then keeps natural pauses and
   intonation between sentences. Between sections add ~0.7 s of silence and change the screen; mark stress where
   a model gets it wrong (воро́нка).
10. **No chapter cards when the voice already names the section.** "Now we log in as a buyer" plus a full-screen
   "02 Buyer" card says it twice and stalls the video. Keep a small step badge in the corner instead.
11. **Approve new visuals as stills before animating.** For any scene you draw rather than capture (problem
   infographic, closing gag), render 3–5 storyboard frames (Remotion `<Still>`), show them and get a yes; only then
   animate. Drawn scenes are either product-style UI cards (chat, spreadsheet, email windows with real numbers)
   or a rich flat vector illustration with layered motion. Never crude stick figures or plain boxes with arrows.
12. **Target length ~2 minutes.** Longer loses viewers; cut whole sentences (and their scenes) rather than
   rushing the voice.
13. **One voice level for the whole video.** Every piece of voice (the main take, any re-recorded or added line)
   must play at the same loudness: within ±1 dB integrated LUFS of the main take. Measure before splicing and
   check the final MP4; a line that jumps louder or quieter is a defect, even if everything else is right.

## Workflow

### 1. Find what to show (read, don't guess)
- Read the feature's spec: problem statement, user stories and every acceptance criterion. List the **rules**
  (formulas, defaults, who sees what), the **personas**, the **interactions** (filters, toggles, links, keyboard,
  "show as table"), and the **states** (empty, partial period, loss, error).
- Open the running app as each persona and click through; note which data makes each rule visible (a clear peak,
  a company on both sides, a loss).

### 2. Story first, then storyboard and narration
1. **Story (agree it before anything else).** From the spec's problem and user stories: who suffers today and
   how; the promise in one line; for each persona one real question, the screen that answers it with real
   numbers, and the decision they can now make; a closing line that ties the personas together. Write it as a
   short story a person can retell, with transitions between personas ("Now the same screen through the
   buyer's eyes"). Show it to the person and iterate. Say "every persona / each user type", not "three people":
   personas are roles, not individuals.
   - **The problem is told without the app.** Use an animated micro-story of the old way in UI cards: a question
     arrives in chat → someone builds a spreadsheet by hand (formula typing, cursor selecting the answer cell) →
     it goes out by email (Send pressed, the card flies off) → "2 days later" → the next question arrives and
     the loop restarts. Each step lands on the word that names it.
   - **Optional sign-off gag (3–5 s).** A short light joke after the last line that closes the opening problem
     (e.g. the person who used to do it by hand now uses the tool only for something pleasant). Offer 3–4
     options, let the person pick or rewrite, keep it to one sentence, record it separately (see Voice).
2. **Storyboard.** Only then map the story onto scenes using [references/patterns.md](references/patterns.md);
   cut any scene the story does not need.
3. **Narration.** Spoken, connected language: a guide who walks the viewer through ("we", "you"), linking
   sentences, causes and consequences; not a list of captions read aloud. Template:
   [references/storyboard-template.md](references/storyboard-template.md). Approve the text before any voice.

### 3. Capture
Adapt [examples/traffic-charts/capture.mjs](examples/traffic-charts/capture.mjs) (Playwright, `deviceScaleFactor: 2`):
full-page shots per persona plus **element boxes in page coordinates**, hover/focus frames with each target's
position, state switches (before/after), and raw values for charts you will redraw. Traps are listed in
[references/pitfalls.md](references/pitfalls.md) — read it before capturing.

### 4. Build in Remotion
- Project: `remotion@4`, `@remotion/cli`, `react@19`; `src/index.ts` → `Root.tsx` (one `Composition`, 1920×1080,
  30 fps; plus `<Still>`s for storyboard frames) → the video component. Without voice: a `SEGMENTS` list
  `{dur, el, caption, tone}`. With voice: `SECTIONS` (sentences of the take, with a pause or nothing before each)
  build the timeline, and `SCENES` (`{lines, captions, el: ({at}) => …}`) run from their first sentence to the
  next scene; `at(n, word)` places every move on a spoken word.
- Start from [templates/kit.tsx](templates/kit.tsx): tokens and persona tones, `FontLoader` (FontFace +
  `delayRender`), light `Background`, `BrowserWindow`, camera (`focus`/`overview`/`camAt`/`project`), `Pill`,
  `Caption`, `StepBadge`, `Cursor`, `Fade`, `HeatGrid`/`morphColor` for data-driven grids. Replace the tokens with
  the target product's.
- Scene recipes (camera shot, hover with cursor, keyboard walk, toggle, swap, drill-down, chapter card, morph
  finale): [references/scenes.md](references/scenes.md). Full worked example:
  [examples/traffic-charts/TrafficDemo.tsx](examples/traffic-charts/TrafficDemo.tsx). UI-card scenes (chat, spreadsheet,
  email, the old-process micro-story, the beach sign-off) and storyboard stills:
  [examples/traffic-charts/UiCardScenes.tsx](examples/traffic-charts/UiCardScenes.tsx).

### 5. Voice (optional)
**Setup and choice**
- Once per machine (global, keychain): the person types `! npx -y @elevenlabs/cli@latest auth login` and approves
  in their own browser. Not `onboard init`: it writes a key into the current folder's `.env`. Never handle the key
  in chat or files.
- Voices: `elevenlabs voices search --page-size 100 --format json` (pipe with `2>/dev/null`); for a language,
  filter by `verified_languages`/description and download each `preview_url` for free listening. The person picks.
  Models with good Ukrainian: `eleven_v4` (most natural), `eleven_v3` (emotion tags), `eleven_multilingual_v2`.
- Preview samples overstate speed (3.1 words/s in a preview, ~2.2 in real narration). Estimate length from
  ~2.2 words/s.

**Text**
- Write the narration in the person's language (subtitles may stay in English); run it through a language editor
  skill if one exists (e.g. `ukrainian-humanizer`). Get the text approved before generating: audio costs credits.
- In the audio text only, spell out numbers and times ("о двадцять другій") and mark stress (воро́нка); keep
  digits in the script and captions.

**Record one take**
- Generate the whole approved text in one `text-to-speech convert_with_timestamps --model-id eleven_v4
  --language-code <lang> --format json` call: `audio_base64` + character `alignment`. One take keeps natural pauses
  and intonation; per-sentence clips sound glued.
- Split the alignment into sentences (`t0`, `t1`, char starts relative to `t0`) into `src/vo.json`. Place
  sentences on the timeline (`SECTIONS`); `wordAt(n, word)` gives the frame where a word is spoken.

**Edit without new credits**
- **Cut by the waveform, not the timestamps.** Alignment is off by 30–90 ms and the next sentence often starts
  before its `t0`, so cutting at `t1 + tail` or at the midpoint leaks the first letter of the next sentence.
  Decode the take (ffmpeg → 16 kHz mono PCM), compute a 20 ms RMS envelope, find the longest quiet stretch
  (RMS < ~0.004) between each pair of sentences and cut in its middle; 1–2 frame volume fades at the edges.
  Script: [examples/traffic-charts/find_cuts.py](examples/traffic-charts/find_cuts.py).
- **Speed:** `ffmpeg -af atempo=1.2` on the whole take keeps pitch; divide every timestamp by the same factor.
- **Length:** drop whole sentences from the take and their scenes; list the dropped sentences for the person so
  any can come back. Sentences that were neighbours in the take keep their natural gap; others get ~0.3 s.
- **Pauses:** ~0.7 s and a screen change between sections; none before a sign-off line that follows the finale.

**Add or re-do one line**
- Record only that line, same voice, with `--previous-text` set to the line before it (v4) so the intonation
  continues; for a specific emotion use `eleven_v3` with a tag (`[excited]`). Offer two variants, apply the same
  `atempo`, splice it in; the rest of the take stays.
- **Level it (hard rule 13).** Each TTS request comes out at its own level (a re-recorded line was 12 dB louder).
  Measure integrated loudness of the neighbouring sentences and of the new line with
  `ffmpeg -i x.mp3 -af ebur128 -f null -` and apply `volume=<difference>dB`, at most ~1 dB extra for an excited line.

**Licence**
- Remotion is free for individuals and companies up to 3 people; larger companies need a company licence. Say so
  when the video is for work.

### 6. QA, then final render
1. Draft: `npx remotion render src/index.ts <Comp> out/draft.mp4 --scale=0.5`.
2. Grab 10–12 frames at key moments into one contact sheet (`ffmpeg … tile=4x3` or `xstack`) and **look at it**:
   pills covering text, cut-off labels, stale hover readouts, dark frames, captions overlapping the window,
   tags overlapping titles, content crowded at the top with an empty bottom half, empty first seconds of a scene.
   With voice, also check sound: loudness at every audio cut (~0, no leaked letters) and the voice level across
   the video. Measure integrated LUFS of each section of the final MP4 (`ffmpeg -ss <a> -t <len> -i out.mp4 -af
   ebur128 -f null -`); all within ±1 dB of each other, otherwise level the odd piece and render again.
3. Fix, re-capture if a screenshot is wrong, repeat.
4. Final: `--crf=18`, check duration with `ffprobe`, open it for the person.

## Deliverables
The MP4, the Remotion project (so it can be re-rendered), `narration.md`, and a short summary: duration, scene
list with timestamps, what is real vs drawn, and any product bugs noticed while filming (reported, not fixed).

## In this repository (DevDigest)
- The video project lives in `demo-video/` (own `package.json`, npm). First video: Eval Pipeline
  (`demo-video/story.md`, `narration.md`, `capture/capture.mjs`, `src/EvalDemo.tsx`). Reuse it as the starting point.
- **Theme: dark.** DevDigest is a dark product; this overrides hard rule 2's "light ground". Tokens come from
  `client/src/vendor/ui/styles.css` (`[data-theme="dark"]`) and are already in `demo-video/src/kit.tsx`. Captures set
  `localStorage['dd-theme'] = 'dark'` before load. Inter is not installed here, so the app renders in Noto Sans; the
  kit uses the same stack so drawn text matches the screenshots.
- **Data:** capture from the running dev stack (`./scripts/dev.sh`, web :3000). Capture is read-only: open dialogs,
  never save a case, start a run, or press Promote/Accept. Real eval runs cost model money.
- **Voice:** ElevenLabs free tier (10 000 credits/month, 1 credit per character on `eleven_v4`; a 2-minute
  Ukrainian take is ~1 500). Voice used: Evgeniy Shevchenko – Vibrant & Rich (`Ntd0iVwICtUtA6Fvx27M`, native
  Ukrainian, in My Voices). Free fallback for timing drafts: `edge-tts` (uk-UA Ostap/Polina).
- **Audio pipeline** (numpy via `uv run --no-project --with numpy python -I …`, scripts in `demo-video/scripts/`):
  `split_sentences.py` (alignment → sentences/sections) → `find_cuts.py` → `assemble_vo.py` (atempo, section gaps,
  sign-off line levelled with a dB gain) → one `public/vo.mp3` + `src/vo.json` on the final timeline. The
  composition plays that single track; scenes start at their first sentence's `t0`.

- **Who does what.** Story, narration text and voice stay in the main session: each needs the person's yes. Once
  all three are approved, capture → scenes → draft render → contact sheet can go to one subagent with the approved
  files as its brief; it returns the draft path and the problems it saw, and the main session shows the person.
  (Retro of the first video: one context did everything and peaked at 309k tokens.)
- **Keep the context small.** Read the 70 KB `examples/traffic-charts/TrafficDemo.tsx` with `grep -n` and `sed -n`
  around what you need, never whole. Look at screenshots downscaled (`ffmpeg -vf scale=960:-1`) or as a contact
  sheet, not at full size. Pipe npm, Remotion and ffmpeg output through `tail`/`grep`.
- **Element boxes come from `public/shots/meta.json`**, not from eyeballing screenshots. `capture.mjs` has
  `boxIn` (a match inside a dialog; the page behind can hold a button with the same label), `boxAround` (the card
  around a button) and `largestSvg` (the trend chart); add a selector there rather than measuring by eye.
