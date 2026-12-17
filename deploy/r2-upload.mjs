#!/usr/bin/env node
// Uploads one file to a Cloudflare R2 bucket (S3-compatible API, AWS Signature V4), with no
// dependencies. Used by backup.sh. Settings come from the environment:
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PREFIX (optional folder),
//   R2_JURISDICTION (optional: eu or fedramp, for a bucket created with that location restriction)
// Usage: node r2-upload.mjs <file> [object-name]
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** AWS Signature V4 headers for one request (exported for the test against AWS's example). */
export function signV4({ method, host, path, query = '', headers = {}, payloadHash, accessKeyId, secretAccessKey, region, service, amzDate }) {
  const date = amzDate.slice(0, 8);
  const all = { ...headers, host, 'x-amz-date': amzDate };
  if (service === 's3') all['x-amz-content-sha256'] = payloadHash;
  const names = Object.keys(all).map((k) => k.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const canonicalHeaders = names.map((k) => `${k}:${lower[k]}\n`).join('');
  const signedHeaders = names.join(';');
  const canonical = [method, path, query, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${date}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const kDate = hmac(`AWS4${secretAccessKey}`, date);
  const kSigning = hmac(hmac(hmac(kDate, region), service), 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(toSign).digest('hex');
  return {
    ...Object.fromEntries(names.filter((k) => k !== 'host').map((k) => [k, lower[k]])),
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    signature,
  };
}

async function main() {
  const [file, name] = process.argv.slice(2);
  const env = process.env;
  for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) {
    if (!env[k]) throw new Error(`${k} is not set`);
  }
  const body = readFileSync(file);
  const jurisdiction = (env.R2_JURISDICTION ?? '').trim().toLowerCase();
  const host = `${env.R2_ACCOUNT_ID.trim()}${jurisdiction ? `.${jurisdiction}` : ''}.r2.cloudflarestorage.com`;
  const key = [env.R2_PREFIX, name ?? basename(file)].filter(Boolean).join('/');
  const path = `/${env.R2_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const { signature: _s, ...headers } = signV4({
    method: 'PUT',
    host,
    path,
    headers: { 'content-type': 'application/gzip' },
    payloadHash: sha256(body),
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    region: 'auto',
    service: 's3',
    amzDate,
  });
  const res = await fetch(`https://${host}${path}`, { method: 'PUT', headers, body });
  if (!res.ok) {
    const text = await res.text();
    const hint =
      res.status === 403 && /AccessDenied/.test(text)
        ? ' (the keys are valid, but this token may not write to this bucket: check that the token has Object Read & Write on the bucket, the bucket name, and, for an EU bucket, R2_JURISDICTION=eu)'
        : /SignatureDoesNotMatch/.test(text)
          ? ' (the secret access key does not match the access key ID)'
          : /InvalidAccessKeyId/.test(text)
            ? ' (unknown access key ID)'
            : '';
    throw new Error(`R2 upload failed: ${res.status} ${text}${hint}`);
  }
  console.log(`Uploaded to R2: ${env.R2_BUCKET}/${key}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
