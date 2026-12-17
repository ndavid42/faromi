#!/usr/bin/env node
// Checks the R2 settings in /etc/faromi-backup.env without printing any secret.
// Run on the Pi:  sudo bash -c 'set -a; . /etc/faromi-backup.env; node /home/ndavid42/faromi/deploy/r2-check.mjs'
import { createHash } from 'node:crypto';
import { signV4 } from './r2-upload.mjs';

const env = process.env;
const show = (name, expectLen) => {
  const v = env[name];
  if (v === undefined) return console.log(`${name}: MISSING`);
  const odd = v !== v.trim() ? ' (has spaces or invisible characters at the ends!)' : '';
  const quoted = /^["']|["']$/.test(v) ? ' (has quotes: remove them!)' : '';
  const len = expectLen ? ` length ${v.length}${v.length === expectLen ? ' ok' : `, expected ${expectLen}!`}` : '';
  console.log(`${name}:${len}${odd}${quoted}`);
};
show('R2_ACCOUNT_ID', 32);
show('R2_ACCESS_KEY_ID', 32);
show('R2_SECRET_ACCESS_KEY', 64);
console.log(`R2_BUCKET: ${JSON.stringify(env.R2_BUCKET)}`);
console.log(`R2_JURISDICTION: ${JSON.stringify(env.R2_JURISDICTION ?? '')}`);

const jur = (env.R2_JURISDICTION ?? '').trim().toLowerCase();
const host = `${(env.R2_ACCOUNT_ID ?? '').trim()}${jur ? `.${jur}` : ''}.r2.cloudflarestorage.com`;
async function call(label, method, path, query = '', body) {
  const payloadHash = createHash('sha256').update(body ?? '').digest('hex');
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const { signature: _s, ...headers } = signV4({
    method, host, path, query, payloadHash, amzDate, region: 'auto', service: 's3',
    accessKeyId: (env.R2_ACCESS_KEY_ID ?? '').trim(), secretAccessKey: (env.R2_SECRET_ACCESS_KEY ?? '').trim(),
  });
  try {
    const res = await fetch(`https://${host}${path}${query ? `?${query}` : ''}`, { method, headers, body });
    const text = await res.text();
    const code = /<Code>([^<]+)<\/Code>/.exec(text)?.[1] ?? '';
    console.log(`${label}: ${res.status} ${code}`);
  } catch (e) {
    console.log(`${label}: network error ${e.message}`);
  }
}
const b = encodeURIComponent((env.R2_BUCKET ?? '').trim());
await call('List all buckets (needs an admin token; 403 is normal for a bucket token)', 'GET', '/', '', undefined);
await call('List this bucket (read)', 'GET', `/${b}`, 'list-type=2&max-keys=1');
await call('Write a test file (write)', 'PUT', `/${b}/faromi-r2-check.txt`, '', 'ok');
await call('Delete the test file', 'DELETE', `/${b}/faromi-r2-check.txt`);
