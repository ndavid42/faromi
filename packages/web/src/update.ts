import { useEffect, useState } from 'react';

/**
 * Keeps every open page on the version the server serves (Dave, 2026-12-18): when a new build is
 * deployed, the page reloads itself after a short countdown, but not during a game: there it only
 * shows a notice with a reload button. Games carry on after the reload
 * (hot-seat games are saved in the browser, online tables reconnect).
 */
const listeners = new Set<(build: string) => void>();
let pending: string | null = null;

/** Called with the build the server reports (welcome message or /health). */
export function noteServerBuild(build: string | undefined): void {
  if (!build || !__APP_COMMIT__ || build === __APP_COMMIT__ || pending === build) return;
  pending = build;
  for (const l of listeners) l(build);
}

/** Guards against a reload loop when a cache still hands out the old page. */
function mayReload(build: string): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem('faromi-reloaded') ?? 'null') as { build: string; at: number } | null;
    if (last && last.build === build && Date.now() - last.at < 5 * 60_000) return false;
    sessionStorage.setItem('faromi-reloaded', JSON.stringify({ build, at: Date.now() }));
  } catch {
    // No session storage: reload anyway, once per page.
  }
  return true;
}

/** The seconds left before the reload (null: up to date), and whether it can reload by itself. */
export function useNewVersion(serverUp: boolean | null, inGame = false): { seconds: number | null; manual: boolean } {
  const [build, setBuild] = useState<string | null>(pending);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const l = (b: string) => setBuild(b);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  // Pages on the start screen or in a hot-seat game ask the server now and then too.
  useEffect(() => {
    if (!serverUp) return;
    const check = () =>
      fetch('/health', { cache: 'no-store' })
        .then((r) => r.json() as Promise<{ build?: string }>)
        .then((h) => noteServerBuild(h.build))
        .catch(() => undefined);
    check();
    const id = setInterval(check, 2 * 60_000);
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [serverUp]);
  useEffect(() => {
    if (!build) return;
    // In a game the page never reloads by itself: only a notice with a reload button (Dave, 2026-12-18).
    if (inGame) {
      setSeconds(null);
      return setManual(true);
    }
    setManual(false);
    if (!mayReload(build)) return setManual(true);
    if (document.visibilityState === 'hidden') return void location.reload();
    let left = 10;
    setSeconds(left);
    const id = setInterval(() => {
      left--;
      setSeconds(left);
      if (left <= 0) {
        clearInterval(id);
        location.reload();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [build, inGame]);
  return { seconds, manual };
}
