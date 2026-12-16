/**
 * Starts the Farömi server.
 *   PORT       port to listen on (default 2567)
 *   PAGE       path of the built page (default: index.html next to this file, else the repo's web build)
 *   DATA_FILE  where tables are saved (default: data/tables.json next to this file)
 *   DB_FILE    accounts and ratings, SQLite (default: data/faromi.db next to DATA_FILE)
 *   SMTP_URL   for email sign-in codes, e.g. smtps://you%40gmail.com:app-password@smtp.gmail.com:465
 *   MAIL_FROM  sender of those emails (default: the SMTP user)
 *   MAIL_LOG=1 no SMTP: print sign-in codes in the log instead (only for trying it out)
 *   GOOGLE_CLIENT_ID  OAuth client id for "Sign in with Google"
 *   RANKED_TURN_SECONDS  turn timer at ranked tables (default 120)
 */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { logSender, smtpSender } from './mail.js';
import { GameServer } from './server.js';

const here = dirname(fileURLToPath(import.meta.url));
const page =
  process.env.PAGE ?? [join(here, 'index.html'), resolve(here, '../../web/dist/index.html')].find((p) => existsSync(p)) ?? join(here, 'index.html');
const dataFile = process.env.DATA_FILE ?? join(here, 'data', 'tables.json');
const smtp = process.env.SMTP_URL;
const mailFrom = process.env.MAIL_FROM ?? (smtp ? `Farömi <${decodeURIComponent(new URL(smtp).username)}>` : '');
const server = new GameServer({
  port: Number(process.env.PORT ?? 2567),
  pagePath: page,
  dataFile,
  dbFile: process.env.DB_FILE ?? join(dirname(dataFile), 'faromi.db'),
  mail: smtp ? smtpSender(smtp, mailFrom) : process.env.MAIL_LOG ? logSender : null,
  googleClientId: process.env.GOOGLE_CLIENT_ID || null,
  botDelay: process.env.BOT_DELAY_MS ? Number(process.env.BOT_DELAY_MS) : undefined,
  rankedTurnSeconds: process.env.RANKED_TURN_SECONDS ? Number(process.env.RANKED_TURN_SECONDS) : undefined,
  scoreSeconds: process.env.SCORE_SECONDS ? Number(process.env.SCORE_SECONDS) : undefined,
});
const port = await server.listen();
console.log(`Farömi server on http://localhost:${port} (page: ${page})`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log('Saving tables and stopping…');
    void server.close().then(() => process.exit(0));
  });
}
