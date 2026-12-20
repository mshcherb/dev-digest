import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { Background, CARD_SHADOW, FONT, FontLoader, T, WIDE } from './kit';
import metaJson from './meta.json';

// Storyboard frames for the "until now" scene, built from product-style UI cards instead of drawn people.
const cells = (metaJson as unknown as { exchange: { cells: number[] } }).exchange.cells;

const Win: React.FC<{ x: number; y: number; w: number; title: string; tilt?: number; accent?: string; children: React.ReactNode; dim?: boolean }> = ({ x, y, w, title, tilt = 0, accent, children, dim }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, background: T.surface, borderRadius: 16, boxShadow: CARD_SHADOW, border: `1px solid ${T.line}`, overflow: 'hidden', transform: `rotate(${tilt}deg)`, opacity: dim ? 0.45 : 1, fontFamily: FONT }}>
    <div style={{ height: 40, display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px', background: accent ?? T.surfaceSub, borderBottom: `1px solid ${T.line}` }}>
      {[0, 1, 2].map((i) => <div key={i} style={{ width: 11, height: 11, borderRadius: 6, background: accent ? 'rgba(255,255,255,.55)' : T.lineStrong }} />)}
      <div style={{ marginLeft: 10, font: `600 18px ${FONT}`, color: accent ? 'white' : T.secondary }}>{title}</div>
    </div>
    {children}
  </div>
);

const Chat: React.FC<{ x: number; y: number; from: string; text: string; color: string; tilt?: number; dim?: boolean }> = ({ x, y, from, text, color, tilt = 0, dim }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: 560, transform: `rotate(${tilt}deg)`, opacity: dim ? 0.45 : 1, fontFamily: FONT }}>
    <div style={{ display: 'flex', gap: 16, background: T.surface, borderRadius: 18, padding: '20px 24px', boxShadow: CARD_SHADOW, border: `1px solid ${T.line}` }}>
      <div style={{ width: 52, height: 52, borderRadius: 26, background: color, color: 'white', ...WIDE, fontWeight: 800, fontSize: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{from[0]}</div>
      <div>
        <div style={{ font: `700 20px ${FONT}`, color: T.ink }}>{from} <span style={{ fontWeight: 500, color: T.secondary, fontSize: 17 }}>· ad-ops</span></div>
        <div style={{ font: `500 25px/1.35 ${FONT}`, color: T.ink, marginTop: 6 }}>{text}</div>
      </div>
    </div>
  </div>
);

const Sheet: React.FC<{ x: number; y: number; w?: number; tilt?: number; dim?: boolean; sel?: boolean; title?: string; rows?: [string, string][]; formula?: string; shown?: number }> = ({ x, y, w = 760, tilt = 0, dim, sel, title = 'traffic_by_hour.xlsx', rows, formula, shown = 99 }) => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  return (
    <Win x={x} y={y} w={w} title={title} tilt={tilt} accent={T.gain} dim={dim}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', borderBottom: `1px solid ${T.line}`, font: `500 17px ${FONT}`, color: T.secondary }}>
        <span style={{ fontStyle: 'italic', fontWeight: 700 }}>fx</span>
        <span style={{ fontFamily: 'Menlo, monospace', color: T.ink }}>{formula ?? (rows ? '=SUM(B2:B5)' : '=AVERAGEIFS(Profit, Day, "Fri", Hour, 22)')}&nbsp;</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: rows ? '1.6fr 1fr' : '90px repeat(5, 1fr)', font: `500 18px ${FONT}`, position: 'relative' }}>
        {rows ? (
          <>
            {[['Item', 'Budget'], ...rows].map(([a, b], i) => i > shown ? null : (
              <React.Fragment key={i}>
                <div style={{ padding: '10px 14px', borderRight: `1px solid ${T.line}`, borderBottom: `1px solid ${T.line}`, background: i === 0 ? T.surfaceSub : T.surface, fontWeight: i === 0 ? 700 : 500, color: T.ink }}>{a}</div>
                <div style={{ padding: '10px 14px', borderBottom: `1px solid ${T.line}`, background: i === 0 ? T.surfaceSub : T.surface, textAlign: 'right', fontWeight: i === 0 ? 700 : 500, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{b}</div>
              </React.Fragment>
            ))}
          </>
        ) : (
          <>
            {['Hour', ...days].map((d) => <div key={d} style={{ padding: '8px 12px', background: T.surfaceSub, borderBottom: `1px solid ${T.line}`, fontWeight: 700, color: T.secondary, textAlign: 'right' }}>{d}</div>)}
            {[18, 19, 20, 21, 22, 23].map((h) => (
              <React.Fragment key={h}>
                <div style={{ padding: '8px 12px', background: T.surfaceSub, borderBottom: `1px solid ${T.line}`, color: T.secondary, textAlign: 'right' }}>{h}:00</div>
                {days.map((_, d) => {
                  const v = Math.round(cells[d * 24 + h]);
                  const on = sel && d === 4 && h === 22;
                  return <div key={d} style={{ padding: '8px 12px', borderBottom: `1px solid ${T.line}`, borderLeft: `1px solid ${T.line}`, textAlign: 'right', color: T.ink, fontVariantNumeric: 'tabular-nums', background: on ? '#DDF0E4' : T.surface, outline: on ? `3px solid ${T.gain}` : 'none', outlineOffset: -3 }}>${v}</div>;
                })}
              </React.Fragment>
            ))}
          </>
        )}
      </div>
    </Win>
  );
};

const Mail: React.FC<{ x: number; y: number; tilt?: number; sending?: boolean }> = ({ x, y, tilt = 0, sending }) => (
  <Win x={x} y={y} w={640} title="New message" tilt={tilt}>
    <div style={{ padding: '6px 22px 22px', font: `500 21px ${FONT}`, color: T.ink }}>
      {[['To', 'BrightBid ad-ops'], ['Subject', 'Traffic report, Sep–Nov']].map(([k, v]) => (
        <div key={k} style={{ display: 'flex', gap: 14, padding: '12px 0', borderBottom: `1px solid ${T.line}` }}><span style={{ color: T.secondary, width: 80 }}>{k}</span><span>{v}</span></div>
      ))}
      <div style={{ padding: '16px 0', color: T.inkSoft, lineHeight: 1.5 }}>Hi! Here is the export you asked for. Peak looks like Friday 22:00.</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#DDF0E4', color: T.gain, borderRadius: 10, padding: '10px 14px', font: `600 18px ${FONT}` }}>
          <div style={{ width: 22, height: 26, borderRadius: 4, background: T.gain }} /> traffic_by_hour.xlsx
        </div>
        <div style={{ background: T.bought, color: 'white', borderRadius: 999, padding: '12px 30px', font: `700 20px ${FONT}`, transform: sending ? 'scale(0.94)' : 'none', boxShadow: sending ? '0 0 0 8px rgba(59,47,227,.18)' : 'none' }}>Send</div>
      </div>
    </div>
  </Win>
);

const Tag: React.FC<{ x: number; y: number; text: string; color?: string; style?: React.CSSProperties }> = ({ x, y, text, color = T.ink, style }) => (
  <div style={{ ...style, position: 'absolute', left: x, top: y, display: 'flex', alignItems: 'center', gap: 12, background: color, color: 'white', borderRadius: 999, padding: '12px 24px', ...WIDE, fontWeight: 800, fontSize: 26, boxShadow: CARD_SHADOW }}>{text}</div>
);

const Stage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: 'absolute', inset: 0, transform: 'translateY(130px) scale(1.3)', transformOrigin: '50% 50%' }}>{children}</div>
);

const Title: React.FC<{ step: string; title?: string }> = ({ step, title = 'Until now: every question, by hand' }) => (
  <>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 70, textAlign: 'center', ...WIDE, fontWeight: 850, fontSize: 46, color: T.ink }}>{title}</div>
    <div style={{ position: 'absolute', left: 40, bottom: 30, font: `600 22px ${FONT}`, color: T.secondary }}>{step}</div>
  </>
);

export const ConceptA: React.FC<{ beat: number }> = ({ beat }) => (
  <AbsoluteFill style={{ fontFamily: FONT }}>
    <FontLoader />
    <Background tint={T.ink} />
    {beat === 1 ? (
      <>
        <Title step="1 · «вручну»: the buyer asks in chat" /><Stage>
        <Chat x={680} y={300} from="BrightBid" text="Hi! When does our traffic peak? And where do we lose bids?" color={T.bought} tilt={-1.5} />
        <Tag x={800} y={470} text="Account manager · typing…" color={T.inkSoft} /></Stage>
      </>
    ) : null}
    {beat === 2 ? (
      <>
        <Title step="2 · «менеджер … Excel»: the manager builds the export, the cursor selects cells" /><Stage>
        <Chat x={130} y={250} from="BrightBid" text="Hi! When does our traffic peak? And where do we lose bids?" color={T.bought} tilt={-2} dim />
        <Sheet x={560} y={300} w={860} sel />
        <svg width={40} height={46} viewBox="0 0 17 20" style={{ position: 'absolute', left: 1300, top: 640 }}><path d="M1 1 L1 16 L5 12.5 L8 19 L10.6 17.8 L7.7 11.5 L13 11.5 Z" fill={T.ink} stroke="white" strokeWidth={1.3} /></svg></Stage>
      </>
    ) : null}
    {beat === 3 ? (
      <>
        <Title step="3 · «лист»: the export goes out by email, Send is pressed, the card flies off" /><Stage>
        <Sheet x={260} y={260} w={620} dim tilt={-2} />
        <Mail x={820} y={330} tilt={1.5} sending /></Stage>
      </>
    ) : null}
    {beat === 4 ? (
      <>
        <Title step="4 · then: two days pass, and the next question arrives" /><Stage>
        <Tag x={850} y={250} text="2 days later" />
        <Chat x={680} y={340} from="BrightBid" text="Thanks! And by country? And for last month?" color={T.bought} tilt={1} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 540, textAlign: 'center', font: `600 30px ${FONT}`, color: T.secondary }}>…and the loop starts again</div></Stage>
      </>
    ) : null}
    {beat === 5 ? (
      <>
        <Title title="Thanks for watching" step="5 · the joke at the end: the same Excel window, now a holiday budget" /><Stage>
        <Sheet x={560} y={300} w={800} title="holiday_budget.xlsx" rows={[['Flights', '$420'], ['Hotel by the sea', '$780'], ['Ice cream', '$95'], ['Traffic exports', '$0']]} />
        <Tag x={1160} y={250} text="Out of office" color={T.sold} /></Stage>
      </>
    ) : null}
  </AbsoluteFill>
);

// ---------- Animated versions for the video ----------

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const ease = Easing.inOut(Easing.cubic);
const Move: React.FC<{ from: [number, number, number, number]; to: [number, number, number, number]; k: number; children: React.ReactNode }> = ({ from, to, k, children }) => {
  // [dx, dy, scale, opacity] blended by k; children are laid out at their own absolute positions.
  const v = from.map((a, i) => a + (to[i] - a) * k);
  return <div style={{ position: 'absolute', inset: 0, transform: `translate(${v[0]}px, ${v[1]}px) scale(${v[2]})`, opacity: v[3], transformOrigin: '50% 50%' }}>{children}</div>;
};
const CursorAt: React.FC<{ pts: { f: number; x: number; y: number; press?: boolean }[] }> = ({ pts }) => {
  const frame = useCurrentFrame();
  let x = pts[0].x + 120, y = pts[0].y + 90, press = 0;
  for (const p of pts) {
    const k = ease(interpolate(frame, [p.f - 16, p.f], [0, 1], clamp));
    x += (p.x - x) * k; y += (p.y - y) * k;
    if (p.press) press = Math.max(press, interpolate(frame, [p.f + 2, p.f + 6, p.f + 12], [0, 1, 0], clamp));
  }
  const show = interpolate(frame, [pts[0].f - 22, pts[0].f - 14], [0, 1], clamp);
  return <svg width={40} height={46} viewBox="0 0 17 20" style={{ position: 'absolute', left: x, top: y, opacity: show, transform: `scale(${1 - 0.15 * press})`, transformOrigin: '0 0' }}><path d="M1 1 L1 16 L5 12.5 L8 19 L10.6 17.8 L7.7 11.5 L13 11.5 Z" fill={T.ink} stroke="white" strokeWidth={1.3} /></svg>;
};

const ASK = 'Hi! When does our traffic peak? And where do we lose bids?';
const FORMULA = '=AVERAGEIFS(Profit, Day, "Fri", Hour, 22)';

export const ManualLoopUI: React.FC<{ stepAt: number[] }> = ({ stepAt }) => {
  const frame = useCurrentFrame();
  const [ask, mgr, xls, mail] = stepAt;
  const sp = (f0: number) => spring({ frame: frame - f0, fps: 30, config: { damping: 15 } });
  const chatIn = sp(4);
  const chatAway = ease(interpolate(frame, [mgr - 4, mgr + 10], [0, 1], clamp));
  const dots = '.'.repeat(1 + (Math.floor(frame / 7) % 3));
  const sheetIn = sp(mgr);
  const sheetBack = ease(interpolate(frame, [mail - 6, mail + 8], [0, 1], clamp));
  const typed = FORMULA.slice(0, Math.round(interpolate(frame, [xls - 4, xls + 22], [0, FORMULA.length], clamp)));
  const sel = frame >= xls + 26;
  const mailIn = sp(mail - 4);
  const fly = Easing.in(Easing.cubic)(interpolate(frame, [mail + 26, mail + 40], [0, 1], clamp));
  const gone = interpolate(frame, [mail + 36, mail + 46], [1, 0], clamp);
  const later = sp(mail + 44), again = sp(mail + 60), loop = interpolate(frame, [mail + 74, mail + 86], [0, 1], clamp);
  const title = interpolate(frame, [0, 12], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <Background tint={T.ink} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 70, textAlign: 'center', ...WIDE, fontWeight: 850, fontSize: 46, color: T.ink, opacity: title }}>Until now: every question, by hand</div>
      <Stage>
        <div style={{ position: 'absolute', inset: 0, opacity: gone }}>
          {/* 1: the question in chat, then it slides aside */}
          <div style={{ position: 'absolute', inset: 0, opacity: chatIn * (1 - 0.55 * chatAway) * (1 - sheetBack), transform: `translate(${(1 - chatIn) * 0 - 400 * chatAway}px, ${(1 - chatIn) * 40 - 50 * chatAway}px)` }}>
            <Chat x={720} y={300} from="BrightBid" text={ASK} color={T.bought} tilt={-1.5 - chatAway} />
          </div>
          {frame < xls ? <Tag x={800} y={470} text={`Account manager · typing${dots}`} color={T.inkSoft} style={{ opacity: interpolate(frame, [ask + 10, ask + 18], [0, 1], clamp) * (1 - chatAway) }} /> : null}
          {/* 2: the manager builds the export */}
          <Move from={[0, 60, 0.96, 0]} to={[0, 0, 1, 1]} k={sheetIn * (frame >= mgr ? 1 : 0)}>
            <Move from={[0, 0, 1, 1]} to={[-300, -40, 0.82, 0.45]} k={sheetBack}>
              <Sheet x={560} y={300} w={860} sel={sel} formula={typed} />
            </Move>
          </Move>
          {/* 3: the email goes out */}
          {frame >= mail - 4 ? (
            <div style={{ position: 'absolute', inset: 0, opacity: mailIn * (1 - fly), transform: `translate(${(1 - mailIn) * 60 + 700 * fly}px, ${-420 * fly}px) scale(${1 - 0.5 * fly}) rotate(${10 * fly}deg)`, transformOrigin: '70% 50%' }}>
              <Mail x={820} y={330} tilt={1.5} sending={frame >= mail + 16 && frame < mail + 24} />
            </div>
          ) : null}
          <CursorAt pts={[{ f: xls + 22, x: 1335, y: 575 }, { f: mail + 14, x: 1390, y: 548, press: true }]} />
        </div>
        {/* 4: two days later, the next question */}
        {frame >= mail + 40 ? (
          <>
            <Tag x={850} y={250} text="2 days later" style={{ opacity: later, transform: `scale(${0.8 + 0.2 * later})` }} />
            <div style={{ position: 'absolute', inset: 0, opacity: again, transform: `translateY(${(1 - again) * 40}px)` }}>
              <Chat x={680} y={340} from="BrightBid" text="Thanks! And by country? And for last month?" color={T.bought} tilt={1} />
            </div>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 540, textAlign: 'center', font: `600 30px ${FONT}`, color: T.secondary, opacity: loop }}>…and the loop starts again</div>
          </>
        ) : null}
      </Stage>
    </AbsoluteFill>
  );
};

const BUDGET: [string, string][] = [['Flights', '$420'], ['Hotel by the sea', '$780'], ['Ice cream', '$95'], ['Traffic exports', '$0']];
export const HolidayUI: React.FC<{ rowsAt: number; oooAt: number }> = ({ rowsAt, oooAt }) => {
  const frame = useCurrentFrame();
  const inn = spring({ frame: frame - 2, fps: 30, config: { damping: 15 } });
  const shown = Math.floor(interpolate(frame, [rowsAt, rowsAt + 24], [0, 4.99], clamp));
  const ooo = spring({ frame: frame - oooAt, fps: 30, config: { damping: 10 } });
  const zero = interpolate(frame, [rowsAt + 24, rowsAt + 30], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <Background tint={T.sold} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 70, textAlign: 'center', ...WIDE, fontWeight: 850, fontSize: 46, color: T.ink, opacity: inn }}>Thanks for watching</div>
      <Stage>
        <div style={{ position: 'absolute', inset: 0, opacity: inn, transform: `translateY(${(1 - inn) * 50}px)` }}>
          <Sheet x={560} y={300} w={800} title="holiday_budget.xlsx" rows={BUDGET} shown={shown} />
          <div style={{ position: 'absolute', left: 560 + 800 - 120, top: 300 + 40 + 36 + 4 * 43 + 2, width: 112, height: 38, border: `3px solid ${T.gain}`, borderRadius: 4, opacity: zero }} />
        </div>
        <Tag x={1160} y={250} text="Out of office" color={T.sold} style={{ opacity: ooo, transform: `scale(${0.6 + 0.4 * ooo}) rotate(${4 * ooo}deg)` }} />
      </Stage>
    </AbsoluteFill>
  );
};

// ---------- The closing joke, v2: the budget sheet, then the sea it pays for ----------

const Palm: React.FC<{ x: number; y: number; h: number; lean: number; phase: number; frame: number; s?: number }> = ({ x, y, h, lean, phase, frame, s = 1 }) => {
  const sway = Math.sin(frame / 14 + phase) * 3;
  const topX = x + lean, topY = y - h;
  const leaves = [-160, -125, -90, -55, -20, 15, 200];
  return (
    <g transform={`rotate(${sway * 0.4} ${x} ${y})`}>
      <path d={`M ${x - 10 * s} ${y} Q ${x + lean * 0.2} ${y - h * 0.55} ${topX - 6 * s} ${topY} L ${topX + 6 * s} ${topY} Q ${x + lean * 0.2 + 16 * s} ${y - h * 0.55} ${x + 10 * s} ${y} Z`} fill="#9A6A3A" />
      {Array.from({ length: 7 }, (_, i) => <path key={i} d={`M ${x - 9 * s} ${y - (h * (i + 1)) / 8} q ${10 * s} -6 ${20 * s} 0`} transform={`translate(${(lean * (i + 1)) / 8 * 0.6} 0)`} stroke="#7A4F27" strokeWidth={3} fill="none" opacity={0.6} />)}
      <g transform={`rotate(${sway} ${topX} ${topY})`}>
        {leaves.map((r, i) => (
          <path key={i} transform={`rotate(${r + Math.sin(frame / 11 + i + phase) * 4} ${topX} ${topY})`}
            d={`M ${topX} ${topY} q ${60 * s} ${-34 * s} ${150 * s} ${14 * s} q ${-70 * s} ${-12 * s} ${-150 * s} ${-14 * s} Z`} fill={i % 2 ? '#2E8B57' : '#23744A'} />
        ))}
        <circle cx={topX - 6} cy={topY + 10} r={10 * s} fill="#7A4F27" /><circle cx={topX + 10} cy={topY + 14} r={9 * s} fill="#8B5A2B" />
      </g>
    </g>
  );
};

const Boat: React.FC<{ x: number; y: number; s: number; frame: number; sail?: string }> = ({ x, y, s, frame, sail = '#FFFFFF' }) => {
  const bob = Math.sin(frame / 10 + x) * 4 * s, tilt = Math.sin(frame / 13 + x) * 3;
  return (
    <g transform={`translate(${x} ${y + bob}) rotate(${tilt}) scale(${s})`}>
      <path d="M -70 0 L 70 0 L 50 26 L -52 26 Z" fill={T.ink} />
      <rect x={-3} y={-150} width={6} height={150} fill={T.ink} />
      <path d="M 6 -146 L 6 -10 L 86 -10 Z" fill={sail} stroke={T.line} strokeWidth={2} />
      <path d="M -6 -128 L -6 -10 L -62 -10 Z" fill={T.sold} />
      <path d="M 3 -150 L 30 -142 L 3 -134 Z" fill={T.bought} />
    </g>
  );
};

export const BeachUI: React.FC<{ rowsAt: number; seaAt: number; oooAt: number }> = ({ rowsAt, seaAt, oooAt }) => {
  const frame = useCurrentFrame();
  const inn = spring({ frame: frame - 2, fps: 30, config: { damping: 15 } });
  const shown = Math.floor(interpolate(frame, [rowsAt, rowsAt + 20], [0, 4.99], clamp));
  const reveal = ease(interpolate(frame, [seaAt - 4, seaAt + 22], [0, 1], clamp));
  const ooo = spring({ frame: frame - oooAt, fps: 30, config: { damping: 9 } });
  const sun = spring({ frame: frame - seaAt - 6, fps: 30, config: { damping: 20 } });
  const t = frame - seaAt;
  const wave = (yy: number, amp: number, len: number, speed: number, color: string) => {
    let d = `M -40 ${yy}`;
    for (let xx = -40; xx <= 1960; xx += 20) d += ` L ${xx} ${yy + Math.sin((xx + t * speed) / len) * amp}`;
    return <path d={`${d} L 1960 1080 L -40 1080 Z`} fill={color} />;
  };
  const gulls = [0, 1, 2].map((i) => {
    const gx = ((t * (2.2 + i * 0.4) + i * 380) % 2200) - 140, gy = 230 + i * 50 + Math.sin(t / 20 + i) * 12, flap = Math.sin(t / 4 + i) * 10;
    return <path key={i} d={`M ${gx - 24} ${gy - flap} Q ${gx - 10} ${gy - 12} ${gx} ${gy} Q ${gx + 10} ${gy - 12} ${gx + 24} ${gy - flap}`} stroke={T.inkSoft} strokeWidth={4} fill="none" strokeLinecap="round" />;
  });
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <Background tint={T.sold} />
      {/* The sea opens as a growing circle from the budget sheet */}
      <div style={{ position: 'absolute', inset: 0, clipPath: `circle(${reveal * 130}% at 50% 55%)` }}>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E3E0FF" /><stop offset="1" stopColor="#FCE6BC" /></linearGradient>
            <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6F66F0" /><stop offset="1" stopColor="#3B2FE3" /></linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#sky)" />
          <circle cx={1380} cy={560 - 200 * sun} r={110} fill="#F6C35A" opacity={0.95} />
          <circle cx={1380} cy={560 - 200 * sun} r={160} fill="#F6C35A" opacity={0.18} />
          {gulls}
          {wave(560, 6, 90, 1.2, '#9C95F5')}
          <Boat x={420 + t * 0.6} y={575} s={0.45} frame={frame} />
          {wave(600, 9, 110, -1.6, 'url(#sea)')}
          <Boat x={1000 + t * 1.4} y={655} s={1} frame={frame} />
          {wave(700, 10, 130, 2, '#2A20B8')}
          <path d={`M -40 820 Q 700 760 1960 800 L 1960 1080 L -40 1080 Z`} fill="#F6D9A3" />
          <path d={`M -40 820 Q 700 760 1960 800`} stroke="#FFFFFF" strokeWidth={10} fill="none" opacity={0.8 + Math.sin(t / 8) * 0.2} />
          <Palm x={1640} y={930} h={420} lean={-120} phase={0} frame={frame} />
          <Palm x={1800} y={960} h={330} lean={-60} phase={1.7} frame={frame} s={0.85} />
          <Palm x={140} y={950} h={300} lean={80} phase={0.9} frame={frame} s={0.8} />
          {/* beach umbrella and a lounger */}
          <path d="M 520 900 L 560 700" stroke={T.ink} strokeWidth={6} />
          <path d="M 420 720 Q 560 600 700 690 Z" fill={T.sold} /><path d="M 470 708 Q 560 640 640 680" stroke="#FFFFFF" strokeWidth={8} fill="none" />
          <path d="M 600 930 L 640 880 L 800 880 L 830 930" stroke={T.ink} strokeWidth={6} fill="none" strokeLinejoin="round" />
          <rect x={636} y={868} width={170} height={16} rx={6} fill={T.bought} />
        </svg>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 70, textAlign: 'center', ...WIDE, fontWeight: 850, fontSize: 46, color: T.ink, opacity: inn }}>Thanks for watching</div>
      {/* The budget sheet: center first, then a small card in the corner once the sea is open */}
      <div style={{ position: 'absolute', inset: 0, opacity: inn, transform: `translate(${-500 * reveal}px, ${-215 * reveal + (1 - inn) * 50}px) scale(${1.3 - 0.6 * reveal})`, transformOrigin: '50% 45%' }}>
        <Sheet x={560} y={300} w={800} title="holiday_budget.xlsx" rows={BUDGET} shown={shown} />
        <Tag x={1120} y={610} text="Out of office" color={T.sold} style={{ opacity: ooo, transform: `scale(${0.6 + 0.4 * ooo}) rotate(${6 * ooo}deg)` }} />
      </div>
    </AbsoluteFill>
  );
};
