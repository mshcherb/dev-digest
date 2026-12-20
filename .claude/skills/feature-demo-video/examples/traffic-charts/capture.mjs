// Captures crisp screenshots and element boxes of the Traffic screens (stack on http://localhost:23080)
// for the Remotion video. Run: node capture/capture.mjs  (needs playwright-core and a cached Chromium).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:23080';
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/shots');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;

const browser = await chromium.launch({ executablePath: CHROME });
const meta = {};

const PERSONAS = [
  { id: 'exchange', viewAs: 'Exchange', url: '/finance/financialreport/traffic' },
  { id: 'buyer', viewAs: 'Kinetic Video Ads' },
  { id: 'seller', viewAs: 'Lumen Apps' },
];

const CARDS = {
  funnel: 'Where the traffic goes',
  heatmap: 'by hour and weekday',
  country: 'by country',
  device: 'by device',
  margin: 'Margin and concentration',
};

for (const p of PERSONAS) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/finance/financialreport/traffic`);
  await page.waitForLoadState('networkidle');
  if (p.viewAs !== 'Exchange') {
    await page.getByRole('combobox', { name: 'View as' }).click();
    await page.getByRole('option', { name: p.viewAs, exact: true }).click();
    await page.waitForLoadState('networkidle');
  }
  await page.getByRole('grid').first().waitFor();
  await page.waitForTimeout(1200);
  await page.mouse.move(0, 0);

  const m = { url: page.url(), boxes: {}, texts: {} };
  m.page = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
  await page.screenshot({ path: `${OUT}/${p.id}-full.png`, fullPage: true });

  // Boxes in page coordinates (CSS px).
  const box = (el) => el.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; });
  for (const [key, title] of Object.entries(CARDS)) {
    const card = page.locator('section.card').filter({ has: page.locator('.card__title', { hasText: title }) }).first();
    if (await card.count()) m.boxes[key] = await box(card);
  }
  const traffic = page.locator('section.traffic').first();
  if (await traffic.count()) m.boxes.traffic = await box(traffic);
  m.boxes.top = { x: 0, y: 0, w: 1440, h: 300 };
  m.texts.title = (await page.locator('h1').first().innerText().catch(() => '')).trim();
  m.texts.peak = (await page.getByText(/^Peak:/).first().innerText()).trim();
  m.texts.funnel = (await page.locator('section.card').filter({ hasText: 'Where the traffic goes' }).first().locator('p').last().innerText()).trim();

  // Heatmap: every cell's value, then hover frames of the card at the peak, the weakest and two more cells.
  const grid = page.getByRole('grid').first();
  const cells = await grid.getByRole('button').evaluateAll((bs) => bs.map((b) => {
    const label = b.getAttribute('aria-label');
    const num = Number((label.match(/: \$?([\d.,]+)\s*([KMB]?)/) || [])[1]?.replace(/,/g, '') || 0);
    const mult = { K: 1e3, M: 1e6, B: 1e9 }[(label.match(/: \$?[\d.,]+\s*([KMB]?)/) || [])[1]] || 1;
    return { label, value: num * mult };
  }));
  m.cells = cells.map((c) => c.value);
  const byValue = [...cells.keys()].sort((a, b) => cells[b].value - cells[a].value);
  const picks = [byValue[Math.floor(cells.length / 2)], byValue[cells.length - 1], byValue[3], byValue[0]];
  const heat = page.locator('section.card').filter({ has: page.locator('.card__title', { hasText: CARDS.heatmap }) }).first();
  await heat.scrollIntoViewIfNeeded();
  const heatBox = await box(heat);
  // Before any hover: the readout keeps the last hovered cell (see ui/INSIGHTS.md of the branch).
  await heat.screenshot({ path: `${OUT}/${p.id}-heat-plain.png` });
  m.hover = [];
  for (const [i, idx] of picks.entries()) {
    const b = grid.getByRole('button').nth(idx);
    await b.hover();
    await page.waitForTimeout(250);
    const cb = await box(b);
    await heat.screenshot({ path: `${OUT}/${p.id}-heat-${i}.png` });
    m.hover.push({ file: `${p.id}-heat-${i}.png`, label: cells[idx].label, x: cb.x - heatBox.x + cb.w / 2, y: cb.y - heatBox.y + cb.h / 2 });
  }
  m.heatCard = { w: heatBox.w, h: heatBox.h };

  // Exchange only: the heatmap again with the Impressions measure.
  if (p.id === 'exchange') {
    // A fresh load, so no readout is left over from the hovers above.
    await page.mouse.move(0, 0);
    await page.goto(`${BASE}/finance/financialreport/traffic?measure=impressions`);
    await page.waitForLoadState('networkidle');
    await page.getByRole('grid').first().waitFor();
    await page.waitForTimeout(1000);
    await heat.scrollIntoViewIfNeeded();
    await heat.screenshot({ path: `${OUT}/${p.id}-heat-impressions.png` });
    m.texts.peakImpressions = (await page.getByText(/^Peak:/).first().innerText()).trim();
  }

  meta[p.id] = m;
  await ctx.close();
  console.log(p.id, m.page, Object.keys(m.boxes).join(','));
}

// ---------- Extras ----------
const vbox = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; });
const heatOf = (page) => page.locator('section.card').filter({ has: page.locator('.card__title', { hasText: CARDS.heatmap }) }).first();
const ready = async (page) => { await page.waitForLoadState('networkidle'); await page.getByRole('grid').first().waitFor(); await page.waitForTimeout(1200); await page.mouse.move(0, 0); };
const asPersona = async (page, name) => {
  await page.getByRole('combobox', { name: 'View as' }).click();
  await page.getByRole('option', { name, exact: true }).click();
  await page.waitForLoadState('networkidle');
};
const extras = {};
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  // Keyboard: focus a cell and walk with the arrow keys.
  await page.goto(`${BASE}/finance/financialreport/traffic`);
  await ready(page);
  const heat = heatOf(page);
  await heat.scrollIntoViewIfNeeded();
  const hb = await vbox(heat);
  const grid = page.getByRole('grid').first();
  await grid.getByRole('button', { name: /^Thursday, 17:00/ }).focus();
  extras.keys = { card: { w: hb.w, h: hb.h }, frames: [] };
  const KEYS = [null, 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight'];
  for (const [i, key] of KEYS.entries()) {
    if (key) await page.keyboard.press(key);
    await page.waitForTimeout(250);
    const f = page.locator(':focus');
    const cb = await vbox(f);
    await heat.screenshot({ path: `${OUT}/keys-${i}.png` });
    extras.keys.frames.push({ file: `keys-${i}.png`, key, label: await f.getAttribute('aria-label'), x: cb.x - hb.x + cb.w / 2, y: cb.y - hb.y + cb.h / 2 });
  }

  // Drill-down: the company panel of the financial report links to that company's traffic.
  await page.goto(`${BASE}/finance/financialreport/by-company`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'BrightBid', exact: true }).first().click();
  await page.waitForTimeout(1200);
  const link = page.getByRole('link', { name: 'Traffic as a buyer' });
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/panel.png` });
  const lb = await link.boundingBox();
  extras.panel = { link: { x: lb.x, y: lb.y, w: lb.width, h: lb.height } };
  await link.click();
  await ready(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/drill-full.png`, fullPage: true });
  extras.drill = {
    page: await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })),
    heatmap: await vbox(heatOf(page)),
    title: (await page.locator('h1').first().innerText()).trim(),
  };

  // A company on both sides: the side switch in its cabinet.
  await asPersona(page, 'Vertex Sports');
  await ready(page);
  await page.screenshot({ path: `${OUT}/both-seller-full.png`, fullPage: true });
  const sw = page.getByRole('button', { name: 'As a buyer', exact: true });
  extras.both = {
    page: await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })),
    traffic: await vbox(page.locator('section.traffic').first()),
    heatmap: await vbox(heatOf(page)),
    toBuyer: await vbox(sw),
  };
  await sw.click();
  await ready(page);
  await page.screenshot({ path: `${OUT}/both-buyer-full.png`, fullPage: true });
  extras.both.pageBuyer = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
  await ctx.close();
}
meta.extras = extras;

fs.writeFileSync(path.resolve(OUT, '../../src/meta.json'), JSON.stringify(meta, null, 2));
await browser.close();
