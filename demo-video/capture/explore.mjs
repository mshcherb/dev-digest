// Quick look at a screen: node capture/explore.mjs <url> [clickText] → buttons list + screenshot in /tmp scratch
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [url, click, out = process.env.OUT || 'explore.png'] = process.argv.slice(2);
const CHROME = fs.readdirSync(`${process.env.HOME}/.agent-browser/browsers`).map((d) => `${process.env.HOME}/.agent-browser/browsers/${d}/chrome`).find((p) => fs.existsSync(p));
const b = await chromium.launch({ executablePath: CHROME });
const ctx = await b.newContext({ viewport: { width: 1440, height: Number(process.env.VH || 900) }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => localStorage.setItem('dd-theme', 'dark'));
const p = await ctx.newPage();
await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(1200);
if (click) { await p.getByText(click).first().click(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1200); }
console.log(p.url());
console.log((await p.locator('button, [role=tab], a').allInnerTexts()).map((t) => t.trim()).filter(Boolean).slice(0, 80).join(' | '));
await p.screenshot({ path: out, fullPage: true });
await b.close();
