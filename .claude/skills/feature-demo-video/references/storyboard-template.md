# Storyboard / narration template

Copy into the video folder as `narration.md`. One block per beat. Times are starts; durations follow the voice
clip when there is one.

```markdown
# <Feature> — demo video

Length target: 60–100 s · 1920×1080 · Voice: <language>, <voice name> · UI labels stay as on screen.

## 1 · 0:00 · World            [persona: —]
On screen: <the outcome where the user lives>
Says: <one sentence, ≤ 15 words>

## 2 · 0:04 · Until now
On screen: <old artefacts floating over the frame>
Says: Until now, <how it was done>.

## 3 · 0:08 · Title
On screen: title card · <name> · <promise>

## 4 · 0:13 · Chapter 01 <Persona>
## 5 · … · <Rule>              [pill: "<2–4 words>"] [why-panel: <formula or ranking>]
## … · <Live interaction>       [cursor: <target>] [state change: <before → after>]
## … · <Edge state>             [state: empty | partial | loss | error → recovery]
## … · <Other side's view>      [split: <role A> vs <role B>, highlight what B does not see]
## … · Finale                   [one visual that sums it up]
## … · Ending                   On screen: <name> · Now in <product · area>
```

Checklist before building:
- [ ] Every rule comes from the spec or the running app, with the data that shows it.
- [ ] No branch, URL, route, endpoint or status code anywhere.
- [ ] Each persona has a colour and a chapter.
- [ ] At least one live interaction, one edge state and one other-side view.
