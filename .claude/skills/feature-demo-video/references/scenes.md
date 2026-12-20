# Scene recipes (Remotion)

All recipes use [../templates/kit.tsx](../templates/kit.tsx). Worked code for each is in
[../examples/traffic-charts/TrafficDemo.tsx](../examples/traffic-charts/TrafficDemo.tsx).

## Timeline
```tsx
type Seg = { dur: number; el: React.ReactNode; caption?: string; tone?: PersonaId; cut?: boolean };
// Sequence per segment; ToneProvider carries the persona colour; Fade 8 frames in/out,
// 1 frame around chapter cards (cut: true) so the wipe stays crisp.
```
Durations at 30 fps: title 150, chapter 44, camera shot 80–110, hover/keyboard 120–160, finale 200, outro 110.

## Camera shot over a full-page screenshot (`PageShot`)
- Keys: `overview(y, pageH)` → `focus(box, pageH, {max})` over 35–70 frames; scale interpolates in log space.
- Pills take page coordinates and are projected with `project(cam, x, y)` every frame, so they ride the zoom.
- Options: `click {px, py, at}` (cursor travels 26 frames, presses at `at`), `swap {file, at}` (crossfade to a
  second capture with the same camera: toggles, side switches).

## Hover with cursor (`HeatHover`)
Card screenshot scaled to ~1480 px wide. Hover frames captured per target with the target centre relative to the
card. Cursor arrives at frame `22 + i·30`; the matching frame becomes visible 2 frames before arrival. Pills for
the weakest (fades out) and the peak (stays).

## Keyboard walk (`KeyboardNav`)
Focus frames captured after `element.focus()` and arrow presses; a keycap row above the card lights the pressed
key for 12 frames; a final pill names the focused cell.

## Toggle (`MeasureToggle`)
Draw the segmented control yourself above the card (knob slides), crossfade plain → switched capture on click.

## Drill-down (`Drill`)
Two overlapping Sequences: the source screen with a click on the link (0–72), then the destination screen fading in
from frame 64 with its own camera move.

## Chapter card
Ground background; a band in the persona colour wipes in from the left (`clipPath: inset`) in 12 frames, holds,
wipes out to the right; wide type title in white. Two roles: hard diagonal split; the hub role (exchange): smooth
gradient between the two role colours through a vivid mid stop from the product palette.

## Data-driven title and finale
`HeatGrid` from captured values (`norm()` per dataset). Title: cells reveal in a diagonal wave
(`delay = (hour + day) · 1.1 frames`), then the colour sweeps across roles. Finale: per-cell wave
`delay = hour · 0.7 + day · 0.6` morphs dataset and ramp (`morphColor`) from role to role while a role pill
crossfades above.

## Fonts
Copy the product's woff2 files to `public/fonts/`; `FontLoader` registers them with FontFace and holds the render
with `delayRender` until loaded. Use `fontStretch: '125%'` for wide headings when the font has a width axis.
