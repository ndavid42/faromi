import type { Color, Tile } from '@faromi/engine';
import type { ReactNode } from 'react';
import type { Lang } from './i18n';
import { LangFlags } from './Slots';
import { TileView } from './TileView';
import { JOKER_ANIM, ROB_ANIM, RulesAnim, TURN_ANIM } from './RulesAnim';

/**
 * The rules for people who have never played Farömi: short sections, each with tiles to look at.
 * Bilingual in place: every text is given as [Hungarian, English].
 */

let nextId = 1;
const C: Record<string, Color> = { r: 'red', b: 'blue', y: 'yellow', g: 'green' };
/** "r7" is red 7, "j" or "jr" a joker. */
function tile(code: string): Tile {
  if (code.startsWith('j')) return { id: nextId++, joker: true, color: C[code[1] ?? 'r']!, value: 0 } as Tile;
  return { id: nextId++, joker: false, color: C[code[0]!]!, value: Number(code.slice(1)) } as Tile;
}

function Tiles(props: { codes: string; bad?: boolean; note?: string; gapAfter?: number[] }) {
  const codes = props.codes.split(' ');
  return (
    <span className={`rtiles ${props.bad ? 'bad' : ''}`}>
      {codes.map((c, i) => (
        <span key={i} className={props.gapAfter?.includes(i) ? 'gapafter' : ''}>
          <TileView tile={tile(c)} small />
        </span>
      ))}
      {props.bad ? <span className="mark bad">✗</span> : props.note === undefined ? null : <span className="mark ok">{props.note || '✓'}</span>}
    </span>
  );
}

export function RulesPage(props: { lang: Lang; onClose: () => void; setLang: (l: Lang) => void }) {
  const hu = props.lang === 'hu';
  const L = (h: ReactNode, e: ReactNode) => (hu ? h : e);
  return (
    <div className="rulespage" role="dialog" aria-modal="true">
      <div className="rulesinner">
        <div className="ruleshead">
          <h1>{L('A Farömi szabályai', 'How to play Farömi')}</h1>
          <div className="rulesbar">
            <LangFlags lang={props.lang} setLang={props.setLang} />
            <button className="ghost" onClick={props.onClose}>
              ✕ {L('Bezárás', 'Close')}
            </button>
          </div>
        </div>

        <p className="lead">
          {L(
            'A Farömi egy családi römi 2–4 játékosnak. Számozott lapokból sorokat raksz le az asztalra, és aki elsőként kiüríti a tábláját, megnyeri a fordulót. Egy parti 6 fordulóból áll, és a végén a legtöbb pontot gyűjtő játékos nyer.',
            'Farömi is a family rummy game for 2 to 4 players. You lay numbered tiles on the table in groups called melds, and the first player to empty their rack wins the round. A match has 6 rounds, and the player with the most points at the end wins.',
          )}
        </p>

        <nav className="rulestoc">
          {[
            ['r-tiles', L('A lapok', 'The tiles')],
            ['r-melds', L('Sorok', 'Melds')],
            ['r-round', L('Egy forduló', 'A round')],
            ['r-turn', L('Egy lépés', 'Your turn')],
            ['r-first', L('Első lerakás', 'First meld')],
            ['r-rob', L('Rablás', 'Robbery')],
            ['r-win', L('Győzelem és pontok', 'Winning and points')],
            ['r-app', L('Így játszol itt', 'Playing in the app')],
          ].map(([id, label]) => (
            <a key={id as string} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id as string)?.scrollIntoView({ behavior: 'smooth' }); }}>
              {label}
            </a>
          ))}
        </nav>

        <section id="r-tiles">
          <h2>{L('A lapok', 'The tiles')}</h2>
          <p>
            {L(
              'Négy szín van (piros, kék, sárga és zöld vagy fekete), mindegyikben 1-től 13-ig minden szám kétszer. Ez 104 lap, és jön hozzá 2 vagy 4 dzsóker (mosolygós lap).',
              'There are four colours (red, blue, yellow, and green or black), each with the numbers 1 to 13 twice. That is 104 tiles, plus 2 or 4 jokers (the smiley tiles).',
            )}
          </p>
          <Tiles codes="r7 b7 y7 g7 jb" />
          <p>
            {L(
              'A dzsóker bármelyik lapot helyettesítheti bármelyik sorban. A lapjaidat a tábládon tartod, a többiek nem látják őket.',
              'A joker can stand for any tile in any meld. You keep your tiles on your rack, hidden from the others.',
            )}
          </p>
        </section>

        <section id="r-melds">
          <h2>{L('Sorok', 'Melds')}</h2>
          <p>{L('Kétféle sort rakhatsz le, mindkettő legalább 3 lapból áll:', 'There are two kinds of meld, each at least 3 tiles long:')}</p>
          <dl className="rdefs">
            <dt>{L('Számsor', 'Run')}</dt>
            <dd>
              {L('Egy szín, egymás utáni számok.', 'One colour, consecutive numbers.')}
              <Tiles codes="b4 b5 b6 b7" note="" />
            </dd>
            <dt>{L('Színsor', 'Set')}</dt>
            <dd>
              {L('Ugyanaz a szám, különböző színekben (3 vagy 4 lap).', 'The same number in different colours (3 or 4 tiles).')}
              <Tiles codes="r9 b9 y9" note="" />
            </dd>
            <dt>{L('A 13 után', 'After 13')}</dt>
            <dd>
              {L('A 13 után jöhet még egy 1-es, de tovább nem folytatható.', 'A 1 may follow the 13, but the run cannot go on past it.')}
              <Tiles codes="y11 y12 y13 y1" note="" />
              <Tiles codes="y13 y1 y2" bad />
            </dd>
            <dt>{L('Dzsókerrel', 'With a joker')}</dt>
            <dd>
              {L('A dzsóker kitölti a hiányzó helyet.', 'The joker fills the missing place.')}
              <Tiles codes="g3 jg g5" note="" />
            </dd>
          </dl>
        </section>

        <section id="r-round">
          <h2>{L('Egy forduló', 'A round')}</h2>
          <ol>
            <li>
              <b>{L('Osztás.', 'Deal.')}</b>{' '}
              {L(
                'Mindenki 14 lapot kap, kivéve az osztó után következő játékost: ő 15-öt, és ő kezd. Középen marad a talon (lefordított lapok), benne egy felfordított lappal, az adulappal. Minden játékosnak van egy dobott lapok kupaca az asztal sarkában, a bal keze felől.',
                'Everyone gets 14 tiles, except the player after the dealer, who gets 15 and starts. The rest stays in the middle as the talon, face down, with one tile face up: the adulap. Each player has a discard pile in the corner on their left.',
              )}
            </li>
            <li>
              <b>{L('Csere (nem kötelező).', 'Swap (optional).')}</b>{' '}
              {L(
                'Ha egy lapból kettő van nálad, az egyiket titokban felajánlhatod cserére. A gép párba állítja a felajánlott lapokat, és egyet egyért cserél; előre senki sem látja, mit kap.',
                'If you hold two of the same tile, you may secretly offer one of them. Offered tiles are swapped one for one between players, and nobody sees what they get until the swap is done.',
              )}
            </li>
            <li>
              <b>{L('Első kör.', 'First cycle.')}</b>{' '}
              {L(
                'A 15 lapos játékos egy lap eldobásával kezd. Amíg újra rá nem kerül a sor, mindenki csak húz és dob, sort még senki nem rakhat le.',
                'The player with 15 tiles opens by discarding one tile. Until it is their turn again, everyone only draws and discards; nobody may lay melds yet.',
              )}
            </li>
            <li>
              <b>{L('Utána', 'After that')}</b>{' '}
              {L(
                'az óramutató járása szerint jönnek a lépések, amíg valaki ki nem megy.',
                'players take turns clockwise until someone goes out.',
              )}
            </li>
          </ol>
        </section>

        <section id="r-turn">
          <h2>{L('Egy lépés', 'Your turn')}</h2>
          <RulesAnim lang={props.lang} spec={TURN_ANIM} />
          <ol>
            <li>
              <b>{L('Húzás: legalább 1, legfeljebb 3 lap.', 'Draw: at least 1 tile, at most 3.')}</b>
              <ul>
                <li>{L('1 lap a talonból, VAGY a jobb oldali dobott lapok tetejéről (amit az előző játékos dobott).', '1 tile from the talon, OR the top tile of the discard pile on your right (what the previous player threw away).')}</li>
                <li>{L('Ezen felül, ha akarod, a szemközti dobott lapok legfelső lapja is a tiéd lehet.', 'On top of that, you may also take the top tile of the discard piles opposite you.')}</li>
                <li>{L('A saját (bal oldali) dobott lapjaidról nem húzhatsz.', 'You never take from your own pile, the one on your left.')}</li>
                <li>{L('Az adulapot csak akkor veheted el, ha vele még ebben a lépésben kimész, és nem húztál a talonból vagy a jobb oldali kupacból.', 'You may take the adulap only if it lets you go out this turn and you did not draw from the talon or the right-hand pile.')}</li>
              </ul>
            </li>
            <li>
              <b>{L('Lerakás.', 'Lay melds.')}</b>{' '}
              {L(
                'Lerakhatsz új sorokat, a saját soraidat bővítheted a végükön, és (az első lerakásod utáni körtől) rabolhatsz.',
                'Lay new melds, extend your own melds at their ends, and (from the cycle after your first meld) rob.',
              )}
            </li>
            <li>
              <b>{L('Dobás.', 'Discard.')}</b>{' '}
              {L('Egy lapot a bal oldali kupacodra dobsz; ezzel véget ér a lépésed.', 'Put one tile on your discard pile on the left; that ends your turn.')}
            </li>
          </ol>
        </section>

        <section id="r-first">
          <h2>{L('Első lerakás', 'First meld')}</h2>
          <p>
            {L(
              'Minden fordulóban az első lerakásodnak egyszerre, egy lépésben kell tartalmaznia az alábbiakat (lehet benne több sor is). Utána bármilyen sort rakhatsz, de a forduló minimális hosszát minden sornak teljesítenie kell.',
              'In each round your first lay-down must contain at least the melds below, all in one turn (it may contain more). After that any meld is fine, but every meld must still meet the round’s minimum length.',
            )}
          </p>
          <table className="rtable">
            <thead>
              <tr>
                <th>{L('Forduló', 'Round')}</th>
                <th>{L('Számsor', 'Run')}</th>
                <th>{L('Színsor', 'Set')}</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['1', L('3 lap', '3 tiles'), L('nincs', 'none')],
                ['2', L('3 lap', '3 tiles'), L('3 lap', '3 tiles')],
                ['3', L('4 lap', '4 tiles'), L('nincs', 'none')],
                ['4', L('4 lap', '4 tiles'), L('4 lap, mind a 4 szín', '4 tiles, all 4 colours')],
                ['5', L('5 lap', '5 tiles'), L('nincs', 'none')],
                ['6', L('5 lap', '5 tiles'), L('5 lap, egy szín kétszer', '5 tiles, one colour twice')],
              ].map(([r, run, set]) => (
                <tr key={r as string}>
                  <td>{r}</td>
                  <td>{run}</td>
                  <td>{set}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {L('Az 1., 3. és 5. fordulóban egyáltalán nincs színsor, csak számsor. A 6. forduló színsora például:', 'Rounds 1, 3 and 5 have no sets at all, only runs. A round 6 set looks like this:')}
          </p>
          <Tiles codes="r5 b5 y5 g5 g5" note="" />
        </section>

        <section id="r-rob">
          <h2>{L('Rablás', 'Robbery')}</h2>
          <p>
            {L(
              'Ez teszi a Farömit különlegessé. Az első lerakásod utáni körtől egy lapodat hozzárakhatod egy másik játékos sorához, és cserébe ugyanannyi pontot érő lapot elveszel belőle. A lapok értéke: 1–9 = 5 pont, 10–13 = 10 pont.',
              'This is what makes Farömi special. From the cycle after your first meld, you may add one of your tiles to another player’s meld and take out tiles worth the same points. Tile values: 1 to 9 = 5 points, 10 to 13 = 10 points.',
            )}
          </p>
          <RulesAnim lang={props.lang} spec={ROB_ANIM} />
          <ul>
            <li>{L('Számsorhoz csak a végére rakhatsz, és csak középső lapot vehetsz ki (dzsókert soha).', 'In a run you add at an end and may only take middle tiles (never a joker).')}</li>
            <li>
              {L('5 pontért 5 pont: a', '5 points for 5:')} <Tiles codes="b3 b4 b5" /> {L('sorhoz rakott', 'plus')} <Tiles codes="b6" />{' '}
              {L('kivesz egy középső lapot:', 'takes a middle tile:')} <Tiles codes="b3 b5 b6" gapAfter={[0]} />
            </li>
            <li>
              {L('10 pontért 2 × 5: a', '10 points for 2 × 5:')} <Tiles codes="y7 y8 y9" /> {L('sorhoz rakott', 'plus')} <Tiles codes="y10" />{' '}
              {L('kivesz kettőt; marad', 'takes two, leaving')} <Tiles codes="y7 y10" gapAfter={[0]} />{' '}
              {L('(ez így is érvényes).', '(still a valid meld).')}
            </li>
            <li>{L('A rabolt lapok a táblád mellé kerülnek: nem rakhatod le őket, csak a pontjuk számít a forduló végén.', 'Stolen tiles go beside your rack: you can’t play them, they only count as points at the end of the round.')}</li>
            <li>{L('Ha nincs megfelelő középső lap, a pontokat egy segédlap formájában kapod meg.', 'If no middle tile fits, you get the points as a substitute tile (segédlap).')}</li>
            <li>
              {L('Színsorok: a 2. fordulóban a hiányzó 4. színnel rabolhatsz, és bármelyik lapot elveheted; a 4. fordulóban a színsor nem rabolható; a 6.-ban a duplán szereplő szín egyik lapját cserélheted másik színre.', 'Sets: in round 2 you rob by adding the missing 4th colour and take any one tile; in round 4 sets cannot be robbed; in round 6 you replace one tile of the doubled colour with another colour.')}
            </li>
            <li>
              <b>{L('Dzsóker csere:', 'Joker swap:')}</b>{' '}
              {L(
                'bármelyik sorból kiveheted a dzsókert, ha a helyére teszed az igazi lapot, a dzsóker a tábládra kerül, és még ebben a lépésben le kell raknod (új sorban, rablásban vagy a saját sorod végén), mielőtt eldobsz.',
                'you may take a joker out of any meld by putting the real tile in its place, the joker goes to your rack, and you must lay it in the same turn (in a new meld, a robbery or at the end of your own meld) before you discard.',
              )}
              <RulesAnim lang={props.lang} spec={JOKER_ANIM} />
            </li>
          </ul>
        </section>

        <section id="r-win">
          <h2>{L('Győzelem és pontok', 'Winning and points')}</h2>
          <p>
            {L(
              'Az nyeri a fordulót, aki minden lapját lerakta vagy rablásra használta, az utolsót eldobja, és üres a táblája.',
              'You win the round when you have laid or robbed with all your tiles, discard your last one, and your rack is empty.',
            )}
          </p>
          <table className="rtable">
            <tbody>
              <tr>
                <td>{L('Győzelem', 'Normal win')}</td>
                <td>+100</td>
              </tr>
              <tr>
                <td>{L('Táblagyőzelem: egyetlen lépésben rakod le az összes lapodat, korábbi lerakás nélkül', 'Going rummy: you lay all your tiles in a single turn, with nothing laid before')}</td>
                <td>+200</td>
              </tr>
              <tr>
                <td>{L('Szupertábla: táblagyőzelem már a második körben', 'Super rummy: going rummy already in the second cycle')}</td>
                <td>+300</td>
              </tr>
            </tbody>
          </table>
          <p>
            {L(
              'A forduló végén mindenki megkapja a lerakott sorai és a rabolt lapjai pontját, és levonják tőle a tábláján maradt lapokat. A győztes ehhez kapja a bónuszt. Aki egy sort sem rakott le, −100 pontot kap. A táblán maradt dzsóker −5 (vagy beállítástól függően −50) pont.',
              'At the end of the round everyone scores the points of their melds and stolen tiles, minus the tiles still on their rack. The winner adds the bonus. A player with no meld on the table scores −100. A joker left on the rack costs 5 points (or 50, depending on the setting).',
            )}
          </p>
          <p>
            {L('Például', 'For example')} <Tiles codes="g2 g3 g4" /> = 15, <Tiles codes="y11 y12 y13 y1" /> = 40 {L('pont (a 13 utáni 1-es 10 pontot ér).', 'points (the 1 after 13 is worth 10).')}
          </p>
          <p>{L('6 forduló után a legtöbb ponttal rendelkező játékos nyeri a partit.', 'After 6 rounds, the player with the most points wins the match.')}</p>
        </section>

        <section id="r-app">
          <h2>{L('Így játszol itt', 'Playing in the app')}</h2>
          <ul>
            <li>{L('Húzás: kattints a talonra, vagy húzd a dobott lapok legfelső lapját a tábládra.', 'Draw: click the talon, or drag the top tile of a discard pile onto your rack.')}</li>
            <li>{L('Új sor: húzd a lapokat a saját asztalodra, majd nyomd meg a „Lerakás” gombot. Több kijelölt lapot együtt is húzhatsz.', 'New meld: drag tiles onto your own table area, then press “Lay down”. You can drag several selected tiles together.')}</li>
            <li>{L('Hozzárakás és rablás: húzd a lapot egy sorra. Csak azok a helyek világítanak, ahová a lap illik; a rablás automatikusan a legtöbb pontot adja.', 'Adding and robbing: drag a tile onto a meld. Only the places it fits light up, and a robbery automatically gives you the most points.')}</li>
            <li>{L('Dobás: húzd a lapot a bal oldali kupacodra.', 'Discard: drag a tile onto your discard pile on the left.')}</li>
            <li>{L('A „Visszavonás” visszaveszi az ebben a lépésben lerakott sorokat. A 2D/3D gombbal nézetet válthatsz, a 🎨 gombbal a megjelenést.', '“Undo” takes back the melds you laid this turn. The 2D/3D button switches the view, and 🎨 changes the look.')}</li>
          </ul>
          <p>
            <button className="primary" onClick={props.onClose}>
              {L('Játsszunk!', 'Let’s play!')}
            </button>
          </p>
        </section>
      </div>
    </div>
  );
}
