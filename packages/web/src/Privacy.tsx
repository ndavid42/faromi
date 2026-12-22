import type { ReactNode } from 'react';
import type { Lang } from './i18n';
import { LangFlags } from './Slots';

/**
 * What Farömi stores and why (Dave, 2026-12-18). Written to match what the code really does:
 * update it when storage changes (look.ts, Online.tsx, server db.ts, errors.ts).
 */
const CONTACT = 'contact@ndavid.eu';

export function PrivacyPage(props: { lang: Lang; onClose: () => void; setLang: (l: Lang) => void }) {
  const hu = props.lang === 'hu';
  const L = (h: ReactNode, e: ReactNode) => (hu ? h : e);
  return (
    <div className="rulespage privacy" role="dialog" aria-modal="true">
      <div className="rulesinner">
        <div className="ruleshead">
          <h1>{L('Adatvédelem', 'Privacy')}</h1>
          <div className="rulesbar">
            <LangFlags lang={props.lang} setLang={props.setLang} />
            <button className="ghost" onClick={props.onClose}>
              ✕ {L('Bezárás', 'Close')}
            </button>
          </div>
        </div>

        <p className="lead">
          {L(
            'A Farömi egy ingyenes hobbiprojekt. Nincs benne reklám, és nem használ sütiket. Csak azt tároljuk, ami a játékhoz kell.',
            'Farömi is a free hobby project. It has no ads and uses no cookies. Only what the game needs is stored.',
          )}
        </p>

        <h2>{L('A böngésződben', 'In your browser')}</h2>
        <p>
          {L(
            'A böngésződ helyi tárolójában (localStorage) marad, és nem kerül a szerverre: a beállításaid (megjelenés, nyelv, hang, 2D/3D), az egy gépen játszott parti állása, a tábla elrendezése, a beírt neved, a saját partijaid listája, az utoljára látott verzió száma, és ha bejelentkeztél, a belépési kulcsod. Az online asztalhoz egy jegyet is megjegyez, hogy vissza tudj ülni. A böngésző a játék oldalának egy másolatát is eltárolja, hogy internet nélkül is elinduljon. Bármikor törölheted a böngésző „Webhelyadatok törlése” funkciójával.',
            'Kept in your browser’s local storage, not sent to the server: your settings (look, language, sound, 2D/3D), the game you play on this device, your rack layout, the name you typed, your own match list, the last version you saw, and your sign-in key if you signed in. For online tables it keeps a ticket so you can take your seat back. The browser also keeps a copy of the game’s page, so it starts without internet. You can remove all of it with your browser’s “clear site data”.',
          )}
        </p>

        <h2>{L('Látogatottság', 'Visitor numbers')}</h2>
        <p>
          {L(
            'Hogy lássam, hányan játszanak, a Cloudflare Web Analytics számolja a látogatásokat. Nem használ sütit, nem követ más oldalakon, és nem készít rólad profilt: csak összesített számokat látok (például hány oldalmegnyitás volt, milyen országból, milyen eszközről).',
            'To see how many people play, Cloudflare Web Analytics counts visits. It uses no cookies, does not follow you to other sites and builds no profile of you: I only see totals (such as page views, countries and device types).',
          )}
        </p>

        <h2>{L('Fiók (Google-bejelentkezés)', 'Account (Google sign-in)')}</h2>
        <p>
          {L(
            'Bejelentkezni nem kötelező; vendégként is játszhatsz, csak a ranglistára nem kerülsz fel. Ha bejelentkezel, ezt tároljuk: a neved, az e-mail-címed, a Google-fiókod azonosítóját, a pontszámodat (Élő) és a lejátszott online partijaid eredményét. Ezekre a fiókodhoz, a ranglistához és a statisztikádhoz van szükség. A ranglistán csak a neved és a pontszámod látszik, az e-mail-címed soha. A Google bejelentkező gombja csak a bejelentkezési oldalon töltődik be.',
            'Signing in is optional; guests can play too, they just don’t appear on the leaderboard. If you sign in, we store your name, your email address, your Google account ID, your rating (Elo) and the results of your online matches. They are needed for your account, the leaderboard and your stats. The leaderboard shows only your name and rating, never your email. Google’s sign-in button loads only on the sign-in page.',
          )}
        </p>

        <h2>{L('Online asztalok', 'Online tables')}</h2>
        <p>
          {L(
            'Az online asztal állását (a beírt nevekkel együtt) a szerver tárolja, amíg az asztal él; egy hétig használatlan asztal magától törlődik, a véget ért partik asztalai hamarabb.',
            'The state of an online table (with the names typed in) is kept on the server while the table is in use; a table unused for a week is removed by itself, finished ones sooner.',
          )}
        </p>

        <h2>{L('Hibajelentések', 'Error reports')}</h2>
        <p>
          {L(
            'Ha a játék hibára fut, a böngésző elküldi a hiba szövegét, a játék verzióját, a böngésző típusát és a képernyő méretét, hogy javítani tudjuk. IP-címet és a játékosra utaló adatot nem tárolunk benne.',
            'When the game runs into an error, the browser sends the error message, the game version, the browser type and the screen size so it can be fixed. No IP address or anything about the player is stored with it.',
          )}
        </p>

        <h2>{L('Hol vannak az adatok?', 'Where is the data?')}</h2>
        <p>
          {L(
            'A Farömi a fejlesztő saját szerverén fut, a Cloudflare hálózatán keresztül érhető el (a Cloudflare a kapcsolat továbbításához látja az IP-címedet). Az adatokról éjszakánként biztonsági másolat készül, amelyet legfeljebb 60 napig őrzünk. Adatot nem adunk el és nem adunk tovább.',
            'Farömi runs on the developer’s own server and is reached through Cloudflare’s network (Cloudflare sees your IP address to pass the connection on). The data is backed up nightly, and backups are kept for up to 60 days. Data is never sold or passed on.',
          )}
        </p>

        <h2>{L('A jogaid', 'Your rights')}</h2>
        <p>
          {L('Kérheted, hogy megmutassuk, kijavítsuk vagy töröljük a fiókod adatait. Írj erre a címre: ', 'You can ask to see, correct or delete your account data. Write to ')}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
          {L('. Törléskor a fiókod és a belépéseid megszűnnek, a régi partik eredményeiben a neved marad, de már nem kapcsolódik hozzád.', '. Deleting removes your account and sign-ins; past match results keep your name but are no longer linked to you.')}
        </p>
        <p className="muted small">{L('Utoljára frissítve: 2026. december 18.', 'Last updated: 18 December 2026.')}</p>
      </div>
    </div>
  );
}
