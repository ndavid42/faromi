// Renders the favicon PNGs and the Open Graph image into packages/web/public.
// Needs playwright-core and a Chrome: node tools/brand/render.mjs (from the repo root).
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const out = new URL('../../packages/web/public/', import.meta.url).pathname;
const here = new URL('.', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const svg = readFileSync(here + 'favicon.svg', 'utf8');
for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // The touch icons get a green background (iOS fills transparency with black).
  const bg = name === 'favicon-32.png' ? 'transparent' : '#1d5a38';
  await page.setContent(`<html><body style="margin:0;background:${bg}"><div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${svg.replace('<svg ', `<svg width="${bg === 'transparent' ? size : Math.round(size * 0.78)}" height="${bg === 'transparent' ? size : Math.round(size * 0.78)}" `)}</div></body></html>`);
  await page.screenshot({ path: out + name, omitBackground: bg === 'transparent' });
  await page.close();
}
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await og.goto('file://' + here + 'og.html');
await og.screenshot({ path: out + 'og-image.png' });
await browser.close();
