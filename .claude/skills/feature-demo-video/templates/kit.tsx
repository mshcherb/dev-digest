// Visual kit in the product's own design language (ui/src/design/tokens.css): light ground, white cards,
// ink text, ultramarine for buyers, saffron for sellers, Archivo with its wide axis for headings.
import React, { createContext, useContext, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export type Box = { x: number; y: number; w: number; h: number };
export type Cam = { cx: number; cy: number; s: number };
export type Key = { f: number; cam: Cam };

// ---------- Tokens ----------
export const T = {
  ground: '#EEF0F4', surface: '#FFFFFF', ink: '#16182A', secondary: '#555B6E', inkSoft: '#454B5F',
  line: '#E1E4EB', lineStrong: '#C5CAD6', surfaceSub: '#F7F8FB',
  bought: '#3B2FE3', boughtTint: '#C9C5F8', boughtPill: '#E3E0FF', boughtPillInk: '#2A20B8',
  sold: '#E8970C', soldTint: '#F6D9A3', soldPill: '#FCE6BC', soldPillInk: '#6E4300',
  gain: '#1B7A43',
};
export const FONT = "'Archivo', system-ui, sans-serif";
export const WIDE: React.CSSProperties = { fontFamily: FONT, fontStretch: '125%' };
export const PAGE_W = 1440;

export type PersonaId = 'exchange' | 'buyer' | 'seller';
export const TONES: Record<PersonaId, { main: string; pill: string; pillInk: string; ramp: [string, string]; tint: string; label: string }> = {
  exchange: { main: T.ink, pill: T.surface, pillInk: T.ink, ramp: ['#E6E8EE', T.ink], tint: '#C5CAD6', label: 'Exchange' },
  buyer: { main: T.bought, pill: T.boughtPill, pillInk: T.boughtPillInk, ramp: ['#ECEAFF', T.bought], tint: T.boughtTint, label: 'Buyer' },
  seller: { main: T.sold, pill: T.soldPill, pillInk: T.soldPillInk, ramp: ['#FCF1DC', T.sold], tint: T.soldTint, label: 'Seller' },
};
export const COLORS: Record<PersonaId, string> = { exchange: T.ink, buyer: T.bought, seller: T.sold };

const ToneCtx = createContext<PersonaId>('exchange');
export const ToneProvider = ToneCtx.Provider;
export const useTone = () => TONES[useContext(ToneCtx)];

// ---------- Font ----------
export const FontLoader: React.FC = () => {
  const [handle] = useState(() => delayRender('Archivo'));
  const [started, setStarted] = useState(false);
  if (!started) {
    setStarted(true);
    const faces = ['archivo-latin.woff2', 'archivo-latin-ext.woff2'].map(
      (f) => new FontFace('Archivo', `url(${staticFile(`fonts/${f}`)}) format('woff2')`, { weight: '100 900', stretch: '62% 125%' }),
    );
    Promise.all(faces.map((f) => f.load())).then((loaded) => { loaded.forEach((f) => document.fonts.add(f)); continueRender(handle); });
  }
  return null;
};

// ---------- Camera over a full-page screenshot ----------
export const WIN = { left: 190, top: 40, w: 1540, h: 830, bar: 34 };
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));

export function focus(box: Box, pageH: number, { pad = 36, max = 1.9 } = {}): Cam {
  const s = Math.min(WIN.w / (box.w + 2 * pad), WIN.h / (box.h + 2 * pad), max);
  const hw = WIN.w / 2 / s, hh = WIN.h / 2 / s;
  return { s, cx: clamp(box.x + box.w / 2, hw, PAGE_W - hw), cy: clamp(box.y + box.h / 2, hh, pageH - hh) };
}
export function overview(y: number, pageH: number): Cam {
  const s = WIN.w / PAGE_W;
  const hh = WIN.h / 2 / s;
  return { s, cx: PAGE_W / 2, cy: clamp(y + hh, hh, pageH - hh) };
}
const ease = Easing.inOut(Easing.cubic);
export function camAt(frame: number, keys: Key[]): Cam {
  if (frame <= keys[0].f) return keys[0].cam;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (frame <= b.f) {
      const t = ease((frame - a.f) / (b.f - a.f));
      return { cx: a.cam.cx + (b.cam.cx - a.cam.cx) * t, cy: a.cam.cy + (b.cam.cy - a.cam.cy) * t, s: Math.exp(Math.log(a.cam.s) + (Math.log(b.cam.s) - Math.log(a.cam.s)) * t) };
    }
  }
  return keys[keys.length - 1].cam;
}
export function project(cam: Cam, x: number, y: number) {
  return { x: WIN.left + WIN.w / 2 + (x - cam.cx) * cam.s, y: WIN.top + WIN.bar + WIN.h / 2 + (y - cam.cy) * cam.s };
}

// ---------- Surfaces ----------
// The site's ground with two slow, soft colour fields and a dotted chart-grid texture.
export const Background: React.FC<{ tint?: string }> = ({ tint }) => {
  const frame = useCurrentFrame();
  const a = Math.sin(frame / 70) * 60, b = Math.cos(frame / 90) * 50;
  return (
    <AbsoluteFill style={{ background: T.ground, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 1100, height: 1100, borderRadius: '50%', left: -380 + a, top: -520 + b, background: `radial-gradient(circle, ${T.boughtTint}cc, transparent 65%)`, filter: 'blur(20px)' }} />
      <div style={{ position: 'absolute', width: 1000, height: 1000, borderRadius: '50%', right: -360 - a, bottom: -560 - b, background: `radial-gradient(circle, ${T.soldTint}d9, transparent 65%)`, filter: 'blur(20px)' }} />
      {tint ? <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(900px 500px at 50% 100%, ${tint}22, transparent 70%)` }} /> : null}
      <div style={{ position: 'absolute', inset: 0, backgroundImage: `radial-gradient(${T.lineStrong} 1.2px, transparent 1.3px)`, backgroundSize: '28px 28px', opacity: 0.55, maskImage: 'linear-gradient(to bottom, black, transparent 85%)' }} />
    </AbsoluteFill>
  );
};

const SHADOW = '0 1px 2px rgba(22,24,42,.06), 0 24px 60px rgba(22,24,42,.14)';
export const CARD_SHADOW = SHADOW;

export const BrowserWindow: React.FC<{ title?: string; children: React.ReactNode }> = ({ title = 'AdExchange · Finance', children }) => (
  <div style={{ position: 'absolute', left: WIN.left, top: WIN.top, width: WIN.w, height: WIN.h + WIN.bar, borderRadius: 16, overflow: 'hidden', background: T.surface, boxShadow: SHADOW, border: `1px solid ${T.line}` }}>
    <div style={{ height: WIN.bar, background: T.surfaceSub, borderBottom: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px' }}>
      {[0, 1, 2].map((i) => <div key={i} style={{ width: 11, height: 11, borderRadius: 6, background: T.lineStrong }} />)}
      <div style={{ marginLeft: 20, color: T.secondary, font: `500 14px ${FONT}` }}>{title}</div>
    </div>
    <div style={{ position: 'relative', width: WIN.w, height: WIN.h, overflow: 'hidden', background: T.ground }}>{children}</div>
  </div>
);

export const PageCam: React.FC<{ file: string; cam: Cam }> = ({ file, cam }) => (
  <Img src={staticFile(`shots/${file}`)} style={{ position: 'absolute', left: WIN.w / 2 - cam.cx * cam.s, top: WIN.h / 2 - cam.cy * cam.s, width: PAGE_W * cam.s }} />
);

export function useAppear(at: number, dur = 18) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping: 16, stiffness: 150 }, durationInFrames: dur });
}

// ---------- Annotations ----------
export const Pill: React.FC<{ x: number; y: number; text: React.ReactNode; at: number; dx?: number; dy?: number; until?: number }> = ({ x, y, text, at, dx = 70, dy = -50, until }) => {
  const frame = useCurrentFrame();
  const tone = useTone();
  const p = useAppear(at);
  const out = until === undefined ? 1 : interpolate(frame, [until, until + 8], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (p <= 0.001) return null;
  const lx = x + dx * p, ly = y + dy * p;
  const pulse = 1 + 0.25 * Math.max(0, Math.sin((frame - at) / 6)) * Math.max(0, 1 - (frame - at) / 40);
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: out, pointerEvents: 'none' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <line x1={x} y1={y} x2={lx} y2={ly} stroke={tone.main} strokeWidth={2.5} strokeLinecap="round" opacity={p} />
        <circle cx={x} cy={y} r={14 * p * pulse} fill={`${tone.main}22`} stroke={tone.main} strokeWidth={2.5} />
        <circle cx={x} cy={y} r={4.5 * p} fill={tone.main} />
      </svg>
      <div style={{
        position: 'absolute', left: lx, top: ly, transform: `translate(${dx >= 0 ? '0' : '-100%'}, -50%) scale(${0.85 + 0.15 * p})`,
        transformOrigin: dx >= 0 ? 'left center' : 'right center', background: tone.pill, color: tone.pillInk, borderRadius: 999,
        padding: '11px 22px', font: `650 25px ${FONT}`, whiteSpace: 'nowrap', opacity: p,
        boxShadow: `0 0 0 1.5px ${tone.main}40, 0 12px 28px rgba(22,24,42,.16)`,
      }}>
        {text}
      </div>
    </div>
  );
};

export const Caption: React.FC<{ text: string; from: number; to: number }> = ({ text, from, to }) => {
  const frame = useCurrentFrame();
  const tone = useTone();
  const o = interpolate(frame, [from, from + 10, to - 8, to], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (o <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 40, display: 'flex', justifyContent: 'center', opacity: o, transform: `translateY(${(1 - o) * 14}px)` }}>
      <div style={{ display: 'flex', alignItems: 'stretch', maxWidth: 1500, background: T.surface, borderRadius: 14, overflow: 'hidden', boxShadow: SHADOW, border: `1px solid ${T.line}` }}>
        <div style={{ width: 8, background: tone.main }} />
        <div style={{ color: T.ink, font: `500 32px/1.3 ${FONT}`, padding: '16px 30px 16px 24px' }}>{text}</div>
      </div>
    </div>
  );
};

export const StepBadge: React.FC<{ n: number; label: string; sub?: string; color?: string }> = ({ n, label, sub }) => {
  const tone = useTone();
  const p = useAppear(4);
  return (
    <div style={{ position: 'absolute', left: WIN.left + 24, top: WIN.top + WIN.bar + 20, display: 'flex', alignItems: 'center', gap: 12, background: T.surface, borderRadius: 999, padding: '8px 22px 8px 8px', opacity: p, transform: `translateX(${(1 - p) * -30}px)`, boxShadow: SHADOW, border: `1px solid ${T.line}` }}>
      <div style={{ width: 38, height: 38, borderRadius: 19, background: tone.main, color: 'white', ...WIDE, fontWeight: 800, fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{n}</div>
      <div style={{ color: T.ink, ...WIDE, fontWeight: 750, fontSize: 22 }}>{label}</div>
      {sub ? <div style={{ color: T.secondary, font: `500 21px ${FONT}` }}>{sub}</div> : null}
    </div>
  );
};

export const Cursor: React.FC<{ x: number; y: number; press?: number }> = ({ x, y, press = 0 }) => (
  <svg width={34} height={40} viewBox="0 0 17 20" style={{ position: 'absolute', left: x - 3, top: y - 2, transform: `scale(${1 - press * 0.12})`, filter: 'drop-shadow(0 3px 6px rgba(22,24,42,.35))' }}>
    <path d="M1 1 L1 16 L5 12.5 L8 19 L10.6 17.8 L7.7 11.5 L13 11.5 Z" fill={T.ink} stroke="white" strokeWidth={1.3} strokeLinejoin="round" />
  </svg>
);

export const Fade: React.FC<{ dur: number; children: React.ReactNode; inF?: number; outF?: number }> = ({ dur, children, inF = 10, outF = 10 }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, inF, dur - outF, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

// ---------- Vector heatmap from the real cell values ----------
function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}
export const norm = (vals: number[]) => { const lo = Math.min(...vals), hi = Math.max(...vals); return vals.map((v) => (v - lo) / (hi - lo || 1)); };
export const rampColor = (p: PersonaId, t: number) => mix(TONES[p].ramp[0], TONES[p].ramp[1], Math.pow(t, 0.9));

// cells: 168 values in 0..1 (Mon 00 … Sun 23); color(i) gives each cell's colour; reveal(i) its 0..1 entrance.
export const HeatGrid: React.FC<{ cells: number[]; color: (i: number, t: number) => string; reveal?: (i: number) => number; cell?: number; gap?: number; labels?: boolean }> = ({ cells, color, reveal = () => 1, cell = 40, gap = 5, labels = true }) => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `${labels ? '56px ' : ''}repeat(24, ${cell}px)`, gap, alignItems: 'center' }}>
      {days.map((d, r) => (
        <React.Fragment key={d}>
          {labels ? <div style={{ font: `500 20px ${FONT}`, color: T.secondary }}>{d}</div> : null}
          {Array.from({ length: 24 }, (_, h) => {
            const i = r * 24 + h, rv = reveal(i);
            return <div key={h} style={{ width: cell, height: cell * 0.82, borderRadius: 6, background: color(i, cells[i]), opacity: rv, transform: `scale(${0.4 + 0.6 * rv})` }} />;
          })}
        </React.Fragment>
      ))}
      {labels ? <div /> : null}
      {labels ? Array.from({ length: 24 }, (_, h) => <div key={h} style={{ font: `500 17px ${FONT}`, color: T.secondary, textAlign: 'center' }}>{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</div>) : null}
    </div>
  );
};

// A cell colour between two personas' ramps: persona a at value va, persona b at value vb, mixed by k.
export function morphColor(a: PersonaId, va: number, b: PersonaId, vb: number, k: number) {
  const rgb = (s: string) => s.match(/\d+/g)!.map(Number);
  const ca = rgb(rampColor(a, va)), cb = rgb(rampColor(b, vb));
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * k)).join(',')})`;
}
