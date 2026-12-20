// Visual kit in DevDigest's own dark design language (client/src/vendor/ui/styles.css, [data-theme="dark"]):
// near-black ground, #141414 surfaces, #ededed ink, blue accent, green ok, red crit, amber warn.
// Adapted from .claude/skills/feature-demo-video/templates/kit.tsx.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export type Box = { x: number; y: number; w: number; h: number };
export type Cam = { cx: number; cy: number; s: number };
export type Key = { f: number; cam: Cam };

// ---------- Tokens ----------
export const T = {
  ground: '#0a0a0a', surface: '#141414', elevated: '#1c1c1c', hover: '#242424',
  line: '#2a2a2a', lineStrong: '#3a3a3a', ink: '#ededed', secondary: '#999999', muted: '#6a6a6a',
  accent: '#3b82f6', accentText: '#93bbfc', accentBg: 'rgba(59,130,246,0.14)',
  ok: '#10b981', okBg: 'rgba(16,185,129,0.14)', crit: '#ef4444', critBg: 'rgba(239,68,68,0.14)',
  warn: '#f59e0b', warnBg: 'rgba(245,158,11,0.14)',
};
export const FONT = "'Inter', 'Noto Sans', 'Ubuntu Sans', system-ui, sans-serif";
export const MONO = "'JetBrains Mono', 'Ubuntu Sans Mono', 'DejaVu Sans Mono', monospace";
export const PAGE_W = 1440;

export type ToneId = 'accent' | 'ok' | 'crit' | 'warn';
export const TONE: Record<ToneId, { main: string; bg: string; ink: string }> = {
  accent: { main: T.accent, bg: '#13233f', ink: T.accentText },
  ok: { main: T.ok, bg: '#0d2a21', ink: '#6ee7b7' },
  crit: { main: T.crit, bg: '#341515', ink: '#fca5a5' },
  warn: { main: T.warn, bg: '#33240a', ink: '#fcd34d' },
};

// ---------- Camera over a screenshot (page coordinates, 1440 wide) ----------
export const WIN = { left: 190, top: 36, w: 1540, h: 830, bar: 34 };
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
      const t = ease((frame - a.f) / Math.max(1, b.f - a.f));
      return { cx: a.cam.cx + (b.cam.cx - a.cam.cx) * t, cy: a.cam.cy + (b.cam.cy - a.cam.cy) * t, s: Math.exp(Math.log(a.cam.s) + (Math.log(b.cam.s) - Math.log(a.cam.s)) * t) };
    }
  }
  return keys[keys.length - 1].cam;
}
export function project(cam: Cam, x: number, y: number) {
  return { x: WIN.left + WIN.w / 2 + (x - cam.cx) * cam.s, y: WIN.top + WIN.bar + WIN.h / 2 + (y - cam.cy) * cam.s };
}

// ---------- Surfaces ----------
export const Background: React.FC<{ tint?: string }> = ({ tint = T.accent }) => {
  const frame = useCurrentFrame();
  const a = Math.sin(frame / 70) * 60, b = Math.cos(frame / 90) * 50;
  return (
    <AbsoluteFill style={{ background: T.ground, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 1200, height: 1200, borderRadius: '50%', left: -460 + a, top: -620 + b, background: `radial-gradient(circle, ${tint}33, transparent 62%)`, filter: 'blur(30px)' }} />
      <div style={{ position: 'absolute', width: 1100, height: 1100, borderRadius: '50%', right: -420 - a, bottom: -640 - b, background: `radial-gradient(circle, ${T.ok}22, transparent 62%)`, filter: 'blur(30px)' }} />
      <div style={{ position: 'absolute', inset: 0, backgroundImage: `radial-gradient(${T.lineStrong} 1.2px, transparent 1.3px)`, backgroundSize: '28px 28px', opacity: 0.45, maskImage: 'linear-gradient(to bottom, black, transparent 85%)' }} />
    </AbsoluteFill>
  );
};

export const SHADOW = '0 1px 2px rgba(0,0,0,.5), 0 28px 70px rgba(0,0,0,.6)';

export const BrowserWindow: React.FC<{ title?: string; children: React.ReactNode }> = ({ title = 'DevDigest · Skills Lab', children }) => (
  <div style={{ position: 'absolute', left: WIN.left, top: WIN.top, width: WIN.w, height: WIN.h + WIN.bar, borderRadius: 16, overflow: 'hidden', background: T.surface, boxShadow: SHADOW, border: `1px solid ${T.lineStrong}` }}>
    <div style={{ height: WIN.bar, background: T.elevated, borderBottom: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px' }}>
      {[0, 1, 2].map((i) => <div key={i} style={{ width: 11, height: 11, borderRadius: 6, background: T.lineStrong }} />)}
      <div style={{ marginLeft: 20, color: T.secondary, font: `500 14px ${FONT}` }}>{title}</div>
    </div>
    <div style={{ position: 'relative', width: WIN.w, height: WIN.h, overflow: 'hidden', background: T.ground }}>{children}</div>
  </div>
);

export const PageCam: React.FC<{ file: string; cam: Cam; opacity?: number }> = ({ file, cam, opacity = 1 }) => (
  <Img src={staticFile(`shots/${file}`)} style={{ position: 'absolute', left: WIN.w / 2 - cam.cx * cam.s, top: WIN.h / 2 - cam.cy * cam.s, width: PAGE_W * cam.s, opacity }} />
);

export function useAppear(at: number, dur = 18) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping: 16, stiffness: 150 }, durationInFrames: dur });
}

// ---------- Annotations ----------
export const Pill: React.FC<{ x: number; y: number; text: React.ReactNode; at: number; dx?: number; dy?: number; until?: number; tone?: ToneId }> = ({ x, y, text, at, dx = 70, dy = -50, until, tone = 'accent' }) => {
  const frame = useCurrentFrame();
  const c = TONE[tone];
  const p = useAppear(at);
  const out = until === undefined ? 1 : interpolate(frame, [until, until + 8], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (p <= 0.001 || out <= 0) return null;
  const lx = x + dx * p, ly = y + dy * p;
  const pulse = 1 + 0.25 * Math.max(0, Math.sin((frame - at) / 6)) * Math.max(0, 1 - (frame - at) / 40);
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: out, pointerEvents: 'none' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <line x1={x} y1={y} x2={lx} y2={ly} stroke={c.main} strokeWidth={2.5} strokeLinecap="round" opacity={p} />
        <circle cx={x} cy={y} r={14 * p * pulse} fill={`${c.main}33`} stroke={c.main} strokeWidth={2.5} />
        <circle cx={x} cy={y} r={4.5 * p} fill={c.main} />
      </svg>
      <div style={{
        position: 'absolute', left: lx, top: ly, transform: `translate(${dx >= 0 ? '0' : '-100%'}, -50%) scale(${0.85 + 0.15 * p})`,
        transformOrigin: dx >= 0 ? 'left center' : 'right center', background: c.bg, color: c.ink, borderRadius: 999,
        padding: '11px 22px', font: `650 25px ${FONT}`, whiteSpace: 'nowrap', opacity: p,
        boxShadow: `0 0 0 1.5px ${c.main}80, 0 12px 28px rgba(0,0,0,.5)`,
      }}>
        {text}
      </div>
    </div>
  );
};

// A soft ring around a region of the page (page coordinates), riding the camera.
export const Ring: React.FC<{ cam: Cam; box: Box; at: number; until?: number; tone?: ToneId }> = ({ cam, box, at, until, tone = 'accent' }) => {
  const frame = useCurrentFrame();
  const p = useAppear(at);
  const out = until === undefined ? 1 : interpolate(frame, [until, until + 8], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (p <= 0.001 || out <= 0) return null;
  const a = project(cam, box.x, box.y), b = project(cam, box.x + box.w, box.y + box.h);
  const c = TONE[tone].main;
  return <div style={{ position: 'absolute', left: a.x - 6, top: a.y - 6, width: b.x - a.x + 12, height: b.y - a.y + 12, borderRadius: 12, border: `3px solid ${c}`, boxShadow: `0 0 0 6px ${c}26, 0 0 40px ${c}55`, opacity: p * out }} />;
};

export const Caption: React.FC<{ text: string; from: number; to: number; tone?: ToneId }> = ({ text, from, to, tone = 'accent' }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [from, from + 10, to - 8, to], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (o <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, display: 'flex', justifyContent: 'center', opacity: o, transform: `translateY(${(1 - o) * 14}px)` }}>
      <div style={{ display: 'flex', alignItems: 'stretch', maxWidth: 1500, background: T.elevated, borderRadius: 14, overflow: 'hidden', boxShadow: SHADOW, border: `1px solid ${T.lineStrong}` }}>
        <div style={{ width: 8, background: TONE[tone].main }} />
        <div style={{ color: T.ink, font: `500 30px/1.3 ${FONT}`, padding: '14px 30px 14px 24px' }}>{text}</div>
      </div>
    </div>
  );
};

export const StepBadge: React.FC<{ n: number; label: string; sub?: string; tone?: ToneId }> = ({ n, label, sub, tone = 'accent' }) => {
  const p = useAppear(4);
  return (
    <div style={{ position: 'absolute', left: WIN.left + 24, top: WIN.top + WIN.bar + 20, display: 'flex', alignItems: 'center', gap: 12, background: T.elevated, borderRadius: 999, padding: '8px 22px 8px 8px', opacity: p, transform: `translateX(${(1 - p) * -30}px)`, boxShadow: SHADOW, border: `1px solid ${T.lineStrong}` }}>
      <div style={{ width: 38, height: 38, borderRadius: 19, background: TONE[tone].main, color: 'white', font: `800 20px ${FONT}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{n}</div>
      <div style={{ color: T.ink, font: `750 22px ${FONT}` }}>{label}</div>
      {sub ? <div style={{ color: T.secondary, font: `500 21px ${FONT}` }}>{sub}</div> : null}
    </div>
  );
};

export const Cursor: React.FC<{ x: number; y: number; press?: number }> = ({ x, y, press = 0 }) => (
  <svg width={34} height={40} viewBox="0 0 17 20" style={{ position: 'absolute', left: x - 3, top: y - 2, transform: `scale(${1 - press * 0.12})`, filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.6))' }}>
    <path d="M1 1 L1 16 L5 12.5 L8 19 L10.6 17.8 L7.7 11.5 L13 11.5 Z" fill="white" stroke="#111" strokeWidth={1.1} strokeLinejoin="round" />
  </svg>
);

export const Fade: React.FC<{ dur: number; children: React.ReactNode; inF?: number; outF?: number }> = ({ dur, children, inF = 10, outF = 10 }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, inF, dur - outF, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

// A small product-style window for drawn scenes (UI cards).
export const UiCard: React.FC<{ title: string; icon?: string; style?: React.CSSProperties; children: React.ReactNode }> = ({ title, icon, style, children }) => (
  <div style={{ position: 'absolute', background: T.surface, border: `1px solid ${T.lineStrong}`, borderRadius: 14, boxShadow: SHADOW, overflow: 'hidden', ...style }}>
    <div style={{ height: 40, background: T.elevated, borderBottom: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px', color: T.secondary, font: `600 16px ${FONT}` }}>
      {icon ? <span style={{ color: T.accentText }}>{icon}</span> : null}{title}
    </div>
    <div style={{ padding: 20 }}>{children}</div>
  </div>
);
