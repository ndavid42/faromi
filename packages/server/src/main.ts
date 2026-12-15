/**
 * Starts the Farömi server.
 *   PORT       port to listen on (default 2567)
 *   PAGE       path of the built page (default: index.html next to this file, else the repo's web build)
 *   DATA_FILE  where tables are saved (default: data/tables.json next to this file)
 */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameServer } from './server.js';

const here = dirname(fileURLToPath(import.meta.url));
const page =
  process.env.PAGE ?? [join(here, 'index.html'), resolve(here, '../../web/dist/index.html')].find((p) => existsSync(p)) ?? join(here, 'index.html');
const server = new GameServer({
  port: Number(process.env.PORT ?? 2567),
  pagePath: page,
  dataFile: process.env.DATA_FILE ?? join(here, 'data', 'tables.json'),
});
const port = await server.listen();
console.log(`Farömi server on http://localhost:${port} (page: ${page})`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log('Saving tables and stopping…');
    void server.close().then(() => process.exit(0));
  });
}
