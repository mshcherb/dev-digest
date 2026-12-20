// Scene components: a camera shot over a captured screen, and the drawn scenes (old way, title, sign-off).
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { Background, BrowserWindow, Box, Cam, camAt, Cursor, FONT, Key, MONO, PageCam, Pill, project, Ring, SHADOW, StepBadge, T, TONE, ToneId, UiCard, useAppear, WIN } from './kit';

export type PillSpec = { at: number; px: number; py: number; text: React.ReactNode; dx?: number; dy?: number; until?: number; tone?: ToneId };
export type RingSpec = { at: number; box: Box; until?: number; tone?: ToneId };
export type Move = { f: number; px: number; py: number; press?: boolean };

// Camera shot over a full screenshot; pills, rings and the cursor take page coordinates and ride the zoom.
export const PageShot: React.FC<{
  file: string; keys: Key[]; pills?: PillSpec[]; rings?: RingSpec[]; moves?: Move[];
  swap?: { file: string; at: number; keys?: Key[] }; badge?: [number, string, string?]; tone?: ToneId;
}> = ({ file, keys, pills = [], rings = [], moves = [], swap, badge, tone = 'accent' }) => {
  const frame = useCurrentFrame();
  const swapped = swap ? frame >= swap.at : false;
  const activeKeys = swapped && swap?.keys ? swap.keys : keys;
  const cam: Cam = camAt(frame, activeKeys);
  const k = swap ? interpolate(frame, [swap.at, swap.at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  // Pills and rings are split by the swap: those before it belong to the first screen.
  const live = <X extends { at: number }>(xs: X[]) => xs.filter((x) => !swap || (x.at < swap.at ? frame < swap.at + 6 : true));
  return (
    <AbsoluteFill>
      <Background />
      <BrowserWindow>
        <PageCam file={file} cam={cam} opacity={1 - k} />
        {swap ? <PageCam file={swap.file} cam={cam} opacity={k} /> : null}
      </BrowserWindow>
      {live(rings).map((r, i) => <Ring key={`r${i}`} cam={cam} {...r} />)}
      {live(pills).map((p, i) => { const q = project(cam, p.px, p.py); return <Pill key={`p${i}`} x={q.x} y={q.y} text={p.text} at={p.at} dx={p.dx} dy={p.dy} until={p.until} tone={p.tone ?? tone} />; })}
      {moves.length ? <CursorPath cam={cam} moves={moves} /> : null}
      {badge ? <StepBadge n={badge[0]} label={badge[1]} sub={badge[2]} tone={tone} /> : null}
    </AbsoluteFill>
  );
};

const CursorPath: React.FC<{ cam: Cam; moves: Move[] }> = ({ cam, moves }) => {
  const frame = useCurrentFrame();
  const TRAVEL = 22;
  const first = moves[0];
  if (frame < first.f - TRAVEL - 6) return null;
  let px = first.px + 160, py = first.py + 120;
  let press = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const from = i === 0 ? { px: first.px + 160, py: first.py + 120 } : moves[i - 1];
    const t = interpolate(frame, [m.f - TRAVEL, m.f], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    if (frame >= m.f - TRAVEL) {
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      px = from.px + (m.px - from.px) * e; py = from.py + (m.py - from.py) * e;
    }
    if (m.press) press = Math.max(press, interpolate(frame, [m.f, m.f + 4, m.f + 10], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  }
  const q = project(cam, px, py);
  const o = interpolate(frame, [first.f - TRAVEL - 6, first.f - TRAVEL + 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, opacity: o }}><Cursor x={q.x} y={q.y} press={press} />{press > 0 ? <div style={{ position: 'absolute', left: q.x - 22, top: q.y - 22, width: 44, height: 44, borderRadius: 22, border: `2px solid ${T.accent}`, opacity: press, transform: `scale(${1 + press})` }} /> : null}</div>;
};

// ---------- Drawn scene: the old way ----------
const Line: React.FC<{ w: number; c?: string }> = ({ w, c = T.lineStrong }) => <div style={{ height: 12, width: w, borderRadius: 6, background: c, margin: '10px 0' }} />;

function typed(text: string, frame: number, at: number, cps = 1.6) {
  const n = Math.max(0, Math.min(text.length, Math.floor((frame - at) * cps)));
  return text.slice(0, n);
}

export const OldWay: React.FC<{ editAt: number; runAt: number; thinkAt: number; weekAt: number; silentAt: number; askAt: number }> = ({ editAt, runAt, thinkAt, weekAt, silentAt, askAt }) => {
  const frame = useCurrentFrame();
  const a = useAppear(editAt - 12), b = useAppear(runAt), c = useAppear(thinkAt), w = useAppear(weekAt), s = useAppear(silentAt), q = useAppear(askAt);
  const newLine = '+ Be stricter about style issues.';
  const dimOld = interpolate(frame, [weekAt, weekAt + 12], [1, 0.35], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const findings = [
    { sev: 'CRITICAL', c: T.crit, t: 'Off-by-one lets limit+1 requests through' },
    { sev: 'WARNING', c: T.warn, t: 'Invalid window string never resets' },
    { sev: 'WARNING', c: T.warn, t: 'Denied branch has no test' },
  ];
  return (
    <AbsoluteFill>
      <Background tint={T.warn} />
      <div style={{ position: 'absolute', inset: 0, transform: 'scale(1.12)', transformOrigin: '50% 45%' }}>
        <UiCard title="system-prompt.md · General Reviewer" icon="✎" style={{ left: 170, top: 150, width: 640, opacity: a * (silentAt <= frame ? 0.5 : 1), transform: `translateY(${(1 - a) * 30}px)` }}>
          <div style={{ font: `500 19px/1.6 ${MONO}`, color: T.secondary }}>
            <div># Role</div><div>You are a pragmatic senior engineer…</div><div># What to look for</div><div>1. Correctness &amp; logic</div>
            <div style={{ color: '#6ee7b7', background: TONE.ok.bg, borderRadius: 6, padding: '2px 6px', marginTop: 8, minHeight: 30 }}>{typed(newLine, frame, editAt)}<span style={{ opacity: frame % 20 < 10 && frame >= editAt ? 1 : 0 }}>▍</span></div>
          </div>
        </UiCard>
        <UiCard title="Review · PR #3843" icon="◎" style={{ left: 870, top: 210, width: 640, opacity: b, transform: `translateY(${(1 - b) * 30}px)` }}>
          {findings.map((f, i) => {
            const r = interpolate(frame, [runAt + 8 + i * 6, runAt + 16 + i * 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: `1px solid ${T.line}`, opacity: r * dimOld }}>
                <span style={{ font: `700 14px ${FONT}`, color: f.c, background: `${f.c}22`, borderRadius: 6, padding: '3px 8px' }}>{f.sev}</span>
                <span style={{ font: `500 19px ${FONT}`, color: T.ink }}>{f.t}</span>
              </div>
            );
          })}
          <div style={{ marginTop: 14, font: `600 18px ${FONT}`, color: T.secondary, opacity: dimOld }}>3 findings</div>
        </UiCard>
        <div style={{ position: 'absolute', left: 1060, top: 520, opacity: c * (1 - w), transform: `scale(${0.8 + 0.2 * c}) rotate(-3deg)`, background: '#fef3c7', color: '#3f2d05', borderRadius: 14, padding: '18px 26px', font: `600 28px ${FONT}`, boxShadow: SHADOW }}>
          Looks better… I think?
        </div>
        <div style={{ position: 'absolute', left: 1000, top: 140, opacity: w, transform: `translateY(${(1 - w) * -20}px)`, background: T.elevated, border: `1px solid ${T.lineStrong}`, color: T.ink, borderRadius: 999, padding: '10px 22px', font: `650 22px ${FONT}`, boxShadow: SHADOW }}>
          ⏱ 1 week later
        </div>
        <UiCard title="Review · next PR" icon="◎" style={{ left: 900, top: 520, width: 600, opacity: s, transform: `translateY(${(1 - s) * 30}px)` }}>
          <div style={{ font: `600 22px ${FONT}`, color: T.ink }}>0 findings · verdict: approve</div>
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 10, background: TONE.crit.bg, border: `1.5px dashed ${T.crit}` }}>
            <span style={{ font: `700 14px ${FONT}`, color: T.crit }}>MISSED</span>
            <span style={{ font: `500 19px ${FONT}`, color: TONE.crit.ink }}>Off-by-one in the rate limiter</span>
          </div>
        </UiCard>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 820, textAlign: 'center', opacity: q, transform: `translateY(${(1 - q) * 20}px)`, font: `750 44px ${FONT}`, color: T.ink }}>
          Which change broke it<span style={{ color: T.warn }}>?</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Title / ending card ----------
export const TitleCard: React.FC<{ sub: string; ending?: boolean }> = ({ sub, ending }) => {
  const frame = useCurrentFrame();
  const p = useAppear(4, 24), s = useAppear(16, 24);
  const chips: [string, string, ToneId][] = [['Recall', '50% → 0%', 'crit'], ['Precision', '40%', 'warn'], ['Grounding', '100%', 'ok']];
  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 26 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>
          <div style={{ width: 74, height: 74, borderRadius: 18, background: T.ink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke={T.ground} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2 2 7l10 5 10-5-10-5Z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" /></svg>
          </div>
          <div style={{ font: `800 92px ${FONT}`, color: T.ink, letterSpacing: -2 }}>Eval Pipeline</div>
        </div>
        <div style={{ font: `500 40px ${FONT}`, color: T.secondary, opacity: s, transform: `translateY(${(1 - s) * 16}px)` }}>{sub}</div>
        {!ending ? (
          <div style={{ display: 'flex', gap: 18, marginTop: 20 }}>
            {chips.map(([l, v, t], i) => {
              const c = useAppear(30 + i * 7);
              return <div key={l} style={{ opacity: c, transform: `scale(${0.85 + 0.15 * c})`, background: T.surface, border: `1px solid ${T.lineStrong}`, borderRadius: 14, padding: '14px 26px', display: 'flex', gap: 14, alignItems: 'baseline' }}>
                <span style={{ font: `500 22px ${FONT}`, color: T.secondary }}>{l}</span><span style={{ font: `750 30px ${FONT}`, color: TONE[t].main }}>{v}</span>
              </div>;
            })}
          </div>
        ) : (
          <div style={{ marginTop: 20, opacity: interpolate(frame, [30, 44], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), font: `600 26px ${FONT}`, color: T.accentText, background: TONE.accent.bg, border: `1px solid ${T.accent}66`, borderRadius: 999, padding: '10px 26px' }}>
            Skills Lab → Eval Dashboard
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- Sign-off gag ----------
export const SignOff: React.FC<{ strikeAt: number; numAt: number }> = ({ strikeAt, numAt }) => {
  const frame = useCurrentFrame();
  const p = useAppear(2, 20), n = useAppear(numAt, 22), th = useAppear(numAt + 40);
  const strike = interpolate(frame, [strikeAt, strikeAt + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill>
      <Background tint={T.ok} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 40 }}>
        <div style={{ position: 'relative', opacity: p * (1 - 0.5 * strike), transform: `rotate(-2deg) scale(${0.9 + 0.1 * p})`, background: '#fef3c7', color: '#3f2d05', borderRadius: 16, padding: '24px 40px', font: `650 50px ${FONT}`, boxShadow: SHADOW }}>
          “Looks better, I think”
          <div style={{ position: 'absolute', left: 30, top: '52%', height: 6, borderRadius: 3, background: T.crit, width: `calc((100% - 60px) * ${strike})` }} />
        </div>
        <div style={{ opacity: n, transform: `translateY(${(1 - n) * 30}px) scale(${0.8 + 0.2 * n})`, display: 'flex', alignItems: 'baseline', gap: 22, background: T.surface, border: `1.5px solid ${T.ok}`, borderRadius: 20, padding: '22px 44px', boxShadow: `0 0 60px ${T.ok}44` }}>
          <span style={{ font: `500 40px ${FONT}`, color: T.secondary }}>Recall</span>
          <span style={{ font: `800 88px ${FONT}`, color: T.ok }}>+25 pts</span>
          <span style={{ font: `500 28px ${FONT}`, color: T.secondary }}>v4 → v5 · 25% → 50%</span>
        </div>
        <div style={{ opacity: th, font: `500 28px ${FONT}`, color: T.muted }}>Thanks for watching</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export { WIN };
