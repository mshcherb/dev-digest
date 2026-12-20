// Eval Pipeline demo: one Ukrainian voice take (public/vo.mp3, timings in vo.json) drives every scene and move.
import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { Caption, Fade, focus, overview, T, ToneId } from './kit';
import { OldWay, PageShot, SignOff, TitleCard } from './scenes';
import voJson from './vo.json';

type Sent = { n: number; section: number; text: string; t0: number; t1: number; chars: number[] };
const VO = voJson as Sent[];
export const FPS = 30;
const OFFSET = 15; // half a second of picture before the first word
const LEAD = 8;
const S = (n: number) => VO.find((v) => v.n === n)!;
const f0 = (n: number) => OFFSET + Math.round(S(n).t0 * FPS);
const f1 = (n: number) => OFFSET + Math.round(S(n).t1 * FPS);
// Absolute frame where `word` is spoken in sentence n.
const word = (n: number, w: string) => {
  const s = S(n);
  const i = s.text.indexOf(w);
  if (i < 0) throw new Error(`"${w}" not in sentence ${n}`);
  return OFFSET + Math.round((s.t0 + (s.chars[i] ?? 0)) * FPS);
};
export const TOTAL = f1(VO[VO.length - 1].n) + 50;

// Page boxes (1440-wide page coordinates, from capture/capture.mjs screenshots).
const H = { evals: 2206, pr: 1100, agent: 1413, cmp: 900, dash: 1565 };
const EV = {
  agents: { x: 274, y: 140, w: 262, h: 570 }, gr: { x: 274, y: 147, w: 260, h: 105 },
  tiles: { x: 568, y: 210, w: 848, h: 160 }, recall: { x: 568, y: 210, w: 205, h: 160 }, precision: { x: 783, y: 210, w: 205, h: 160 },
  grounding: { x: 997, y: 210, w: 205, h: 160 }, list: { x: 568, y: 420, w: 848, h: 810 },
  rowPass: { x: 568, y: 524, w: 848, h: 56 }, rowFail: { x: 568, y: 461, w: 848, h: 56 }, rowErr: { x: 568, y: 919, w: 848, h: 56 }, rowErr2: { x: 568, y: 712, w: 848, h: 56 },
};
const PRB = { card: { x: 360, y: 262, w: 982, h: 343 }, diff: { x: 225, y: 480, w: 483, h: 480 }, exp: { x: 732, y: 274, w: 483, h: 173 }, name: { x: 225, y: 255, w: 483, h: 120 } };
const AG = { tiles: { x: 296, y: 218, w: 949, h: 142 }, trend: { x: 296, y: 411, w: 949, h: 374 } };
const CM = { recall: { x: 296, y: 218, w: 204, h: 142 }, added: { x: 305, y: 683, w: 840, h: 68 }, dialog: { x: 270, y: 62, w: 900, h: 776 } };
const DB = { agents: { x: 296, y: 185, w: 1111, h: 392 }, gr: { x: 296, y: 266, w: 1111, h: 72 } };

type Ctx = { at: (n: number, w: string) => number; L: (n: number) => number };
type Scene = { lines: number[]; captions: string[]; tone?: ToneId; el: (c: Ctx) => React.ReactNode };

const SCENES: Scene[] = [
  {
    lines: [1, 2],
    captions: ['In DevDigest, agents review pull requests.', 'Each has its prompt, model and skills, and we keep tuning them.'],
    el: ({ at }) => (
      <PageShot file="evals-tab.png" keys={[{ f: 0, cam: overview(0, H.evals) }, { f: at(1, 'агенти'), cam: focus(EV.agents, H.evals, { max: 1.6 }) }]}
        rings={[{ at: at(1, 'агенти') + 6, box: EV.gr, until: at(2, 'модель') - 4 }]}
        pills={[
          { at: at(2, 'модель'), px: 360, py: 228, text: 'Model', dx: 150, dy: -70, until: at(2, 'скіли') + 30 },
          { at: at(2, 'скіли'), px: 485, py: 228, text: '4 skills', dx: 140, dy: 40 },
          { at: at(2, 'підкручуємо'), px: 400, py: 190, text: 'Tuned all the time', dx: 200, dy: -90 },
        ]} />
    ),
  },
  {
    lines: [3, 4], tone: 'warn',
    captions: ['Until now: change a line, run a review, read it, and decide it looks better.', 'A week later the agent misses a bug it used to catch, and nobody knows which change broke it.'],
    el: ({ at }) => <OldWay editAt={at(3, 'змінив')} runAt={at(3, 'запустив')} thinkAt={at(3, 'наче')} weekAt={at(4, 'тиждень')} silentAt={at(4, 'мовчить')} askAt={at(4, 'ніхто')} />,
  },
  { lines: [5], captions: ['Now DevDigest has an Eval Pipeline.'], el: () => <TitleCard sub="Every agent change, measured." /> },
  {
    lines: [6, 7, 8],
    captions: ['It starts from real findings.', 'An accepted finding becomes a “must find” case in one click; a dismissed one, a “must not flag” case.', 'The diff is frozen, so the case no longer depends on the PR.'],
    el: ({ at }) => {
      const click = at(7, 'кліком');
      return (
        <PageShot file="pr-finding.png" badge={[1, 'Cases', 'from real findings']}
          keys={[{ f: 0, cam: overview(150, H.pr) }, { f: at(6, 'реальних'), cam: focus(PRB.card, H.pr, { max: 1.5 }) }]}
          swap={{ file: 'pr-preview.png', at: click + 10, keys: [{ f: click + 10, cam: focus({ x: 200, y: 70, w: 1040, h: 960 }, H.pr) }, { f: at(8, 'Дифф'), cam: focus({ x: 200, y: 230, w: 1040, h: 740 }, H.pr, { max: 1.4 }) }] }}
          rings={[{ at: at(6, 'реальних') + 10, box: { x: 410, y: 324, w: 160, h: 26 }, until: click - 6, tone: 'ok' }]}
          moves={[{ f: at(7, 'Прийняте'), px: 700, py: 520 }, { f: click, px: 633, py: 575, press: true }]}
          pills={[
            { at: at(6, 'реальних') + 10, px: 488, py: 337, text: 'Accepted finding', dx: 220, dy: -80, until: click - 4, tone: 'ok' },
            { at: at(7, 'знайти') - 6, px: 273, py: 336, text: 'Accepted → Must find', dx: 200, dy: -70, tone: 'ok', until: at(8, 'Дифф') - 4 },
            { at: at(7, 'відхилене'), px: 840, py: 360, text: 'Dismissed → Must not flag', dx: 120, dy: 140, tone: 'warn', until: at(8, 'Дифф') - 4 },
            { at: at(8, 'заморожується'), px: 460, py: 640, text: 'Diff frozen at creation', dx: 360, dy: 60 },
          ]} />
      );
    },
  },
  {
    lines: [9, 10],
    captions: ['Each agent builds its own regression set.', 'Here: twelve cases, and you can see which ones pass.'],
    el: ({ at }) => (
      <PageShot file="evals-tab.png" badge={[1, 'Cases', 'General Reviewer']}
        keys={[{ f: 0, cam: overview(380, H.evals) }, { f: at(10, 'дванадцять'), cam: focus({ x: 560, y: 410, w: 870, h: 430 }, H.evals, { max: 1.5 }) }]}
        rings={[{ at: at(10, 'проходить'), box: EV.rowPass, tone: 'ok' }, { at: at(10, 'проходить') + 8, box: EV.rowFail, tone: 'crit' }]}
        pills={[
          { at: at(9, 'власний'), px: 610, py: 437, text: 'Eval cases', dx: 80, dy: -70, until: at(10, 'дванадцять') },
          { at: at(10, 'дванадцять'), px: 708, py: 437, text: '4 of 12 passing', dx: 140, dy: -60 },
        ]} />
    ),
  },
  {
    lines: [11, 12, 13, 14, 15],
    captions: ['Start a run.', 'It takes a snapshot of the agent and the cases, and code scores it, not another model.', 'Recall: how many expected findings the agent found.', 'Precision: does it stay quiet where it should.', 'Grounding: are all its citations real.'],
    el: ({ at }) => (
      <PageShot file="evals-tab.png" badge={[2, 'Run', 'scored by code']}
        keys={[{ f: 0, cam: focus({ x: 560, y: 160, w: 870, h: 320 }, H.evals, { max: 1.5 }) }, { f: at(13, 'Рекол') - 8, cam: focus({ x: 560, y: 160, w: 870, h: 240 }, H.evals, { max: 1.7 }) }]}
        moves={[{ f: at(11, 'прогін'), px: 1360, py: 437, press: true }]}
        rings={[
          { at: at(13, 'Рекол'), box: EV.recall, until: at(14, 'Пресіжн') - 2 },
          { at: at(14, 'Пресіжн'), box: EV.precision, until: at(15, 'Граундінг') - 2 },
          { at: at(15, 'Граундінг'), box: EV.grounding, tone: 'ok' },
        ]}
        pills={[
          { at: at(12, 'знімок'), px: 1200, py: 437, text: 'Snapshot: prompt · model · cases', dx: -40, dy: 100, until: at(12, 'код') + 20 },
          { at: at(12, 'код'), px: 900, py: 437, text: 'Scored by code · no LLM judge', dx: -60, dy: 170, until: at(13, 'Рекол') - 4 },
          { at: at(13, 'Рекол'), px: 640, py: 262, text: 'Recall = found ÷ expected', dx: 40, dy: 190, until: at(14, 'Пресіжн') - 2 },
          { at: at(14, 'Пресіжн'), px: 855, py: 262, text: 'Quiet where it should be', dx: 40, dy: 190, until: at(15, 'Граундінг') - 2 },
          { at: at(15, 'Граундінг'), px: 1070, py: 262, text: 'Every citation is real', dx: -40, dy: 190, tone: 'ok' },
        ]} />
    ),
  },
  {
    lines: [16], tone: 'warn',
    captions: ['If the model does not answer, it is marked as an error, not as a weak agent.'],
    el: ({ at }) => (
      <PageShot file="evals-tab.png" badge={[2, 'Run', 'errors stay errors']} tone="warn"
        keys={[{ f: 0, cam: focus({ x: 560, y: 690, w: 870, h: 300 }, H.evals, { max: 1.5 }) }, { f: at(16, 'помилку'), cam: focus({ x: 560, y: 880, w: 870, h: 130 }, H.evals, { max: 1.7 }) }]}
        rings={[{ at: at(16, 'відповіла'), box: EV.rowErr, tone: 'warn' }]}
        pills={[{ at: at(16, 'помилку'), px: 720, py: 959, text: 'Error · not a fail', dx: 260, dy: 110, tone: 'warn' }]} />
    ),
  },
  {
    lines: [17, 18, 19, 20], tone: 'crit',
    captions: ['And here is why it matters.', 'On version 5, recall was 50%.', 'On version 6: zero.', 'The agent simply went silent.'],
    el: ({ at }) => (
      <PageShot file="eval-agent.png" badge={[3, 'Trend', 'regression caught']} tone="crit"
        keys={[{ f: 0, cam: overview(0, H.agent) }, { f: at(18, 'п\'ятій') - 4, cam: focus(AG.trend, H.agent, { max: 1.6 }) }]}
        pills={[
          { at: at(18, 'п\'ятій'), px: 651, py: 639, text: 'v5 · recall 50%', dx: -60, dy: -110, tone: 'accent' },
          { at: at(19, 'шостій'), px: 787, py: 754, text: 'v6 · recall 0%', dx: 120, dy: -40, tone: 'crit' },
        ]}
        rings={[{ at: at(20, 'замовк'), box: { x: 760, y: 730, w: 54, h: 48 }, tone: 'crit' }]} />
    ),
  },
  {
    lines: [21, 22],
    captions: ['Compare the two runs and the cause is right there: the prompt became “never report anything”.', 'Promote brings the working configuration back.'],
    el: ({ at }) => {
      const sw = at(22, 'Кнопка');
      return (
        <PageShot file="compare-end.png" badge={[3, 'Compare', 'v5 → v6']}
          keys={[{ f: 0, cam: focus(CM.dialog, H.cmp) }, { f: at(21, 'причину'), cam: focus({ x: 280, y: 200, w: 880, h: 560 }, H.cmp, { max: 1.5 }) }]}
          swap={{ file: 'compare-promote.png', at: sw, keys: [{ f: sw, cam: focus({ x: 270, y: 150, w: 900, h: 690 }, H.cmp, { max: 1.3 }) }] }}
          rings={[
            { at: at(21, 'Порівнюємо') + 12, box: CM.recall, tone: 'crit', until: at(21, 'промпт') },
            { at: at(21, 'замінили'), box: CM.added, tone: 'crit' },
            { at: at(22, 'Промоут'), box: { x: 1043, y: 788, w: 106, h: 34 }, tone: 'accent' },
          ]}
          moves={[{ f: at(22, 'повертає'), px: 1095, py: 805 }]}
          pills={[
            { at: at(21, 'Порівнюємо') + 12, px: 360, py: 270, text: 'Recall −50 pts', dx: 260, dy: 30, tone: 'crit', until: at(21, 'промпт') },
            { at: at(21, 'нічого'), px: 700, py: 690, text: '“never reports anything”', dx: 160, dy: -120, tone: 'crit' },
            { at: at(22, 'робочу'), px: 1043, py: 805, text: 'v10 · recall back to 40%', dx: -300, dy: -110, tone: 'ok' },
          ]} />
      );
    },
  },
  {
    lines: [23],
    captions: ['The dashboard shows every agent: last run, recall, precision and grounding.'],
    el: ({ at }) => (
      <PageShot file="dashboard.png" badge={[4, 'Dashboard', 'all agents']}
        keys={[{ f: 0, cam: overview(0, H.dash) }, { f: at(23, 'агенти'), cam: focus(DB.agents, H.dash, { max: 1.4 }) }]}
        rings={[{ at: at(23, 'прогін'), box: DB.gr }]}
        pills={[{ at: at(23, 'рекол'), px: 1290, py: 302, text: 'Recall · Precision · Grounding', dx: -80, dy: 150 }]} />
    ),
  },
  { lines: [24], captions: ['Now every agent change runs the same cases, and “better or worse” is a number, not a feeling.'], el: () => <TitleCard sub="Now in DevDigest · Skills Lab" ending /> },
  { lines: [25], tone: 'ok', captions: ['So instead of “looks better”: recall +25 points.'], el: ({ at }) => <SignOff strikeAt={at(25, 'замість')} numAt={at(25, 'плюс')} /> },
];

const PLAN = SCENES.map((sc, i) => {
  const start = i === 0 ? 0 : f0(sc.lines[0]) - LEAD;
  const end = i + 1 < SCENES.length ? f0(SCENES[i + 1].lines[0]) - LEAD : TOTAL;
  return { start, end };
});

export const EvalDemo: React.FC = () => (
  <AbsoluteFill style={{ background: T.ground }}>
    {SCENES.map((sc, i) => {
      const { start, end } = PLAN[i];
      const dur = end - start;
      const ctx: Ctx = { at: (n, w) => word(n, w) - start, L: (n) => f0(n) - start };
      return (
        <Sequence key={i} from={start} durationInFrames={dur}>
          <Fade dur={dur} inF={i === 0 ? 1 : 8} outF={i === SCENES.length - 1 ? 20 : 8}>
            {sc.el(ctx)}
            {sc.lines.map((n, k) => (
              <Caption key={n} tone={sc.tone} text={sc.captions[k]} from={f0(n) - start}
                to={Math.min(dur - 2, (k + 1 < sc.lines.length ? f0(sc.lines[k + 1]) : f1(n) + 14) - start)} />
            ))}
          </Fade>
        </Sequence>
      );
    })}
    <Sequence from={OFFSET} layout="none">
      <Audio src={staticFile('vo.mp3')} />
    </Sequence>
  </AbsoluteFill>
);
