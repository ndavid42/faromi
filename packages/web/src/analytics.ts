/**
 * Cloudflare Web Analytics (Dave, 2026-12-22): visit totals without cookies, described on the
 * privacy page. Loaded only on the live site, so previews and local copies are not counted.
 * The token is public: every visitor's browser sends it.
 */
const HOST = 'faromi.ndavid.eu';
const TOKEN = '7703e2b15e3b4ea89dd6662dbd33469c';

export function startAnalytics(): void {
  if (location.hostname !== HOST) return;
  const s = document.createElement('script');
  s.type = 'module';
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.dataset.cfBeacon = JSON.stringify({ token: TOKEN });
  document.body.appendChild(s);
}
