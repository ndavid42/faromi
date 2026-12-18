import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJson } from './auth.js';

/**
 * Error reports from players' browsers (Dave, 2026-12-18): one JSON line each in errors.jsonl next
 * to the saved tables, also printed to the service log. No IP address or account is stored.
 * The file is rotated at 2 MB (errors.jsonl.1 keeps the previous one).
 */
const MAX_FILE = 2 * 1024 * 1024;
const PER_HOUR = 30;
const recent = new Map<string, number[]>();

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export async function handleClientError(req: IncomingMessage, res: ServerResponse, file: string | null): Promise<void> {
  // A simple limit per address, kept in memory only.
  const who = String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? '?');
  const now = Date.now();
  const times = (recent.get(who) ?? []).filter((t) => now - t < 3600_000);
  if (times.length >= PER_HOUR) {
    res.writeHead(429).end();
    return;
  }
  times.push(now);
  recent.set(who, times);
  if (recent.size > 5000) recent.clear();
  let body: Record<string, unknown>;
  try {
    body = await readJson(req);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const entry = {
    time: new Date(now).toISOString(),
    message: text(body.message, 500),
    stack: text(body.stack, 4000),
    where: text(body.where, 200),
    build: text(body.build, 40),
    view: text(body.view, 10),
    lang: text(body.lang, 5),
    agent: text(req.headers['user-agent'], 300),
    screen: text(body.screen, 20),
  };
  if (!entry.message) {
    res.writeHead(400).end();
    return;
  }
  console.error(`client error [${entry.build}] ${entry.message} @ ${entry.where}`);
  if (file) {
    try {
      mkdirSync(dirname(file), { recursive: true });
      if (existsSync(file) && statSync(file).size > MAX_FILE) renameSync(file, `${file}.1`);
      appendFileSync(file, JSON.stringify(entry) + '\n');
    } catch (e) {
      console.error('Could not save the error report:', e);
    }
  }
  res.writeHead(204).end();
}
