import { ManualLoopUI, BeachUI } from './Concepts';
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import metaJson from './meta.json';
import meta2Json from './meta2.json';
import voJson from './vo4.json';
import cutsJson from './cuts12.json';
import {
  Background, Box, BrowserWindow, camAt, Caption, CARD_SHADOW, COLORS, Cursor, Fade, focus, FONT, FontLoader, HeatGrid, Key,
  morphColor, norm, overview, PageCam, PersonaId, Pill, project, rampColor, StepBadge, T, TONES, ToneProvider, useAppear, useTone, WIDE, PAGE_W, Cam,
} from './kit';

type Hover = { file: string; label: string; x: number; y: number };
type Meta = {
  url: string; page: { width: number; height: number }; boxes: Record<string, Box>; texts: Record<string, string>;
  hover: Hover[]; heatCard: { w: number; h: number }; cells: number[];
};
const META = metaJson as unknown as Record<PersonaId, Meta>;
const M2 = meta2Json as unknown as {
  report: { page: { height: number } };
  dropdown: { combo: Box; buyer: Box; seller: Box };
  tooltip: { icon: Box; tip: Box; text: string };
  funnel: string[][]; period: string; fridays: number;
  table: { button: { x: number; y: number }; card: { w: number; h: number }; tableCard: { w: number; h: number } };
  partial: { page: { height: number }; note: Box; noteText: string; funnel: Box };
  splitEx: { page: { height: number }; funnel: Box; margin: Box };
  splitCab: { page: { height: number }; traffic: Box; funnel: Box; note: Box };
};
type KeyFrame = { file: string; key: string | null; label: string; x: number; y: number };
const EXTRAS = (metaJson as unknown as { extras: {
  keys: { card: { w: number; h: number }; frames: KeyFrame[] };
  panel: { link: Box };
  drill: { page: { height: number }; heatmap: Box; title: string };
  both: { page: { height: number }; traffic: Box; heatmap: Box; toBuyer: Box };
} }).extras;

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const parseCell = (label: string) => {
  const m = label.match(/^(\w+), (\d\d):00–\d\d:00: (\S+) (.*) per day$/)!;
  return { day: DAYS.indexOf(m[1]), hour: Number(m[2]), value: m[3], what: m[4], short: `${m[1].slice(0, 3)} ${m[2]}:00 · ${m[3]} / day` };
};
// The grid is regular: fit x = a + hour·dx and y = b + day·dy from the captured cells.
function cellXY(meta: Meta, day: number, hour: number) {
  const pts = meta.hover.map((h) => ({ ...parseCell(h.label), x: h.x, y: h.y }));
  const fit = (ks: number[], vs: number[]) => {
    const n = ks.length, mk = ks.reduce((a, b) => a + b) / n, mv = vs.reduce((a, b) => a + b) / n;
    const slope = ks.reduce((s, k, i) => s + (k - mk) * (vs[i] - mv), 0) / ks.reduce((s, k) => s + (k - mk) ** 2, 0);
    return (k: number) => mv + slope * (k - mk);
  };
  return { x: fit(pts.map((p) => p.hour), pts.map((p) => p.x))(hour), y: fit(pts.map((p) => p.day), pts.map((p) => p.y))(day) };
}

// ---------- Scenes ----------

const Intro: React.FC<{ ending?: boolean; chipAt?: number[] }> = ({ ending, chipAt }) => {
  const frame = useCurrentFrame();
  const t = useAppear(2, 22);
  const cells = norm(META.exchange.cells);
  const personas: PersonaId[] = ['exchange', 'buyer', 'seller'];
  const what: Record<PersonaId, string> = { exchange: 'the whole market', buyer: 'its own spend', seller: 'its own revenue' };
  // The grid builds in a diagonal wave, then its colour sweeps exchange → buyer → seller → exchange.
  const reveal = (i: number) => { const r = Math.floor(i / 24), h = i % 24; const d = ending ? 0.35 : 1.1; return interpolate(frame, [(ending ? 2 : 8) + (h + r) * d, (ending ? 10 : 20) + (h + r) * d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }); };
  const color = (i: number, v: number) => {
    const h = i % 24;
    const phase = interpolate(frame, [60, 120], [0, 3], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) - h / 30;
    const seq: PersonaId[] = ['exchange', 'buyer', 'seller', 'exchange'];
    const k = Math.max(0, Math.min(2.999, phase));
    const a = seq[Math.floor(k)], b = seq[Math.floor(k) + 1];
    return morphColor(a, v, b, v, Easing.inOut(Easing.cubic)(k - Math.floor(k)));
  };
  return (
    <AbsoluteFill style={{ alignItems: 'center', fontFamily: FONT }}>
      <Background />
      <div style={{ marginTop: 110, textAlign: 'center', opacity: t, transform: `translateY(${(1 - t) * 30}px)` }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 999, padding: '8px 18px', color: T.secondary, font: `600 22px ${FONT}` }}>
          <span style={{ width: 10, height: 10, borderRadius: 5, background: T.gain }} /> {ending ? 'Now in AdExchange · Finance' : 'New in AdExchange · Finance'}
        </div>
        <div style={{ ...WIDE, color: T.ink, fontWeight: 850, fontSize: 132, lineHeight: 1.02, marginTop: 22, letterSpacing: -2 }}>Traffic charts</div>
        <div style={{ color: T.inkSoft, font: `500 36px ${FONT}`, marginTop: 16 }}>One feature for every persona. Each sees only its own traffic.</div>
      </div>
      <div style={{ marginTop: 54, background: T.surface, borderRadius: 18, padding: '26px 30px 18px', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, transform: `scale(${0.96 + 0.04 * t})` }}>
        <HeatGrid cells={cells} reveal={reveal} color={color} cell={40} gap={5} />
      </div>
      <div style={{ display: 'flex', gap: 22, marginTop: 34 }}>
        {personas.map((id, i) => {
          const p = spring({ frame: frame - (chipAt ? chipAt[i] : (ending ? 24 : 70) + i * (ending ? 8 : 14)), fps: 30, config: { damping: 14 } });
          return (
            <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 12, background: TONES[id].pill, borderRadius: 999, padding: '10px 24px 10px 10px', opacity: p, transform: `translateY(${(1 - p) * 20}px) scale(${0.85 + 0.15 * p})`, boxShadow: `0 0 0 1.5px ${TONES[id].main}40` }}>
              <div style={{ width: 34, height: 34, borderRadius: 17, background: TONES[id].main, color: 'white', ...WIDE, fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</div>
              <div style={{ color: TONES[id].pillInk, ...WIDE, fontWeight: 750, fontSize: 24 }}>{TONES[id].label}</div>
              <div style={{ color: TONES[id].pillInk, font: `500 23px ${FONT}`, opacity: 0.8 }}>{what[id]}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// A camera move over the persona's full page, with pills placed on page coordinates.
const PageShot: React.FC<{
  persona: PersonaId; keys: Key[]; badge?: [number, string, string?]; file?: string; swap?: { file: string; at: number };
  click?: { px: number; py: number; at: number };
  moves?: { f: number; px: number; py: number; press?: boolean }[];
  pills?: { at: number; until?: number; px: number; py: number; text: React.ReactNode; dx?: number; dy?: number }[];
  extra?: (frame: number) => React.ReactNode;
}> = ({ persona, keys, badge, pills = [], extra, file, swap, click, moves }) => {
  const frame = useCurrentFrame();
  const cam = camAt(frame, keys);
  const sw = swap ? interpolate(frame, [swap.at, swap.at + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  let cursor: React.ReactNode = null;
  if (click) {
    const target = project(cam, click.px, click.py);
    const t = Easing.inOut(Easing.cubic)(interpolate(frame, [click.at - 26, click.at - 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
    const press = interpolate(frame, [click.at - 2, click.at, click.at + 4], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    cursor = <Cursor x={1700 + (target.x - 1700) * t} y={1000 + (target.y - 1000) * t} press={press} />;
  }
  if (moves && moves.length) cursor = <CursorPath frame={frame} pts={moves.map((m) => ({ f: m.f, press: m.press, ...project(cam, m.px, m.py) }))} />;
  return (
    <AbsoluteFill>
      <Background tint={COLORS[persona]} />
      <BrowserWindow>
        <PageCam file={file ?? `${persona}-full.png`} cam={cam} />
        {swap ? <div style={{ position: 'absolute', inset: 0, opacity: sw }}><PageCam file={swap.file} cam={cam} /></div> : null}
      </BrowserWindow>
      {badge ? <StepBadge n={badge[0]} label={badge[1]} sub={badge[2]} color={COLORS[persona]} /> : null}
      {pills.map((p, i) => {
        const pt = project(cam, p.px, p.py);
        return <Pill key={i} x={pt.x} y={pt.y} text={p.text} at={p.at} until={p.until} dx={p.dx} dy={p.dy} />;
      })}
      {extra?.(frame)}
      {cursor}
    </AbsoluteFill>
  );
};

// A cursor that glides to each point by its frame and presses where asked.
const CursorPath: React.FC<{ frame: number; pts: { f: number; x: number; y: number; press?: boolean }[] }> = ({ frame, pts }) => {
  if (!pts.length) return null;
  const home = { x: pts[0].x + 140, y: pts[0].y + 110 };
  let x = home.x, y = home.y, press = 0;
  const show = interpolate(frame, [pts[0].f - 26, pts[0].f - 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  for (let i = 0; i < pts.length; i++) {
    const from = i === 0 ? home : pts[i - 1];
    const t = Easing.inOut(Easing.cubic)(interpolate(frame, [pts[i].f - 18, pts[i].f], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
    if (frame >= pts[i].f - 18) { x = from.x + (pts[i].x - from.x) * t; y = from.y + (pts[i].y - from.y) * t; }
    if (pts[i].press) press = Math.max(press, interpolate(frame, [pts[i].f, pts[i].f + 3, pts[i].f + 8], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  }
  const drift = Math.sin(frame / 17) * 2;
  return <div style={{ position: 'absolute', inset: 0, opacity: show }}><Cursor x={x + drift} y={y + drift * 0.6} press={press} /></div>;
};

// The heatmap card, big, with a cursor reading cells.
const CARD_W = 1480;
const HeatHover: React.FC<{ persona: PersonaId; badge: [number, string, string?]; seq?: { i: number; f: number }[] }> = ({ persona, badge, seq }) => {
  const frame = useCurrentFrame();
  const m = META[persona];
  const S = CARD_W / m.heatCard.w;
  const left = (1920 - CARD_W) / 2, top = (960 - m.heatCard.h * S) / 2 + 10;
  const enter = useAppear(0, 20);
  const push = interpolate(frame, [0, 170], [1, 1.035], { extrapolateRight: 'clamp' });
  const plan = seq ?? m.hover.map((_, i) => ({ i, f: 22 + i * 30 }));
  const all = m.hover.map((h) => ({ x: left + h.x * S, y: top + h.y * S }));
  const pts = plan.map((p) => all[p.i]);
  let shown = -1;
  for (const p of plan) if (frame >= p.f - 2) shown = p.i;
  const arrivedAt = (i: number) => plan.find((p) => p.i === i)?.f;
  const peak = m.hover[3];
  const weak = m.hover[1];
  return (
    <AbsoluteFill>
      <Background tint={COLORS[persona]} />
      <div style={{ position: 'absolute', left, top, width: CARD_W, transform: `scale(${(0.94 + 0.06 * enter) * push})`, transformOrigin: '50% 50%', opacity: enter, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
        <Img src={staticFile(`shots/${persona}-heat-plain.png`)} style={{ width: CARD_W, display: 'block' }} />
        {m.hover.map((h, i) => (
          <Img key={h.file} src={staticFile(`shots/${h.file}`)} style={{ position: 'absolute', inset: 0, width: CARD_W, opacity: i === shown ? 1 : 0 }} />
        ))}
      </div>
      <StepBadge n={badge[0]} label={badge[1]} sub={badge[2]} color={COLORS[persona]} />
      {arrivedAt(1) !== undefined ? <Pill x={all[1].x} y={all[1].y} text={<>Low · {parseCell(weak.label).short}</>} at={arrivedAt(1)! + 2} dx={-60} dy={90} /> : null}
      {arrivedAt(3) !== undefined ? <Pill x={all[3].x} y={all[3].y} text={<>Peak · {parseCell(peak.label).short}</>} at={arrivedAt(3)! + 4} dx={-80} dy={-90} /> : null}
      <CursorPath frame={frame} pts={plan.map((p, k) => ({ f: p.f, ...pts[k] }))} />
    </AbsoluteFill>
  );
};

// Exchange: the measure toggle turns the heatmap from money into impressions.
const MeasureToggle: React.FC = () => {
  const frame = useCurrentFrame();
  const m = META.exchange;
  const S = CARD_W / m.heatCard.w;
  const left = (1920 - CARD_W) / 2, top = (960 - m.heatCard.h * S) / 2 + 40;
  const clickAt = 34;
  const sw = interpolate(frame, [clickAt, clickAt + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const tg = { x: 1920 / 2 - 190, y: top - 74, w: 380, h: 56 };
  const target = { x: tg.x + tg.w * 0.75, y: tg.y + tg.h / 2 };
  const t = Easing.inOut(Easing.cubic)(interpolate(frame, [8, clickAt - 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const cur = { x: 1600 + (target.x - 1600) * t, y: 900 + (target.y - 900) * t };
  const press = interpolate(frame, [clickAt - 2, clickAt, clickAt + 4], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const peakTxt = (m.texts.peakImpressions.match(/^Peak: (\w+) (\d\d:\d\d)–\d\d:\d\d, (\S+) per day/) || []);
  const pk = cellXY(m, DAYS.indexOf(peakTxt[1]), Number(peakTxt[2]?.slice(0, 2)));
  return (
    <AbsoluteFill>
      <Background tint={COLORS.exchange} />
      <div style={{ position: 'absolute', left: tg.x, top: tg.y, width: tg.w, height: tg.h, borderRadius: 14, background: T.line, display: 'flex', padding: 5, boxShadow: CARD_SHADOW }}>
        <div style={{ position: 'absolute', left: 5 + sw * (tg.w / 2 - 5), top: 5, width: tg.w / 2 - 5, height: tg.h - 10, borderRadius: 10, background: 'white', boxShadow: '0 2px 6px rgba(0,0,0,.15)' }} />
        {['Net profit', 'Impressions'].map((l, i) => (
          <div key={l} style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', font: `${(i === 1 ? sw : 1 - sw) > 0.5 ? 700 : 500} 24px ${FONT}`, color: '#16181d' }}>{l}</div>
        ))}
      </div>
      <div style={{ position: 'absolute', left, top, width: CARD_W, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
        <Img src={staticFile('shots/exchange-heat-plain.png')} style={{ width: CARD_W, display: 'block' }} />
        <Img src={staticFile('shots/exchange-heat-impressions.png')} style={{ position: 'absolute', inset: 0, width: CARD_W, opacity: sw }} />
      </div>
      <StepBadge n={1} label="Exchange" sub="Measure" color={COLORS.exchange} />
      <Pill x={left + pk.x * S} y={top + pk.y * S} text={<>Most impressions · {peakTxt[1]?.slice(0, 3)} {peakTxt[2]} · {peakTxt[3]} / day</>} at={clickAt + 18} dx={-80} dy={-100} />
      <Cursor x={cur.x} y={cur.y} press={press} />
    </AbsoluteFill>
  );
};

// One grid, three scopes: the real cells morph exchange → buyer → seller.
const Finale: React.FC<{ steps?: number[]; chipAt?: number[] }> = ({ steps, chipAt }) => {
  const frame = useCurrentFrame();
  const seq: PersonaId[] = ['exchange', 'buyer', 'seller'];
  const vals = { exchange: norm(META.exchange.cells), buyer: norm(META.buyer.cells), seller: norm(META.seller.cells) };
  const STEP = steps ?? [0, 62, 124];
  const kOf = (i: number) => {
    const h = i % 24, r = Math.floor(i / 24);
    let stage = 0, k = 0;
    for (let s = 1; s < 3; s++) {
      const x = interpolate(frame, [STEP[s] - 8 + h * 0.7 + r * 0.6, STEP[s] + 6 + h * 0.7 + r * 0.6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
      if (x > 0) { stage = s - 1; k = x; }
      if (x >= 1) { stage = s; k = 0; }
    }
    return { stage, k };
  };
  const color = (i: number) => {
    const { stage, k } = kOf(i);
    const a = seq[stage], b = seq[Math.min(stage + 1, 2)];
    return morphColor(a, vals[a][i], b, vals[b][i], Easing.inOut(Easing.cubic)(k));
  };
  const cur = frame < STEP[1] + 10 ? 0 : frame < STEP[2] + 10 ? 1 : 2;
  const what = ['net profit · the whole market', 'spend · only its own', 'revenue · only its own'];
  const enter = useAppear(0, 20);
  const chips = ['Where is traffic lost?', 'What sells?', 'When to bid?'];
  return (
    <AbsoluteFill style={{ alignItems: 'center', fontFamily: FONT }}>
      <Background tint={COLORS[seq[cur]]} />
      <div style={{ marginTop: 92, ...WIDE, color: T.ink, fontWeight: 850, fontSize: 76, letterSpacing: -1, opacity: enter }}>One chart. Three scopes.</div>
      <div style={{ marginTop: 26, height: 56, position: 'relative', width: 900 }}>
        {seq.map((id, i) => {
          const o = interpolate(frame, [STEP[i] + 4, STEP[i] + 14, (STEP[i + 1] ?? 999) + 4, (STEP[i + 1] ?? 999) + 12], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          return (
            <div key={id} style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', opacity: o, transform: `translateY(${(1 - o) * 12}px)` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: TONES[id].pill, borderRadius: 999, padding: '8px 24px 8px 8px', boxShadow: `0 0 0 1.5px ${TONES[id].main}40` }}>
                <div style={{ width: 38, height: 38, borderRadius: 19, background: TONES[id].main, color: 'white', ...WIDE, fontWeight: 800, fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</div>
                <div style={{ color: TONES[id].pillInk, ...WIDE, fontWeight: 750, fontSize: 26 }}>{TONES[id].label}</div>
                <div style={{ color: TONES[id].pillInk, font: `500 25px ${FONT}` }}>{what[i]}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 26, background: T.surface, borderRadius: 20, padding: '28px 32px 20px', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, transform: `scale(${0.96 + 0.04 * enter})` }}>
        <HeatGrid cells={vals.exchange} color={color} cell={48} gap={6} />
      </div>
      <div style={{ display: 'flex', gap: 16, marginTop: 30 }}>
        {chips.map((c, i) => {
          const p = spring({ frame: frame - (chipAt ? chipAt[i] : 150 + i * 7), fps: 30, config: { damping: 15 } });
          return <div key={c} style={{ font: `600 24px ${FONT}`, color: T.ink, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 999, padding: '12px 22px', opacity: p, transform: `translateY(${(1 - p) * 16}px)`, boxShadow: CARD_SHADOW }}>{c}</div>;
        })}
      </div>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const p = useAppear(0, 20);
  const features: [string, string, string][] = [
    ['Funnel', 'where traffic drops', T.ink], ['Hour × weekday', 'when it earns', T.bought],
    ['Countries and devices', 'which markets carry it', T.sold], ['Margin and concentration', 'for the exchange only', T.gain],
  ];
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <Background />
      <div style={{ textAlign: 'center', opacity: p, transform: `scale(${0.95 + 0.05 * p})` }}>
        <div style={{ ...WIDE, color: T.ink, fontWeight: 850, fontSize: 120, letterSpacing: -2 }}>Traffic charts</div>
        <div style={{ color: T.inkSoft, font: `500 34px ${FONT}`, marginTop: 8 }}>For the exchange, every buyer and every seller.</div>
      </div>
      <div style={{ display: 'flex', gap: 22, marginTop: 56 }}>
        {features.map(([name, sub, c], i) => {
          const q = spring({ frame: frame - 10 - i * 6, fps: 30, config: { damping: 14 } });
          return (
            <div key={name} style={{ width: 340, background: T.surface, borderRadius: 16, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, opacity: q, transform: `translateY(${(1 - q) * 30}px)` }}>
              <div style={{ height: 8, background: c }} />
              <div style={{ padding: '20px 24px 24px' }}>
                <div style={{ ...WIDE, color: T.ink, fontWeight: 750, fontSize: 25 }}>{name}</div>
                <div style={{ color: T.secondary, font: `500 22px ${FONT}`, marginTop: 6 }}>{sub}</div>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// Chapter card: a band in the person's colour sweeps across with their name in wide type.
const Chapter: React.FC<{ n: number; title: string; sub: string; colors: string[]; smooth?: boolean }> = ({ n, title, sub, colors, smooth }) => {
  const frame = useCurrentFrame();
  const inP = Easing.out(Easing.cubic)(interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' }));
  const outP = Easing.in(Easing.cubic)(interpolate(frame, [32, 44], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const txt = interpolate(frame, [6, 14, 30, 36], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const bg = colors.length > 1 ? (smooth ? `linear-gradient(115deg, ${colors[0]} 10%, #BE185D 58%, ${colors[1]} 95%)` : `linear-gradient(115deg, ${colors[0]} 0 50%, ${colors[1]} 50% 100%)`) : colors[0];
  return (
    <AbsoluteFill>
      <Background />
      <div style={{ position: 'absolute', inset: 0, background: bg, clipPath: `inset(0 ${(1 - inP) * 100}% 0 ${outP * 100}%)` }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: txt, transform: `translateX(${(1 - txt) * -40}px)` }}>
        <div style={{ ...WIDE, color: 'rgba(255,255,255,.55)', fontWeight: 800, fontSize: 40 }}>{String(n).padStart(2, '0')}</div>
        <div style={{ ...WIDE, color: 'white', fontWeight: 850, fontSize: 140, letterSpacing: -2, lineHeight: 1.05 }}>{title}</div>
        <div style={{ color: 'rgba(255,255,255,.9)', font: `500 36px ${FONT}`, marginTop: 10 }}>{sub}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// Keyboard: arrow keys walk the grid and the readout follows.
const KeyboardNav: React.FC = () => {
  const frame = useCurrentFrame();
  const k = EXTRAS.keys;
  const S = CARD_W / k.card.w;
  const left = (1920 - CARD_W) / 2, top = (960 - k.card.h * S) / 2 + 30;
  const step = (i: number) => 14 + i * 20;
  let shown = 0;
  k.frames.forEach((_, i) => { if (frame >= step(i)) shown = i; });
  const enter = useAppear(0, 20);
  const cur = k.frames[shown];
  const ARROWS: Record<string, string> = { ArrowRight: '→', ArrowDown: '↓', ArrowLeft: '←', ArrowUp: '↑' };
  return (
    <AbsoluteFill>
      <Background tint={COLORS.exchange} />
      <div style={{ position: 'absolute', left, top, width: CARD_W, opacity: enter, transform: `scale(${0.95 + 0.05 * enter})`, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
        <Img src={staticFile('shots/exchange-heat-plain.png')} style={{ width: CARD_W, display: 'block' }} />
        {k.frames.map((f, i) => (
          <Img key={f.file} src={staticFile(`shots/${f.file}`)} style={{ position: 'absolute', inset: 0, width: CARD_W, opacity: frame >= step(0) && i === shown ? 1 : 0 }} />
        ))}
      </div>
      <StepBadge n={1} label="Exchange" sub="keyboard" color={COLORS.exchange} />
      <div style={{ position: 'absolute', top: top - 92, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 14 }}>
        {['Tab', '←', '↑', '↓', '→'].map((key) => {
          const pressedKey = cur.key ? ARROWS[cur.key] : 'Tab';
          const since = frame - step(shown);
          const hot = key === pressedKey && since < 12;
          return (
            <div key={key} style={{ minWidth: 64, height: 60, padding: '0 16px', borderRadius: 12, background: hot ? T.ink : T.surface, color: hot ? 'white' : T.ink, border: `1px solid ${T.lineStrong}`, boxShadow: CARD_SHADOW, borderBottomWidth: hot ? 1 : 4, transform: `translateY(${hot ? 3 : 0}px)`, display: 'flex', alignItems: 'center', justifyContent: 'center', font: `700 28px ${FONT}` }}>{key}</div>
          );
        })}
      </div>
      {frame >= step(0) ? <Pill x={left + cur.x * S} y={top + cur.y * S} text={parseCell(cur.label).short} at={step(k.frames.length - 1) + 4} dx={-90} dy={-110} /> : null}
    </AbsoluteFill>
  );
};

// From the financial report: a company's panel links straight to its traffic.
const Drill: React.FC = () => {
  const l = EXTRAS.panel.link, d = EXTRAS.drill;
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={72}>
        <Fade dur={72} inF={1} outF={8}>
          <PageShot persona="exchange" file="panel.png" badge={[1, 'Exchange', 'from the financial report']}
            keys={[{ f: 0, cam: overview(0, 900) }, { f: 34, cam: focus({ x: 1060, y: 240, w: 360, h: 440 }, 900, { max: 1.7 }) }]}
            click={{ px: l.x + l.w / 2, py: l.y + l.h / 2, at: 58 }}
            pills={[{ at: 36, px: l.x + l.w / 2, py: l.y + l.h / 2, text: 'Traffic as a buyer', dx: -90, dy: -90, until: 56 }]} />
        </Fade>
      </Sequence>
      <Sequence from={64}>
        <Fade dur={96} inF={8} outF={1}>
          <PageShot persona="buyer" file="drill-full.png" badge={[1, 'Exchange', d.title]}
            keys={[{ f: 0, cam: overview(0, d.page.height) }, { f: 18, cam: overview(0, d.page.height) }, { f: 60, cam: focus(d.heatmap, d.page.height) }]}
            pills={[{ at: 8, px: 300, py: 236, text: 'Same screen, one company\'s side', dx: 120, dy: -40, until: 40 }]} />
        </Fade>
      </Sequence>
    </AbsoluteFill>
  );
};


// ---------- v3 scenes ----------

// A floating explainer card: the rule behind what is on screen.
const WhyPanel: React.FC<{ x: number; y: number; w?: number; kicker: string; title: string; at?: number; children: React.ReactNode }> = ({ x, y, w = 470, kicker, title, at = 0, children }) => {
  const p = useAppear(at, 20);
  const tone = useTone();
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, background: T.surface, borderRadius: 16, boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, padding: '22px 26px 24px', opacity: p, transform: `translateY(${(1 - p) * 24}px) scale(${0.96 + 0.04 * p})`, fontFamily: FONT }}>
      <div style={{ ...WIDE, fontWeight: 750, fontSize: 15, letterSpacing: 1.5, color: tone.main === T.ink ? T.secondary : tone.main, textTransform: 'uppercase' }}>{kicker}</div>
      <div style={{ ...WIDE, fontWeight: 800, fontSize: 28, color: T.ink, marginTop: 6, lineHeight: 1.15 }}>{title}</div>
      <div style={{ marginTop: 16 }}>{children}</div>
    </div>
  );
};
const Bar: React.FC<{ label: string; value: string; share: number; at: number; color?: string }> = ({ label, value, share, at, color }) => {
  const frame = useCurrentFrame();
  const tone = useTone();
  const k = Easing.out(Easing.cubic)(interpolate(frame, [at, at + 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', font: `500 20px ${FONT}`, color: T.inkSoft }}><span>{label}</span><span style={{ fontWeight: 700, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{value}</span></div>
      <div style={{ height: 10, borderRadius: 5, background: T.line, marginTop: 6, overflow: 'hidden' }}><div style={{ width: `${share * k * 100}%`, height: '100%', borderRadius: 5, background: color ?? tone.main }} /></div>
    </div>
  );
};
const useLerp = (at: number, dur = 14) => Easing.out(Easing.cubic)(interpolate(useCurrentFrame(), [at, at + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));

const REPORT_FOCUS = { x: 40, y: 100, w: 1360, h: 560 };

// 1. The world: the financial report, money only.
const World: React.FC = () => (
  <PageShot persona="exchange" file="report-full.png"
    keys={[{ f: 0, cam: overview(0, M2.report.page.height) }, { f: 110, cam: focus(REPORT_FOCUS, M2.report.page.height, { max: 1.25 }) }]} />
);

// 2. Until now: the old way floats over the report.
const UntilNow: React.FC<{ at?: [number, number, number] }> = ({ at = [8, 26, 48] }) => {
  const frame = useCurrentFrame();
  const veil = interpolate(frame, [0, 16], [0, 0.6], { extrapolateRight: 'clamp' });
  const card = (at: number) => { const p = spring({ frame: frame - at, fps: 30, config: { damping: 15 } }); return { opacity: p, transform: `translateY(${(1 - p) * 40}px) rotate(${(1 - p) * -3}deg)` }; };
  const bob = (k: number) => Math.sin((frame + k * 20) / 22) * 5;
  return (
    <AbsoluteFill>
      <PageShot persona="exchange" file="report-full.png" keys={[{ f: 0, cam: focus(REPORT_FOCUS, M2.report.page.height, { max: 1.25 }) }]} />
      <AbsoluteFill style={{ background: T.ground, opacity: veil }} />
      <div style={{ position: 'absolute', left: 260, top: 200 + bob(0), width: 640, background: T.surface, borderRadius: 14, boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, overflow: 'hidden', ...card(at[1]) }}>
        <div style={{ background: T.gain, color: 'white', font: `600 20px ${FONT}`, padding: '10px 18px' }}>traffic_by_hour_export.xlsx</div>
        <div style={{ display: 'grid', gridTemplateColumns: '90px repeat(7, 1fr)', gap: 1, background: T.line, padding: 1 }}>
          {Array.from({ length: 8 * 9 }, (_, i) => <div key={i} style={{ height: 34, background: i < 8 || i % 8 === 0 ? T.surfaceSub : T.surface, display: 'flex', alignItems: 'center', padding: '0 8px' }}><div style={{ width: `${30 + ((i * 37) % 50)}%`, height: 8, borderRadius: 4, background: i < 8 || i % 8 === 0 ? T.lineStrong : T.line }} /></div>)}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 990, top: 250 + bob(1), width: 620, ...card(at[0]) }}>
        <div style={{ font: `600 18px ${FONT}`, color: T.secondary, marginBottom: 8 }}>Buyer ad-ops team</div>
        <div style={{ background: T.surface, borderRadius: '18px 18px 18px 4px', padding: '18px 22px', font: `500 28px/1.35 ${FONT}`, color: T.ink, boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>When does our traffic peak? And where do we lose bids?</div>
      </div>
      <div style={{ position: 'absolute', left: 1080, top: 480 + bob(2), width: 530, ...card(at[2]) }}>
        <div style={{ font: `600 18px ${FONT}`, color: T.secondary, marginBottom: 8, textAlign: 'right' }}>Account manager</div>
        <div style={{ background: T.boughtPill, borderRadius: '18px 18px 4px 18px', padding: '18px 22px', font: `500 28px/1.35 ${FONT}`, color: T.boughtPillInk }}>Let me pull an export and get back to you…</div>
      </div>
    </AbsoluteFill>
  );
};

// Funnel with the weighted-rate explainer.
const WhyFunnel: React.FC = () => {
  const ex = META.exchange;
  const req = M2.funnel.find((r) => r[0] === 'Requests')!, bids = M2.funnel.find((r) => r[0] === 'Bids')!;
  const f = ex.boxes.funnel;
  const l1 = useLerp(76), l2 = useLerp(84);
  return (
    <AbsoluteFill>
      <PageShot persona="exchange" badge={[1, 'Exchange', 'funnel']}
        keys={[{ f: 0, cam: overview(f.y - 180, ex.page.height) }, { f: 36, cam: focus({ ...f, w: f.w + 760 }, ex.page.height) }]} />
      <WhyPanel x={1220} y={240} at={44} kicker="Why 16.1%" title="Weighted, not averaged">
        <Bar label="All bids in the period" value={bids[1]} share={0.161} at={54} />
        <Bar label="All requests in the period" value={req[1]} share={1} at={60} color={T.lineStrong} />
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 10, opacity: l1 }}>
          <span style={{ font: `500 22px ${FONT}`, color: T.inkSoft }}>Bid rate</span>
          <span style={{ ...WIDE, fontWeight: 850, fontSize: 44, color: T.ink }}>{bids[2]}</span>
        </div>
        <div style={{ font: `500 19px/1.4 ${FONT}`, color: T.secondary, marginTop: 8, opacity: l2 }}>One sum over another, never an average of daily rates.</div>
      </WhyPanel>
    </AbsoluteFill>
  );
};

// Heatmap with the per-day average explainer on the peak cell.
const WhyCell: React.FC = () => {
  const frame = useCurrentFrame();
  const m = META.exchange;
  const peak = m.hover[m.hover.length - 1];
  const pc = parseCell(peak.label);
  const W = 1180, S = W / m.heatCard.w;
  const left = 100, top = (960 - m.heatCard.h * S) / 2 + 10;
  const enter = useAppear(0, 20);
  const fr = M2.fridays;
  const l1 = useLerp(84), l2 = useLerp(92);
  const day = DAYS[pc.day];
  return (
    <AbsoluteFill>
      <Background tint={T.ink} />
      <div style={{ position: 'absolute', left, top, width: W, opacity: enter, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
        <Img src={staticFile(`shots/${peak.file}`)} style={{ width: W, display: 'block' }} />
      </div>
      <StepBadge n={1} label="Exchange" sub="how a cell is counted" />
      <Pill x={left + peak.x * S} y={top + peak.y * S} text={pc.short} at={14} dx={-60} dy={-90} />
      <WhyPanel x={1320} y={200} w={510} at={24} kicker={`${day} ${String(pc.hour).padStart(2, '0')}:00`} title="An average per day">
        <div style={{ font: `500 20px/1.4 ${FONT}`, color: T.inkSoft }}>Net profit of that hour, summed over every {day} in {M2.period}…</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '14px 0' }}>
          {Array.from({ length: fr }, (_, i) => { const q = spring({ frame: frame - 40 - i * 3, fps: 30, config: { damping: 12 } }); return <div key={i} style={{ width: 24, height: 24, borderRadius: 6, background: T.ink, opacity: q, transform: `scale(${q})` }} />; })}
        </div>
        <div style={{ font: `500 20px/1.4 ${FONT}`, color: T.inkSoft, opacity: l1 }}>…divided by {fr} {day}s:</div>
        <div style={{ ...WIDE, fontWeight: 850, fontSize: 46, color: T.ink, marginTop: 4, opacity: l2 }}>{pc.value} <span style={{ fontSize: 24, fontWeight: 600 }}>per day</span></div>
      </WhyPanel>
    </AbsoluteFill>
  );
};

// Show as table: click, the chart becomes a table.
const ShowTable: React.FC = () => {
  const frame = useCurrentFrame();
  const t = M2.table;
  const S = CARD_W / t.card.w;
  const left = (1920 - CARD_W) / 2, top = 70;
  const clickAt = 40;
  const target = { x: left + t.button.x * S, y: top + t.button.y * S };
  const m = Easing.inOut(Easing.cubic)(interpolate(frame, [12, clickAt - 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const press = interpolate(frame, [clickAt - 2, clickAt, clickAt + 4], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sw = interpolate(frame, [clickAt + 2, clickAt + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const enter = useAppear(0, 18);
  return (
    <AbsoluteFill>
      <Background tint={T.ink} />
      <div style={{ position: 'absolute', left, top, width: CARD_W, opacity: enter }}>
        <div style={{ position: 'absolute', width: CARD_W, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, opacity: 1 - sw }}>
          <Img src={staticFile('shots/exchange-heat-plain.png')} style={{ width: CARD_W, display: 'block' }} />
        </div>
        <div style={{ position: 'absolute', width: CARD_W, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, opacity: sw, transform: `translateY(${(1 - sw) * 16}px)` }}>
          <Img src={staticFile('shots/heat-table.png')} style={{ width: CARD_W, display: 'block' }} />
        </div>
      </div>
      <StepBadge n={1} label="Exchange" sub="show as table" />
      <Pill x={target.x} y={target.y} text="Show as table" at={14} dx={-90} dy={70} until={clickAt - 4} />
      <Pill x={left + 700} y={top + 492} text="Same numbers, row by row" at={clickAt + 18} dx={60} dy={70} />
      <Cursor x={1700 + (target.x - 1700) * m} y={1000 + (target.y - 1000) * m} press={press} />
    </AbsoluteFill>
  );
};

// Two windows side by side: the same company seen by the exchange and by itself.
const SPLIT = { W: 830, H: 640, top: 150, label: 52, bar: 30 };
function miniCam(box: Box, pageH: number) {
  const s = Math.min(SPLIT.W / (box.w + 48), SPLIT.H / (box.h + 48));
  const cy = Math.min(Math.max(box.y + box.h / 2, SPLIT.H / 2 / s), pageH - SPLIT.H / 2 / s);
  return { s, cx: box.x + box.w / 2, cy };
}
const MiniWindow: React.FC<{ x: number; file: string; box: Box; pageH: number; label: React.ReactNode; at: number }> = ({ x, file, box, pageH, label, at }) => {
  const p = useAppear(at, 20);
  const cam = miniCam(box, pageH);
  const { W, H } = SPLIT;
  return (
    <div style={{ position: 'absolute', left: x, top: SPLIT.top, opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
      <div style={{ height: SPLIT.label }}>{label}</div>
      <div style={{ position: 'relative', width: W, height: H + SPLIT.bar, borderRadius: 14, overflow: 'hidden', background: T.surface, boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
        <div style={{ height: SPLIT.bar, background: T.surfaceSub, borderBottom: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px' }}>{[0, 1, 2].map((i) => <div key={i} style={{ width: 9, height: 9, borderRadius: 5, background: T.lineStrong }} />)}</div>
        <div style={{ position: 'relative', width: W, height: H, overflow: 'hidden', background: T.ground }}>
          <Img src={staticFile(`shots/${file}`)} style={{ position: 'absolute', left: W / 2 - cam.cx * cam.s, top: H / 2 - cam.cy * cam.s, width: PAGE_W * cam.s }} />
        </div>
      </div>
    </div>
  );
};
const RolePill: React.FC<{ id: PersonaId; text: string }> = ({ id, text }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: TONES[id].pill, borderRadius: 999, padding: '8px 20px 8px 8px', boxShadow: `0 0 0 1.5px ${TONES[id].main}40` }}>
    <div style={{ width: 28, height: 28, borderRadius: 14, background: TONES[id].main }} />
    <div style={{ color: TONES[id].pillInk, ...WIDE, fontWeight: 750, fontSize: 22 }}>{text}</div>
  </div>
);
const Split: React.FC<{ aAt?: number; bAt?: number }> = ({ aAt = 36, bAt = 56 }) => {
  const L = 100, R = 990;
  const ex = M2.splitEx, cab = M2.splitCab;
  const exBox = { x: ex.margin.x, y: ex.margin.y - 20, w: ex.margin.w, h: 520 };
  const cabBox = { x: cab.traffic.x, y: cab.traffic.y - 10, w: cab.traffic.w, h: 560 };
  const toScreen = (x0: number, box: Box, pageH: number, px: number, py: number) => {
    const c = miniCam(box, pageH);
    return { x: x0 + SPLIT.W / 2 + (px - c.cx) * c.s, y: SPLIT.top + SPLIT.label + SPLIT.bar + SPLIT.H / 2 + (py - c.cy) * c.s };
  };
  const a = toScreen(L, exBox, ex.page.height, ex.margin.x + 240, ex.margin.y + 34);
  const b = toScreen(R, cabBox, cab.page.height, cab.note.x + 160, cab.note.y + cab.note.h / 2);
  return (
    <AbsoluteFill>
      <Background />
      <MiniWindow x={L} file="split-exchange.png" box={exBox} pageH={ex.page.height} at={0} label={<RolePill id="exchange" text="The exchange looks at Kinetic Video Ads" />} />
      <MiniWindow x={R} file="split-cabinet.png" box={cabBox} pageH={cab.page.height} at={10} label={<RolePill id="buyer" text="Kinetic Video Ads looks at itself" />} />
      <ToneProvider value="exchange"><Pill x={a.x} y={a.y} text="Margin · exchange only" at={aAt} dx={60} dy={-64} /></ToneProvider>
      <ToneProvider value="buyer"><Pill x={b.x} y={b.y} text="No margin, no other companies" at={bAt} dx={60} dy={-70} /></ToneProvider>
    </AbsoluteFill>
  );
};

// A month still running.
const Partial: React.FC = () => {
  const p = M2.partial;
  return (
    <PageShot persona="exchange" file="partial-full.png" badge={[1, 'Exchange', 'December so far']}
      keys={[{ f: 0, cam: overview(0, p.page.height) }, { f: 40, cam: focus({ x: p.funnel.x, y: p.note.y - 30, w: p.funnel.w, h: p.funnel.y + 330 - p.note.y }, p.page.height, { max: 1.5 }) }]}
      pills={[{ at: 46, px: p.note.x + 620, py: p.note.y + p.note.h / 2, text: 'Same 4 days of November', dx: 90, dy: 60 }]} />
  );
};

// ---------- Timeline ----------

const ex = META.exchange, by = META.buyer, se = META.seller;
const exH = ex.page.height, byH = by.page.height, seH = se.page.height;
const funnelPillY = (b: Box) => b.y + b.h - 42;

type Seg = { dur: number; el: React.ReactNode; caption?: string; tone?: PersonaId; cut?: boolean };
const both = EXTRAS.both;
const countryBox: Box = { x: ex.boxes.country.x, y: ex.boxes.country.y, w: ex.boxes.device.x + ex.boxes.device.w - ex.boxes.country.x, h: Math.max(ex.boxes.country.h, ex.boxes.device.h) };

// ---------- v5: one voice take; scenes and actions follow the words ----------

// Funnel with the steps appearing as they are named, then the drop at the bid step.
const FunnelPanel: React.FC<{ rowAt: number[]; hiAt: number }> = ({ rowAt, hiAt }) => {
  const frame = useCurrentFrame();
  const f = ex.boxes.funnel;
  const rows = M2.funnel.filter((r) => r[0] !== 'Step');
  const share = (r: string[]) => (r[0] === 'Requests' ? 1 : parseFloat(r[3] ?? r[2]) / 100);
  const hiK = interpolate(frame, [hiAt, hiAt + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const rowY = (i: number) => f.y + 120 + i * 45;
  return (
    <AbsoluteFill>
      <PageShot persona="exchange" badge={[1, 'Exchange', 'where requests drop']}
        keys={[{ f: 0, cam: overview(f.y - 180, exH) }, { f: 30, cam: focus({ ...f, w: f.w + 760 }, exH) }, { f: hiAt + 60, cam: focus({ ...f, w: f.w + 700 }, exH) }]}
        moves={[...rows.map((_, i) => ({ f: i === 0 ? rowAt[0] : rowAt[i], px: f.x + 330, py: rowY(i) })), { f: hiAt, px: f.x + 300, py: rowY(1), press: true }]} />
      <WhyPanel x={1220} y={200} w={520} at={10} kicker="The funnel" title="Request → bid → win → impression → click">
        {rows.map((r, i) => (
          <div key={r[0]} style={{ opacity: r[0] !== 'Bids' && r[0] !== 'Requests' ? 1 - 0.55 * hiK : 1 }}>
            <Bar label={r[0]} value={r[1]} share={Math.max(share(r), 0.006)} at={rowAt[i]} color={r[0] === 'Bids' && hiK > 0 ? T.gain : undefined} />
          </div>
        ))}
        <div style={{ font: `600 22px/1.35 ${FONT}`, color: T.gain, marginTop: 8, opacity: hiK }}>Only 16.1% of requests get a bid: the biggest drop.</div>
      </WhyPanel>
    </AbsoluteFill>
  );
};

// Heatmap: the cursor goes to the peak and the low as they are named, then the conclusion.
const PeakLow: React.FC<{ peakAt: number; lowAt: number; conclAt: number }> = ({ peakAt, lowAt, conclAt }) => {
  const frame = useCurrentFrame();
  const m = META.exchange;
  const peak = parseCell(m.hover[3].label), weak = parseCell(m.hover[1].label);
  const W = 1180, S = W / m.heatCard.w;
  const left = 100, top = (960 - m.heatCard.h * S) / 2 + 10;
  const enter = useAppear(0, 12);
  const l1 = useLerp(peakAt), l2 = useLerp(lowAt), l3 = useLerp(conclAt);
  const P = { x: left + m.hover[3].x * S, y: top + m.hover[3].y * S }, Q = { x: left + m.hover[1].x * S, y: top + m.hover[1].y * S };
  const shown = frame >= lowAt - 2 ? 1 : frame >= peakAt - 2 ? 3 : -1;
  return (
    <AbsoluteFill>
      <Background tint={T.ink} />
      <div style={{ position: 'absolute', left, top, width: W, opacity: enter, borderRadius: 18, overflow: 'hidden', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
        <Img src={staticFile('shots/exchange-heat-plain.png')} style={{ width: W, display: 'block' }} />
        {[3, 1].map((i) => <Img key={i} src={staticFile(`shots/${m.hover[i].file}`)} style={{ position: 'absolute', inset: 0, width: W, opacity: shown === i ? 1 : 0 }} />)}
      </div>
      <StepBadge n={1} label="Exchange" sub="when we earn" />
      <Pill x={P.x} y={P.y} text={`Peak · ${peak.short}`} at={peakAt} dx={-60} dy={-90} />
      <Pill x={Q.x} y={Q.y} text={`Low · ${weak.short}`} at={lowAt} dx={-40} dy={110} />
      <WhyPanel x={1320} y={230} w={500} at={6} kicker="Hour × weekday" title="When to ship updates">
        <div style={{ font: `500 22px/1.5 ${FONT}`, color: T.inkSoft }}>
          <div style={{ opacity: l1 }}>Most profit: <b style={{ color: T.ink }}>{peak.short}</b></div>
          <div style={{ opacity: l2 }}>Least profit: <b style={{ color: T.ink }}>{weak.short}</b></div>
        </div>
        <div style={{ ...WIDE, fontWeight: 800, fontSize: 30, color: T.gain, marginTop: 14, opacity: l3 }}>Sunday morning</div>
      </WhyPanel>
      <CursorPath frame={frame} pts={[{ f: peakAt, ...P }, { f: lowAt, ...Q }, { f: conclAt, x: 1560, y: 470 }]} />
    </AbsoluteFill>
  );
};

// ---------- Problem as an infographic, not the app ----------

const Node: React.FC<{ x: number; y: number; w?: number; title: string; sub: string; on: number; color: string }> = ({ x, y, w = 330, title, sub, on, color }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, background: T.surface, borderRadius: 18, padding: '24px 26px', boxShadow: CARD_SHADOW, border: `2px solid ${on > 0.5 ? color : T.line}`, opacity: 0.35 + 0.65 * on, transform: `translateY(${(1 - on) * 14}px) scale(${0.97 + 0.03 * on})`, fontFamily: FONT }}>
    <div style={{ width: 14, height: 14, borderRadius: 7, background: color, marginBottom: 14 }} />
    <div style={{ ...WIDE, fontWeight: 800, fontSize: 28, color: T.ink, lineHeight: 1.15 }}>{title}</div>
    <div style={{ font: `500 21px/1.4 ${FONT}`, color: T.secondary, marginTop: 8 }}>{sub}</div>
  </div>
);

// Line 1: the report answers "how much", the questions about traffic stay open.
const ProblemWhy: React.FC<{ qAt: number[] }> = ({ qAt }) => {
  const frame = useCurrentFrame();
  const enter = useAppear(0, 18);
  const qs = ['Why this much?', 'Where is traffic lost?', 'When do we earn most?'];
  const bars = [0.42, 0.55, 0.48, 0.62, 0.7, 0.66, 0.78, 0.74, 0.86, 0.9, 1];
  return (
    <AbsoluteFill>
      <Background tint={T.ink} />
      <div style={{ position: 'absolute', left: 170, top: 250, width: 700, background: T.surface, borderRadius: 22, padding: '34px 38px', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, opacity: enter, transform: `translateY(${(1 - enter) * 20}px)` }}>
        <div style={{ font: `600 22px ${FONT}`, color: T.secondary }}>Financial report · exchange net profit</div>
        <div style={{ ...WIDE, fontWeight: 850, fontSize: 92, color: T.ink, marginTop: 6 }}>$263.6K</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 200, marginTop: 24 }}>
          {bars.map((b, i) => { const k = useLerp(6 + i * 3, 16); return <div key={i} style={{ flex: 1, height: `${b * 100 * k}%`, borderRadius: 6, background: i >= 8 ? T.bought : T.boughtTint }} />; })}
        </div>
        <div style={{ font: `600 24px ${FONT}`, color: T.ink, marginTop: 22 }}>How much money: <span style={{ color: T.gain }}>answered</span></div>
      </div>
      {qs.map((q, i) => {
        const p = spring({ frame: frame - qAt[i], fps: 30, config: { damping: 14 } });
        return (
          <div key={q} style={{ position: 'absolute', left: 1010 + (i % 2) * 70, top: 290 + i * 170, opacity: p, transform: `translateX(${(1 - p) * 40}px)` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, background: T.surface, borderRadius: 999, padding: '18px 30px 18px 18px', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
              <div style={{ width: 52, height: 52, borderRadius: 26, background: T.ink, color: 'white', ...WIDE, fontWeight: 850, fontSize: 30, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>?</div>
              <div style={{ ...WIDE, fontWeight: 750, fontSize: 34, color: T.ink }}>{q}</div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

// Line 3: the manual loop as a small illustrated story: ask → manager types → Excel fills → envelope flies back → days pass.
const ManualLoop: React.FC<{ stepAt: number[] }> = ({ stepAt }) => {
  const frame = useCurrentFrame();
  const [ask, mgr, xls, mail] = stepAt;
  const k = (f0: number, d = 12) => Easing.out(Easing.cubic)(interpolate(frame, [f0, f0 + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const sp = (f0: number) => spring({ frame: frame - f0, fps: 30, config: { damping: 13 } });
  // Buyer and the question bubble.
  const qIn = sp(ask - 4);
  const qFly = k(mgr - 6, 16); // the question flies into the monitor
  const qx = 300 + (1080 - 300) * qFly, qy = 300 - 120 * Math.sin(Math.PI * qFly) + (430 - 300) * qFly;
  // Manager typing.
  const typing = frame >= mgr && frame < xls + 20;
  const keyLit = (i: number) => (typing && Math.floor(frame / 3 + i * 7) % 5 === 0 ? 1 : 0);
  // Excel rows filling on the monitor.
  const rows = 6, cols = 5;
  const fill = interpolate(frame, [xls, xls + 30], [0, rows * cols], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // The envelope: pops from the monitor, closes, flies to the buyer.
  const envIn = sp(mail - 6);
  const fly = Easing.inOut(Easing.cubic)(interpolate(frame, [mail + 12, mail + 42], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const ex0 = 1080, ey0 = 470, ex1 = 330, ey1 = 470;
  const ex = ex0 + (ex1 - ex0) * fly, ey = ey0 + (ey1 - ey0) * fly - 260 * Math.sin(Math.PI * fly);
  const flap = k(mail + 2, 8);
  // Days passing, then a new question.
  const clockIn = sp(mail + 16);
  const hand = interpolate(frame, [mail + 16, mail + 60], [0, 720 * 3], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const again = sp(mail + 46);
  const title = useAppear(0, 14);
  return (
    <AbsoluteFill>
      <Background tint={T.ink} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 110, textAlign: 'center', ...WIDE, fontWeight: 850, fontSize: 50, color: T.ink, opacity: title }}>Until now: every question, by hand</div>
      <div style={{ position: 'absolute', inset: 0, transform: 'translate(40px, 40px) scale(1.22)', transformOrigin: '50% 50%' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        {/* Buyer */}
        <g transform="translate(300 560)">
          <circle cx={0} cy={-70} r={42} fill={T.boughtPill} stroke={T.bought} strokeWidth={4} />
          <circle cx={-14} cy={-76} r={4} fill={T.ink} /><circle cx={14} cy={-76} r={4} fill={T.ink} />
          <path d={frame > mail + 40 && frame < mail + 60 ? 'M -14 -56 Q 0 -44 14 -56' : 'M -12 -54 L 12 -54'} stroke={T.ink} strokeWidth={4} fill="none" strokeLinecap="round" />
          <rect x={-60} y={-22} width={120} height={110} rx={50} fill={T.bought} />
          <text x={0} y={130} textAnchor="middle" style={{ font: `700 26px ${FONT}`, fill: T.ink }}>Buyer or seller</text>
        </g>
        {/* Desk, monitor, keyboard, manager */}
        <line x1={700} y1={650} x2={1420} y2={650} stroke={T.lineStrong} strokeWidth={8} strokeLinecap="round" />
        <rect x={900} y={360} width={360} height={240} rx={16} fill={T.ink} />
        <rect x={914} y={374} width={332} height={196} rx={8} fill={T.surface} />
        <rect x={1060} y={600} width={40} height={36} fill={T.inkSoft} />
        <rect x={930} y={618} width={300} height={22} rx={6} fill={T.line} />
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x={938 + i * 29} y={622} width={24} height={14} rx={3} fill={keyLit(i) ? T.bought : T.lineStrong} />)}
        <g transform="translate(790 560)">
          <circle cx={0} cy={-80} r={40} fill="#F3E3D3" stroke={T.ink} strokeWidth={4} />
          <circle cx={12} cy={-84} r={4} fill={T.ink} />
          <rect x={-56} y={-34} width={112} height={124} rx={46} fill={T.ink} />
          <rect x={30} y={10} width={110} height={18} rx={9} fill={T.ink} transform={`rotate(${typing ? Math.sin(frame / 2) * 6 : 0} 30 19)`} />
          <text x={0} y={130} textAnchor="middle" style={{ font: `700 26px ${FONT}`, fill: T.ink }}>Account manager</text>
        </g>
        {/* Screen content: typing dots, then the spreadsheet filling */}
        {frame >= mgr && frame < xls ? [0, 1, 2].map((i) => <circle key={i} cx={1050 + i * 30} cy={472} r={9} fill={T.inkSoft} opacity={0.3 + 0.7 * ((Math.floor(frame / 6) + i) % 3 === 0 ? 1 : 0)} />) : null}
        {frame >= xls ? (
          <g>
            <rect x={914} y={374} width={332} height={34} fill={T.gain} />
            <text x={930} y={398} style={{ font: `700 18px ${FONT}`, fill: 'white' }}>traffic_export.xlsx</text>
            {Array.from({ length: rows * cols }, (_, i) => {
              const r = Math.floor(i / cols), c = i % cols;
              return <rect key={i} x={926 + c * 63} y={418 + r * 24} width={56} height={16} rx={3} fill={i < fill ? (c === 0 ? T.lineStrong : '#CFE8D8') : T.surfaceSub} />;
            })}
          </g>
        ) : null}
        {/* Days passing */}
        <g transform={`translate(1560 420) scale(${clockIn})`} opacity={clockIn}>
          <circle r={70} fill={T.surface} stroke={T.ink} strokeWidth={6} />
          <line x1={0} y1={0} x2={0} y2={-46} stroke={T.ink} strokeWidth={6} strokeLinecap="round" transform={`rotate(${hand})`} />
          <line x1={0} y1={0} x2={30} y2={0} stroke={T.ink} strokeWidth={6} strokeLinecap="round" transform={`rotate(${hand / 12})`} />
          <text y={120} textAnchor="middle" style={{ ...WIDE, font: `800 30px ${FONT}`, fill: T.ink }}>2 days later</text>
        </g>
      </svg>
      {/* The question bubble, then a new one */}
      {qFly < 1 ? (
        <div style={{ position: 'absolute', left: qx - 30, top: qy - 40, opacity: qIn * (1 - qFly * 0.6), transform: `scale(${(0.7 + 0.3 * qIn) * (1 - 0.6 * qFly)})`, transformOrigin: '0 100%' }}>
          <div style={{ background: T.surface, borderRadius: '20px 20px 20px 4px', padding: '14px 22px', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, font: `600 26px ${FONT}`, color: T.ink, whiteSpace: 'nowrap' }}>When does our traffic peak?</div>
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: 270, top: 260, opacity: again, transform: `scale(${0.7 + 0.3 * again})`, transformOrigin: '0 100%' }}>
        <div style={{ background: T.boughtPill, borderRadius: '20px 20px 20px 4px', padding: '14px 22px', font: `600 26px ${FONT}`, color: T.boughtPillInk, whiteSpace: 'nowrap' }}>Thanks! And by country?</div>
      </div>
      {/* Envelope */}
      {frame >= mail - 6 && fly < 1 ? (
        <svg width={120} height={84} viewBox="0 0 120 84" style={{ position: 'absolute', left: ex - 60, top: ey - 42, opacity: envIn, transform: `scale(${0.6 + 0.4 * envIn}) rotate(${-14 * Math.sin(Math.PI * fly)}deg)`, filter: 'drop-shadow(0 8px 14px rgba(22,24,42,.25))' }}>
          <rect x={2} y={2} width={116} height={80} rx={10} fill={T.soldPill} stroke={T.sold} strokeWidth={4} />
          <path d={`M 6 8 L 60 ${8 + 44 * flap} L 114 8`} fill="none" stroke={T.sold} strokeWidth={4} strokeLinejoin="round" />
        </svg>
      ) : null}
      {fly >= 1 ? <div style={{ position: 'absolute', left: 345, top: 395, width: 40, height: 28, borderRadius: 5, background: T.soldPill, border: `3px solid ${T.sold}`, opacity: 1 - again * 0.4 }} /> : null}
      </div>
    </AbsoluteFill>
  );
};

// The closing joke: the manager leans back, the spreadsheet turns into a palm tree.
const ManagerRelax: React.FC<{ palmAt: number; shadesAt: number }> = ({ palmAt, shadesAt }) => {
  const frame = useCurrentFrame();
  const enter = useAppear(0, 12);
  const lean = Easing.inOut(Easing.cubic)(interpolate(frame, [6, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const palm = spring({ frame: frame - palmAt, fps: 30, config: { damping: 12 } });
  const shades = spring({ frame: frame - shadesAt, fps: 30, config: { damping: 11 } });
  const sway = Math.sin(frame / 9) * 4;
  return (
    <AbsoluteFill>
      <Background tint={T.sold} />
      <div style={{ position: 'absolute', inset: 0, opacity: enter, transform: 'translate(0px, 30px) scale(1.3)', transformOrigin: '50% 50%' }}>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
          <circle cx={1340} cy={300} r={60 * palm} fill={T.soldTint} />
          <line x1={700} y1={650} x2={1300} y2={650} stroke={T.lineStrong} strokeWidth={8} strokeLinecap="round" />
          <rect x={900} y={360} width={360} height={240} rx={16} fill={T.ink} />
          <rect x={914} y={374} width={332} height={196} rx={8} fill={palm > 0.05 ? '#E9F4FB' : T.surface} />
          {palm < 0.5 ? Array.from({ length: 24 }, (_, i) => <rect key={i} x={926 + (i % 4) * 78} y={390 + Math.floor(i / 4) * 28} width={70} height={18} rx={3} fill="#CFE8D8" opacity={1 - palm * 2} />) : null}
          <g transform={`translate(1080 570) scale(${palm})`}>
            <rect x={-166} y={-36} width={332} height={32} fill="#F6D9A3" />
            <path d="M -6 0 Q 6 -70 -4 -150" stroke="#8A5A1F" strokeWidth={14} fill="none" strokeLinecap="round" />
            <g transform={`rotate(${sway} -4 -150)`}>
              {[-70, -25, 20, 65, 110].map((r, i) => <path key={i} d="M -4 -150 q 40 -30 80 6" stroke={T.gain} strokeWidth={14} fill="none" strokeLinecap="round" transform={`rotate(${r} -4 -150)`} />)}
            </g>
          </g>
          <rect x={1060} y={600} width={40} height={36} fill={T.inkSoft} />
          <g transform={`translate(760 560) rotate(${-16 * lean} 0 60)`}>
            <circle cx={0} cy={-80} r={40} fill="#F3E3D3" stroke={T.ink} strokeWidth={4} />
            <path d="M -14 -62 Q 0 -50 14 -62" stroke={T.ink} strokeWidth={4} fill="none" strokeLinecap="round" />
            <g opacity={shades} transform={`translate(0 ${-30 * (1 - shades)})`}>
              <rect x={-30} y={-96} width={26} height={16} rx={6} fill={T.ink} /><rect x={4} y={-96} width={26} height={16} rx={6} fill={T.ink} />
              <line x1={-4} y1={-90} x2={4} y2={-90} stroke={T.ink} strokeWidth={4} />
            </g>
            <rect x={-56} y={-34} width={112} height={124} rx={46} fill={T.ink} />
            <path d="M -40 -10 Q -80 -60 -30 -110" stroke={T.ink} strokeWidth={18} fill="none" strokeLinecap="round" opacity={lean} />
          </g>
        </svg>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Timeline ----------
type Sent = { n: number; t0: number; t1: number; text: string; cs: number[]; src?: string };
const SPEED = 1.2;
const VO = (voJson as Sent[]).map((v) => ({ ...v, t0: v.t0 / SPEED, t1: v.t1 / SPEED, cs: v.cs.map((c) => c / SPEED) }));
const S_ = (n: number) => VO.find((v) => v.n === n)!;
const FPS = 30;

// Sections of the voice take, in order; chapter cards and pauses sit between them. Only these sentences are used.
type Section = { lines: number[]; before: 'none' | 'pause' | { chapter: React.ReactNode; tone?: PersonaId } };
const SECTIONS: Section[] = [
  { lines: [1, 3], before: 'none' },
  { lines: [4, 5], before: 'pause' },
  { lines: [8, 10, 13], before: { tone: 'exchange', chapter: <Chapter n={1} title="Exchange" sub="The whole market, one screen" colors={[T.bought, T.sold]} smooth /> } },
  { lines: [14, 15, 17, 18], before: { tone: 'buyer', chapter: <Chapter n={2} title="Buyer" sub="Its own spend, in its cabinet" colors={[T.bought]} /> } },
  { lines: [19, 20], before: { tone: 'seller', chapter: <Chapter n={3} title="Seller" sub="What its ad space earns" colors={[T.sold]} /> } },
  { lines: [22, 23], before: { chapter: <Chapter n={4} title="Both sides" sub="One company, two roles" colors={[T.sold, T.bought]} /> } },
  { lines: [24, 25], before: 'pause' },
  { lines: [26], before: 'pause' },
];
const CHAPTER = 40, PAUSE = 20, PERSONA_PAUSE = 22, LEAD = 8, JOIN = 9;

// Each sentence is cut from the take halfway into the silence around it, so no sound of a neighbour leaks in.
const ALL = VO.map((v) => v.n);
const cutOf = (n: number) => {
  const i = ALL.indexOf(n), s = VO[i], same = (o?: Sent) => (o && o.src === s.src ? o : undefined), prev = same(VO[i - 1]), next = same(VO[i + 1]);
  // Cut points come from the waveform: the middle of the real silence between two sentences of the take.
  const C = cutsJson as Record<string, { end: number; start: number }>;
  const a = prev ? C[`${prev.n}-${s.n}`].start : Math.max(0, s.t0 - 0.1);
  const b = next ? C[`${s.n}-${next.n}`].end : s.t1 + 0.3;
  return { a, b };
};
const G: Record<number, { a: number; b: number }> = {};
const AUDIO: { from: number; trimFrom: number; len: number; src: string }[] = [];
const CHAPTERS: { from: number; el: React.ReactNode; tone?: PersonaId }[] = [];
let cursorF = 0;
for (const sec of SECTIONS) {
  if (sec.before === 'pause') cursorF += sec === SECTIONS[1] ? 64 : PAUSE;
  else if (sec.before !== 'none') cursorF += PERSONA_PAUSE; // no chapter card: the voice names the persona, the screen just changes
  cursorF += LEAD;
  sec.lines.forEach((n, k) => {
    if (k > 0 && ALL.indexOf(n) !== ALL.indexOf(sec.lines[k - 1]) + 1) cursorF += JOIN;
    const { a, b } = cutOf(n), s = S_(n);
    AUDIO.push({ from: cursorF, trimFrom: Math.round(a * FPS), len: Math.round((b - a) * FPS), src: s.src === 'joke' ? 'vo4/joke12.mp3' : 'vo4/full12.mp3' });
    G[n] = { a: cursorF + Math.round((s.t0 - a) * FPS), b: cursorF + Math.round((s.t1 - a) * FPS) };
    cursorF += Math.round((b - a) * FPS);
  });
}
const END = cursorF + 80;

// Frame (relative to a scene start) where a word is spoken in sentence n.
const wordAt = (n: number, word: string, from = 0) => {
  const s = S_(n);
  const i = s.text.indexOf(word);
  if (i < 0) throw new Error(`"${word}" not in sentence ${n}`);
  return G[n].a + Math.round(s.cs[i] * FPS) - from;
};

type Ctx = { at: (n: number, word: string) => number; L: number[] };
type Scene = { lines: number[]; tone?: PersonaId; captions: string[]; el: (c: Ctx) => React.ReactNode };
const SCENES: Scene[] = [
  {
    tone: 'exchange', lines: [1], captions: ['The finance admin showed the exchange’s profit, but not why it was that much, where traffic was lost, or when we earned most.'],
    el: ({ at }) => <ProblemWhy qAt={[at(1, 'чому'), at(1, 'трафік'), at(1, 'годин')]} />,
  },
  {
    lines: [3], captions: ['Each time it was done by hand: the account manager exported Excel and emailed the reports.'],
    el: ({ at }) => <ManualLoopUI stepAt={[at(3, 'вручну'), at(3, 'менеджер'), at(3, 'Excel'), at(3, 'лист')]} />,
  },
  {
    lines: [4, 5], captions: ['So we built the Traffic section.', 'It is for all our personas: the exchange, buyers and sellers. Each sees only its own traffic.'],
    el: ({ at }) => <Intro chipAt={[at(5, 'біржі'), at(5, 'покупця'), at(5, 'продавця')]} />,
  },
  {
    tone: 'exchange', lines: [8], captions: ['Most requests drop at the first step: only 16% get a bid, so that is where to look.'],
    el: ({ at }) => { const s0 = at(8, 'Найбільше'); return <FunnelPanel rowAt={[s0, s0 + 8, s0 + 16, s0 + 24, s0 + 32]} hiAt={at(8, 'шістнадцять')} />; },
  },
  {
    lines: [10], captions: ['We earn most on Friday at 22:00 and least on Sunday at 08:00, so updates go out on Sunday morning.'],
    el: ({ at }) => <PeakLow peakAt={at(10, 'п\'ятницю')} lowAt={at(10, 'неділю')} conclAt={at(10, 'оновлення')} />,
  },
  { lines: [13], captions: ['If a company complains, the analyst opens its traffic straight from the financial report.'], el: () => <Drill /> },
  {
    tone: 'buyer', lines: [14, 15], captions: ['Now we log in as a buyer: a company that buys ads through the exchange, like Kinetic Video Ads.', 'In its cabinet it sees the same charts, but only for its own spend.'],
    el: ({ at }) => <PageShot persona="buyer" badge={[2, 'Buyer', 'Kinetic Video Ads']}
      keys={[{ f: 0, cam: overview(0, byH) }, { f: at(15, 'кабінеті'), cam: overview(0, byH) }, { f: at(15, 'графіки') + 10, cam: focus({ ...by.boxes.traffic, h: 560 }, byH, { max: 1.5 }) }]}
      moves={[{ f: at(14, 'Kinetic'), px: 1300, py: 22 }, { f: at(15, 'графіки') + 12, px: by.boxes.traffic.x + 180, py: by.boxes.traffic.y + 40 }]}
      pills={[{ at: at(14, 'Kinetic'), px: 1300, py: 22, text: 'Viewing as Kinetic Video Ads', dx: -260, dy: 70, until: at(15, 'кабінеті') }, { at: at(15, 'своїх'), px: by.boxes.traffic.x + 180, py: by.boxes.traffic.y + 40, text: 'Your traffic · own spend only', dx: 80, dy: -10 }]} />,
  },
  {
    lines: [17], captions: ['The heatmap shows it spends most on Friday at 22:00, so it knows when to raise bids.'],
    el: ({ at }) => <HeatHover persona="buyer" badge={[2, 'Buyer', 'own spend']} seq={[{ i: 0, f: at(17, 'хітмапи') }, { i: 3, f: at(17, 'п\'ятницю') }]} />,
  },
  {
    lines: [18], captions: ['It never sees the exchange’s margin or other companies. Left: the exchange’s view. Right: its own cabinet.'],
    el: ({ at }) => <Split aAt={at(18, 'ліворуч')} bAt={at(18, 'праворуч')} />,
  },
  {
    tone: 'seller', lines: [19, 20], captions: ['Next, a seller: a company that sells its ad space through the exchange, like Lumen Apps.', 'Its funnel shows that about 7 of every 100 requests get paid.'],
    el: ({ at }) => {
      const fl = { px: se.boxes.funnel.x + 120, py: funnelPillY(se.boxes.funnel) };
      return <PageShot persona="seller" badge={[3, 'Seller', 'Lumen Apps']}
        keys={[{ f: 0, cam: overview(0, seH) }, { f: at(20, 'Його'), cam: focus(se.boxes.funnel, seH) }]}
        moves={[{ f: at(19, 'Lumen'), px: 1300, py: 22 }, { f: at(20, 'сім'), ...fl }]}
        pills={[{ at: at(19, 'Lumen'), px: 1300, py: 22, text: 'Viewing as Lumen Apps', dx: -240, dy: 70, until: at(20, 'Його') }, { at: at(20, 'сім'), ...fl, text: 'Fill rate 7.2% · about 7 in 100 requests get paid', dx: 80, dy: 56 }]} />;
    },
  },
  {
    lines: [22, 23], captions: ['Some companies both buy and sell ads, like Vertex Sports.', 'For them, the cabinet has a switch to look at one role at a time.'],
    el: ({ at }) => <PageShot persona="seller" file="both-seller-full.png" badge={[4, 'Both sides', 'Vertex Sports']}
      swap={{ file: 'both-buyer-full.png', at: at(23, 'перемикач') + 10 }}
      keys={[{ f: 0, cam: overview(both.traffic.y - 300, both.page.height) }, { f: 30, cam: focus({ ...both.traffic, y: both.traffic.y - 10, h: 640 }, both.page.height, { max: 1.5 }) }]}
      moves={[{ f: at(22, 'купують'), px: both.toBuyer.x - 60, py: both.toBuyer.y + both.toBuyer.h / 2 }, { f: at(23, 'перемикач') + 8, px: both.toBuyer.x + both.toBuyer.w / 2, py: both.toBuyer.y + both.toBuyer.h / 2, press: true }]}
      pills={[{ at: at(22, 'купують'), px: both.toBuyer.x, py: both.toBuyer.y + both.toBuyer.h / 2, text: 'As a seller  |  As a buyer', dx: -120, dy: -70, until: at(23, 'перемикач') + 4 }]} />,
  },
  {
    tone: 'exchange', lines: [24], captions: ['The exchange, buyers and sellers ask different questions: where traffic is lost, what sells, when to bid.'],
    el: ({ at }) => <Finale steps={[0, at(24, 'покупця'), at(24, 'продавця')]} chipAt={[at(24, 'губиться'), at(24, 'продається'), at(24, 'ставки')]} />,
  },
  { lines: [25], captions: ['Now they find the answers in the admin on demand, without asking the account manager.'], el: () => <Intro ending /> },
  { lines: [26], captions: ['Thanks for watching. And the account manager now opens Excel only for the holiday budget.'], el: ({ at }) => <BeachUI rowsAt={at(26, 'Excel')} seaAt={at(26, 'бюджету')} oooAt={at(26, 'відпустку')} /> },
];

// Scene i runs from its first sentence (minus a short lead) to the next scene's start, or to its chapter card.
const chapterStarts = CHAPTERS.map((c) => c.from);
const PLAN = SCENES.map((sc, i) => {
  const start = Math.max(0, G[sc.lines[0]].a - LEAD);
  const nextStart = i + 1 < SCENES.length ? Math.max(0, G[SCENES[i + 1].lines[0]].a - LEAD) : END;
  const chap = chapterStarts.find((c) => c > start && c < nextStart);
  return { start, end: chap ?? nextStart };
});
export const TOTAL = END;

export const TrafficDemo: React.FC = () => {
  let tone: PersonaId = 'exchange';
  return (
    <AbsoluteFill style={{ background: T.ground, fontFamily: FONT }}>
      <FontLoader />
      {SCENES.map((sc, i) => {
        const { start, end } = PLAN[i];
        const dur = end - start;
        if (sc.tone) tone = sc.tone;
        const ctx: Ctx = { at: (n, w) => wordAt(n, w, start), L: sc.lines.map((n) => G[n].a - start) };
        return (
          <Sequence key={`s${i}`} from={start} durationInFrames={dur}>
            <ToneProvider value={tone}>
              <Fade dur={dur} inF={8} outF={8}>
                {sc.el(ctx)}
                {sc.lines.map((n, k) => (
                  <Caption key={n} text={sc.captions[k]} from={G[n].a - start} to={Math.min(dur - 2, (k + 1 < sc.lines.length ? G[sc.lines[k + 1]].a : G[n].b + 14) - start)} />
                ))}
              </Fade>
            </ToneProvider>
          </Sequence>
        );
      })}
      {CHAPTERS.map((c, i) => (
        <Sequence key={`c${i}`} from={c.from} durationInFrames={CHAPTER + 4}>
          <ToneProvider value={c.tone ?? 'exchange'}>{c.el}</ToneProvider>
        </Sequence>
      ))}
      {AUDIO.map((a, i) => (
        <Sequence key={`a${i}`} from={a.from} durationInFrames={a.len} layout="none">
          <Audio src={staticFile(a.src)} startFrom={a.trimFrom} endAt={a.trimFrom + a.len}
            volume={(f) => interpolate(f, [0, 1, a.len - 2, a.len], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
