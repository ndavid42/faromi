import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Error reporting (Dave, 2026-12-18): errors in the page are sent to the server, which keeps them
 * in errors.jsonl on the Pi. Only the message, where it happened, the build and the browser are
 * sent; nothing about the player. At most 10 different errors per page load.
 */
const sent = new Set<string>();

export function reportError(error: unknown, where = ''): void {
  try {
    const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
    const key = `${e.message}|${where}`;
    if (sent.has(key) || sent.size >= 10) return;
    sent.add(key);
    // The preview outside the game's own site has no server to send to.
    if (!/^https?:$/.test(location.protocol)) return;
    const body = JSON.stringify({
      message: e.message || String(error),
      stack: e.stack ?? '',
      where: where || `${location.pathname}${location.hash}`,
      build: __APP_COMMIT__,
      view: localStorage.getItem('faromi-view') ?? '',
      lang: document.documentElement.lang,
      screen: `${window.innerWidth}x${window.innerHeight}`,
    });
    void fetch('/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  } catch {
    /* reporting must never break the game */
  }
}

export function installErrorReporting(): void {
  window.addEventListener('error', (ev) => {
    // Failed scripts or images from elsewhere carry no error object and nothing useful.
    if (!ev.error && !ev.message) return;
    reportError(ev.error ?? ev.message, ev.filename ? `${ev.filename.split('/').pop()}:${ev.lineno}:${ev.colno}` : '');
  });
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason, 'promise'));
}

/** Catches a crash while drawing the page: reports it and offers a reload instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, `render${info.componentStack ? `: ${info.componentStack.trim().split('\n')[0]}` : ''}`);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const hu = document.documentElement.lang !== 'en';
    return (
      <main className="setup crashed">
        <h1>{hu ? 'Hiba történt' : 'Something went wrong'}</h1>
        <p>{hu ? 'A hibát elküldtük. Töltsd újra az oldalt; a játékod megmaradt.' : 'The error has been reported. Reload the page; your game is kept.'}</p>
        <button className="primary big" onClick={() => location.reload()}>
          {hu ? 'Újratöltés' : 'Reload'}
        </button>
      </main>
    );
  }
}
