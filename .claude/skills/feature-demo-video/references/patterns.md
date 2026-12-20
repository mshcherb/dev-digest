# Storytelling and demonstration patterns

Collected from studying product videos made with Remotion and from building the Traffic charts video. Use them as a menu; a 60–100 s video uses most.

## The arc

| # | Beat | What it does | Example |
|---|---|---|---|
| 1 | **The user's world** | Open on the outcome, not the tool: where the result lives. | The financial report: money by company and month. |
| 2 | **Until now** | The old way as an animated micro-story in UI cards, not app screenshots: question in chat → spreadsheet built by hand → email sent → "2 days later" → next question. Lead with the open questions ("Why this much?", "Where is traffic lost?") over the one number the old report did answer. | "Each time the account manager exported Excel and emailed the reports." |
| 3 | **Title card** | Product name + one-line promise. Mirrored at the end. | "Traffic charts · One feature for every persona. Each sees only its own traffic." |
| 4 | **Chapter per persona / step** | Without voice: numbered card in the persona's colour. With voice that names the persona: no card, a short pause, a screen change and the step badge. | "02 Buyer · Their own spend, in their cabinet" |
| 5 | **Rules, one per beat** | Each caption states behaviour. | "A week that crosses into the next month shows in both months." / "Every rate is weighted, never an average of days." |
| 6 | **"Why" panel** | A drawn explainer card next to the UI: the rule behind what you see, with animated bars or numbers. | "How this cell is counted: $2,990 ÷ 13 Thursdays = $230/day" |
| 7 | **Live interaction** | Real clicks, typing (with a typo that still matches), dropdowns opening, toggles, "Show as table". | Typing "kinetc" → "Matches despite the typo". |
| 8 | **Edge states as features** | Empty, no match, partial period, loss, failure + recovery. | "No data for this period → widen the period." / "The current month is incomplete." |
| 9 | **The other side's view** | Same object seen by another role, read-only or with less data; best as a split screen. | Exchange sees margin, the buyer does not. |
| 10 | **Finale** | One visual that sums up the idea (e.g. one chart morphing through each persona's data). | "One chart. Three scopes." |
| 11 | **Mirrored ending** | The title card again with "Now in <product · area>". | "Traffic charts · Now in AdExchange · Finance" |
| 12 | **Sign-off gag (optional)** | "Thanks for watching" + one light joke that closes the opening problem, with a lively payoff illustration. | The same spreadsheet becomes `holiday_budget.xlsx`, then a beach opens behind it (waves, boats, swaying palms), "Out of office". |

## Demonstration techniques

- **Deep zoom with spotlight.** The active element fills half the frame (2–3×); the rest is softly dimmed. In a
  light style dim with a white/ground veil, not black.
- **Callout pills.** A ring on the exact UI point, a short line, a pill of 2–4 words describing behaviour:
  "Exact match first", "Inherited from the week", "Only this file runs again", "Listed twice: buyer and seller".
  Numbers belong in pills only when the number is the point ("Peak · Fri 22:00 · $230/day").
- **Step badge.** Top-left: coloured number + section name + context ("2 · Buyer · Kinetic Video Ads").
- **Cursor with intent.** The cursor travels (eased) to the target, presses (scale 0.9), the state changes on
  release. No aimless wandering.
- **Before/after in place.** Crossfade two captures of the same view (measure toggle, side switch, sorted vs
  ranked list) with the camera still, so only the change moves.
- **Keyboard proof.** Keycaps row above the element, the pressed key lights up, the focus ring and live readout
  move — accessibility as a feature.
- **Data-driven drawing.** Redraw small charts as vectors from captured values (grid building in a wave, colour
  sweeping between personas, morphing between datasets). This is where Remotion beats screen recording.
- **UI-card storytelling.** For things outside the product (the old process, a gag) build small windows in the
  product's style (chat message, spreadsheet with a formula bar, email composer) and animate them: spring in, type
  text letter by letter, cursor selects a cell or presses Send, cards slide back and dim when the next one comes.
  Use real numbers from the data. Scale the stage (~1.3×) and centre it vertically so the frame is not top-heavy.
- **Illustrated payoff.** When a scene needs a picture (a holiday, a team, a place), draw a full flat-vector scene
  in layers, each moving a little: waves shifting, boats bobbing and drifting, palm leaves swaying, birds
  flapping, the sun rising; reveal it with a circular wipe on the word that names it.
- **Persona colour system.** One colour per role used everywhere for that role: chapter band, pill tint, ring,
  caption accent, badge number.

## Copy rules

- One sentence per beat, ≤ 15 words, present tense, concrete ("Friday 22:00 is the peak"), no marketing fluff.
- Name UI elements exactly as on screen (English UI → English labels in pills, even in a Ukrainian voice-over).
- Never mention how it is built (branches, APIs, status codes); say what the person can and cannot see.
