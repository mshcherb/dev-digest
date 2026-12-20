// Captures crisp dark-theme screenshots and element boxes of the Eval Pipeline screens for the Remotion video.
// Run from demo-video/: node capture/capture.mjs   (needs the dev stack on :3000/:3001 and the agent-browser Chromium)
// Read-only: it opens dialogs but never saves a case, starts a run or promotes a configuration.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:3000';
const AGENT = process.env.AGENT || '292cde4f-e5d0-4ca1-9563-b320b798c41a'; // General Reviewer
const PR = process.env.PR || '/repos/44d5c45d-7cf9-4434-b55e-bd064b0ef0db/pulls/3843?tab=findings';
const FINDING = "for 'text' and 'html' targets silently skips";
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/shots');
fs.mkdirSync(OUT, { recursive: true });
const BROWSERS = `${process.env.HOME}/.agent-browser/browsers`;
const CHROME = process.env.CHROME || fs.readdirSync(BROWSERS).map((d) => `${BROWSERS}/${d}/chrome`).find((p) => fs.existsSync(p));

const browser = await chromium.launch({ executablePath: CHROME });
const meta = {};

async function open(url, h = 900) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: h }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => localStorage.setItem('dd-theme', 'dark'));
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  return page;
}

// The app scrolls inside a container, so a "full page" shot needs a viewport as tall as that container's content.
async function growToContent(page) {
  const extra = await page.evaluate(() => {
    let best = 0;
    for (const el of document.querySelectorAll('*')) {
      const d = el.scrollHeight - el.clientHeight;
      const st = getComputedStyle(el).overflowY;
      if (d > best && (st === 'auto' || st === 'scroll')) best = d;
    }
    return best;
  });
  if (extra > 0) {
    const vp = page.viewportSize();
    await page.setViewportSize({ width: vp.width, height: Math.min(vp.height + extra, 6000) });
    await page.waitForTimeout(800);
  }
}

// The first match whose box lies inside `inside` (a dialog can share a label with a button on the page behind it).
const boxIn = async (loc, inside) => {
  for (let i = 0; i < await loc.count(); i++) {
    const b = await loc.nth(i).boundingBox();
    if (b && b.x >= inside.x && b.y >= inside.y && b.x + b.width <= inside.x + inside.w && b.y + b.height <= inside.y + inside.h) {
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
    }
  }
  throw new Error(`no box for ${loc} inside ${JSON.stringify(inside)}`);
};
// Box of the nearest ancestor of `loc` that also contains `text` (e.g. the whole finding card around its button).
const boxAround = (loc, text) => loc.first().evaluate((el, t) => {
  let e = el;
  while (e && !(e.textContent || '').includes(t)) e = e.parentElement;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
}, text);
// Box of the largest <svg> on the page: the metric trend chart.
const largestSvg = (page) => page.evaluate(() => {
  const r = [...document.querySelectorAll('svg')].map((s) => s.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
});
const box = async (loc) => {
  const b = await loc.first().boundingBox();
  if (!b) throw new Error(`no box for ${loc}`);
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
};
const size = (page) => page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
async function shot(page, name, boxes) {
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  meta[name] = { page: await size(page), boxes };
  console.log(name, JSON.stringify(meta[name].page));
}

// 1-2. A decided finding on a real PR → "Turn into eval case" → preview (not saved).
{
  const page = await open(PR, 1100);
  await page.getByText(FINDING).first().click();
  await page.waitForTimeout(800);
  const turn = page.getByRole('button', { name: 'Turn into eval case' }).first();
  await turn.scrollIntoViewIfNeeded();
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Turn into eval case')); b?.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(600);
  await shot(page, 'pr-finding', { card: await boxAround(turn, FINDING), turn: await box(turn), title: await box(page.getByText(FINDING)) });
  await turn.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.waitForTimeout(1500);
  const dbx = { dialog: await box(dialog) };
  for (const [k, re] of Object.entries({ mustFind: /must find|must_find/i, diff: /diff/i, save: /save|create/i })) {
    const l = dialog.getByText(re);
    if (await l.count()) dbx[k] = await box(l);
  }
  await shot(page, 'pr-preview', dbx);
  console.log('dialog text:', (await dialog.innerText()).slice(0, 600).replace(/\n+/g, ' | '));
  await page.context().close();
}

// 3. The agent's Evals tab: metric tiles, the case list with pass/fail/error rows, Run all evals.
{
  const page = await open(`/agents/${AGENT}?tab=evals`);
  await growToContent(page);
  const row = (t) => page.locator('div').filter({ hasText: t }).filter({ has: page.getByRole('button') }).last();
  await shot(page, 'evals-tab', {
    metrics: await box(page.getByText('Eval metrics')),
    tiles: await box(page.getByText('Recall', { exact: true })),
    passing: await box(page.getByText(/\d+ \/ \d+ passing/)),
    runAll: await box(page.getByRole('button', { name: 'Run all evals' })),
    casesTitle: await box(page.getByText('Eval cases', { exact: true })),
    rowPass: await box(page.getByText('Invalid window string yields')),
    rowFail: await box(page.getByText('Off-by-one:')),
    rowError: await box(page.getByText('route() wrapper for sub-apps')),
    errorText: await box(page.getByText('The model did not answer in time.')),
    mustNot: await box(page.getByText('`validate` method returns the input unchanged')),
    runs: await box(page.getByText('Runs', { exact: true })),
  });
  await page.context().close();
}

// 4-5. Agent eval page: tiles, trend, runs; then Compare v5 → v6 (Promote is shown, never clicked).
{
  const page = await open(`/eval/${AGENT}`);
  await growToContent(page);
  const runRow = (v) => page.locator('tr, [role=row]').filter({ hasText: new RegExp(`(?<![0-9])v${v} · `) }).filter({ hasText: 'Full' }).first();
  await shot(page, 'eval-agent', {
    title: await box(page.getByRole('heading', { name: 'General Reviewer' })),
    tiles: await box(page.getByText('Eval metrics')),
    trend: await box(page.getByText('Metric trend')),
    chart: await largestSvg(page),
    runs: await box(page.getByText('Runs', { exact: true })),
    v5: await box(runRow(5)),
    v6: await box(runRow(6)),
    compare: await box(page.getByRole('button', { name: 'Compare' })),
  });
  await runRow(5).getByRole('checkbox').check();
  await runRow(6).getByRole('checkbox').check();
  meta['eval-agent'].boxes.v5check = await box(runRow(5).getByRole('checkbox'));
  meta['eval-agent'].boxes.v6check = await box(runRow(6).getByRole('checkbox'));
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${OUT}/eval-agent-checked.png` });
  await page.getByRole('button', { name: 'Compare' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.waitForTimeout(1500);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(800);
  const dlg = await box(dialog);
  const cbx = { dialog: dlg, recall: await boxIn(dialog.getByText(/^Recall$/), dlg), prompt: await boxIn(dialog.getByText(/^System prompt diff$/), dlg), promote: await boxIn(page.getByRole('button', { name: /^Promote/ }), dlg) };
  await shot(page, 'compare', cbx);
  // The same dialog with the prompt diff scrolled to its end, where the one added line is.
  const scroller = await dialog.evaluateHandle((d) => [...d.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => a.clientHeight - b.clientHeight)[0]);
  await scroller.evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await page.waitForTimeout(500);
  const added = dialog.getByText(/never reports anything/);
  await shot(page, 'compare-end', { dialog: await box(dialog), added: await box(added), diff: await box(scroller.asElement() ? page.locator('body') : dialog) });
  meta['compare-end'].boxes.diff = await scroller.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
  await page.context().close();
}

// 5b. Compare v6 → v10: the working prompt comes back; Promote v10 is shown, never clicked.
{
  const page = await open(`/eval/${AGENT}`);
  await growToContent(page);
  const runRow = (v) => page.locator('tr, [role=row]').filter({ hasText: new RegExp(`(?<![0-9])v${v} · `) }).filter({ hasText: 'Full' }).first();
  await runRow(6).getByRole('checkbox').check();
  await runRow(10).getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Compare' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.waitForTimeout(1500);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(800);
  const dlg = await box(dialog);
  await shot(page, 'compare-promote', { dialog: dlg, promote: await boxIn(page.getByRole('button', { name: /^Promote/ }), dlg), recall: await boxIn(dialog.getByText(/^Recall$/), dlg) });
  console.log('compare-promote text:', (await dialog.innerText()).slice(0, 300).replace(/\n+/g, ' | '));
  await page.context().close();
}

// 6. Eval Dashboard: every agent at a glance.
{
  const page = await open('/eval');
  await growToContent(page);
  await shot(page, 'dashboard', { title: await box(page.getByRole('heading', { name: 'Eval Dashboard' })) });
  await page.context().close();
}

fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta, null, 1));
await browser.close();
console.log('done →', OUT);
