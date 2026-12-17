import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The version shown in the header: the repo's version and the commit it was built from.
const version = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
let commit = '';
try {
  commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  // Built outside a git checkout: show the version alone.
}

// One self-contained HTML file, so the prototype can be shared as a single page.
export default defineConfig({
  plugins: [
    react(),
    viteSingleFile(),
    // The server reads this to tell open pages when a newer version has been deployed.
    { name: 'faromi-build', transformIndexHtml: (html: string) => html.replace('<head>', `<head><meta name="faromi-build" content="${commit}">`) },
  ],
  define: { __APP_VERSION__: JSON.stringify(version.replace(/\.0$/, '')), __APP_COMMIT__: JSON.stringify(commit) },
});
