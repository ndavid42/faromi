/**
 * Version history shown to players, newest first (reviewed by Dave before release).
 * Add a new entry at the top for each release and bump the root package.json version to match:
 * players whose last seen version is older get a "What's new" box with every newer entry.
 */
export interface Release {
  version: string;
  /** ISO date. */
  date: string;
  hu: string[];
  en: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.0',
    date: '2026-12-20',
    hu: [
      'Megérkezett az 1.0! Köszönjük mindenkinek, aki játszott, tesztelt és ötletelt. 🎉',
      'Megosztás: a römiparti végén egy képet készít az eredményről, a fordulók pontjairól, az utolsó forduló asztaláról és a parti legjobb pillanatairól. Telefonon rögtön megoszthatod, gépen letöltődik.',
      'Online statisztika: bejelentkezve a profilodon a saját statisztikád az online partijaidból, bármelyik eszközön játszottad őket.',
      'A kitüntetések felé tett haladás is a profilodon marad: a több eszközön elért táblagyőzelmek, partik és napok összeadódnak.',
    ],
    en: [
      'Version 1.0 is here! Thank you to everyone who played, tested and shared ideas. 🎉',
      'Share: at the end of a match it makes a picture of the result, every round’s points, the last round’s table and the match highlights. On a phone you can share it at once; on a computer it is downloaded.',
      'Online statistics: signed in, your profile shows your own statistics from your online matches, on whichever device you played them.',
      'Progress towards achievements is kept on your profile too: rummies, matches and days played on several devices add up.',
    ],
  },
  {
    version: '0.10',
    date: '2026-12-20',
    hu: [
      'Kitüntetések: 34 megszerezhető kitüntetés kis fa lapokként, felül felugró értesítéssel. A kezdőlapon a 🏆 gomb mutatja mindet. Bejelentkezve a profilodon is megmaradnak.',
      'A römiparti végén a legjobb pillanatok: ki rabolt a legtöbbet, ki ment ki a leggyorsabban, melyik volt a legjobb forduló.',
      'Saját statisztika a Ranglista oldalon: átlagpont, győzelem és −100 fordulótípusonként.',
      'Ha valaki táblagyőzelmet ér el, nagy arany felirat jelenik meg mindenkinél, a sajátodnál tűzijáték is.',
      'A gépek elfogadják egy elakadt forduló befejezését, és a 🏳 gomb jelzi, ha valaki befejezné.',
      'Javítva: csak gépekkel játszva egy elakadt forduló soha nem ért véget.',
    ],
    en: [
      'Achievements: 34 to earn, drawn as little wooden tiles, with a popup at the top. The 🏆 button on the start page shows them all. Signed in, they are kept on your profile too.',
      'At the end of a match, its highlights: the top robber, the fastest way out, the best round.',
      'Your own statistics on the Leaderboard page: average points, wins and −100s per round type.',
      'When someone goes rummy, a big golden banner shows for everyone, with fireworks for your own.',
      'Bots agree to end a stuck round, and the 🏳 button shows when someone wants to end.',
      'Fixed: with bots only, a stuck round never ended.',
    ],
  },
  {
    version: '0.9.1',
    date: '2026-12-20',
    hu: [
      'A römiparti végén minden forduló pontjai külön oszlopban, a forduló győztese csillaggal. A táblagyőzelem keretet, a szupertábla dupla keretet kap.',
      'Új játéknál 🎲 Véletlen gépek: a gépi játékosok helyére véletlen, különböző gépek kerülnek.',
      'A nehéz gépek (Zoli, Erzsi) most táblagyőzelemre is játszanak: ha már csak pár lap hiányzik, visszatartják a lerakást, és egyszerre raknak le mindent.',
      'Javítva: 3D-ben az asztalon túl nagy volt a dzsókerek mosolya.',
    ],
    en: [
      'At the end of a match every round’s points have their own column, the round winner starred. Going rummy gets a box, a super rummy a double box.',
      'New game: 🎲 Random bots puts different random bots in the bot seats.',
      'The hard bots (Zoli, Erzsi) now go for rummy too: when only a few tiles are missing they hold back and lay everything at once.',
      'Fixed: the jokers’ smileys were too big on the 3D table.',
    ],
  },
  {
    version: '0.9',
    date: '2026-12-19',
    hu: [
      'Új saját tartó és fa lapok, a kézzel készült készlet fényképei alapján: lépcsős tartó, a lapok felső élén csíkos évgyűrű, minden lapnak saját erezete.',
      'A kijelölt lapok sárgán, az új lap kéken világít keret helyett.',
      'Új játék közbeni sáv: kör, pontok és ikonok egy sorban (🎨 megjelenés, 📜 napló, 🏳 elakadt forduló, 📖 szabályok, nyelv, 🏠 főmenü).',
      'Új Megjelenés ablak: élő előnézet, fülek és képes választás. A műanyag lapokhoz színes szám jár, mint a bolti készleten.',
      'A „Te jössz” sáv mindig a játéktér fölött van, a teendővel együtt. 3D-ben a játékosok neve a sarkokban.',
      'Tipp és rendezés gombok egy oszlopban a tartó mellett.',
      'Telefonon: kisebb lapok (10 egy sorban), a tartó alul mindig látszik, az oldal görgethető az asztalon is, a gyors játék indítás gombja mindig látszik.',
      'Javítva: a tipp lapjának húzásakor a tippablak lapja is mozgott; a dobott lapra koppintás telefonon; a menü nyitva maradt; ablak mögött görgött az oldal.',
    ],
    en: [
      'New own rack and wooden tiles, from photos of the handmade set: a stepped rack, striped end grain on the tiles’ top edges, and every tile with its own grain.',
      'Selected tiles glow yellow and a new tile glows blue, instead of a frame.',
      'New game bar: round, scores and icons in one row (🎨 look, 📜 log, 🏳 stuck round, 📖 rules, language, 🏠 main menu).',
      'New Look window: live preview, tabs and picture choices. Plastic tiles come with coloured numbers, like the store-bought set.',
      'The “Your turn” banner is always above the table, with what to do. In 3D the players’ names are in the corners.',
      'Hint and sort buttons in one column beside the rack.',
      'On phones: smaller tiles (10 per row), the rack stays at the bottom, the page scrolls on the table too, and the quick game’s start button is always visible.',
      'Fixed: dragging a hinted tile also moved the hint’s tile; tapping a discard stack on phones; the menu stayed open; the page scrolled behind a window.',
    ],
  },
  {
    version: '0.8',
    date: '2026-12-18',
    hu: [
      'Telepíthető alkalmazás: a Farömi felkerülhet a telefon kezdőképernyőjére, és internet nélkül is elindul (ilyenkor gépi ellenfelek ellen játszhatsz).',
      'Visszavágó: a parti végén egy gombnyomással újrakezdheted ugyanazzal a társasággal.',
      'Gyors reakciók online asztalnál (👍 👏 😂 😮 …), a gépek is reagálnak néha.',
      'Tipp gomb: megmutatja, mit lépne most a nehéz gép (rangsorolt asztalnál nincs).',
      'Verziótörténet, és frissítés után „Mi újság?” ablak.',
    ],
    en: [
      'Installable app: add Farömi to your phone’s home screen; it also starts without internet (then you play against bots).',
      'Rematch: start again with the same table at the end of a match.',
      'Quick reactions at online tables (👍 👏 😂 😮 …); bots react now and then too.',
      'Hint button: shows what the hard bot would do now (not at ranked tables).',
      'Version history, and a “What’s new” box after an update.',
    ],
  },
  {
    version: '0.7.2',
    date: '2026-12-18',
    hu: [
      'Színtévesztő-barát és erős kontrasztú színek, kérésre kis formák a lapokon (🎨).',
      'Tippek kezdőknek az első játékokhoz.',
      'Animációk a szabálykönyvben: egy lépés, a rablás és a dzsókercsere.',
      'A játék nyelve a böngésző nyelvéhez igazodik.',
      'Új verziónál játék közben nincs automatikus újratöltés, csak egy értesítés.',
      'Adatvédelmi tájékoztató.',
      'Saját ikon és megosztási kép.',
      'Javítva: a 3D asztal néha fekete lett telefonon.',
    ],
    en: [
      'Colour-blind friendly and high-contrast colours, and small shapes on the tiles if you like (🎨).',
      'Tips for your first games.',
      'Animations in the rulebook: a turn, a robbery and a joker swap.',
      'The game’s language follows your browser.',
      'No automatic reload during a game when a new version arrives, only a notice.',
      'Privacy page.',
      'Own icon and share image.',
      'Fixed: the 3D table sometimes turned black on phones.',
    ],
  },
  {
    version: '0.7.1',
    date: '2026-12-18',
    hu: [
      'Új, tömörebb telefonos 3D asztal: nagyobb lapok, kétsoros talon, középre igazított sorok.',
      'A 3D nézet lett az alapértelmezett.',
      'Lerakás előtt a sor végén lévő dzsókert egy kattintással a másik végére teheted.',
      'Telefonon a fejléc gombjai két sorban; gyorsabb lapkijelölés.',
      'Javítva: az ismétlődő csereértesítés, és az új játék összekevert táblája.',
    ],
    en: [
      'New, more compact 3D table on phones: bigger tiles, the talon in two rows, centred melds.',
      '3D is now the default view.',
      'Before laying, a joker at the end of a run moves to the other end with one click.',
      'Header buttons in two rows on phones; quicker tile selection.',
      'Fixed: the swap notice repeating, and a new game’s rack coming out scrambled.',
    ],
  },
  {
    version: '0.7',
    date: '2026-12-18',
    hu: [
      'Új kezdőoldal: „Mit játszunk ma?” – Teljes parti vagy Gyors játék, ezen a gépen vagy online.',
      'Főmenü gomb a parti végén, egygombos nyelvváltó.',
      'Új verzió után az oldal magától frissül.',
    ],
    en: [
      'New start page: “What shall we play today?” – a full match or a quick game, on this device or online.',
      'Main menu button at the end of a match, one-button language switch.',
      'The page updates itself after a new version.',
    ],
  },
  {
    version: '0.6.2',
    date: '2026-12-17',
    hu: [
      'A tábládon szabadon rendezheted a lapokat, hézagokkal is.',
      'Több lapos rablás egyszerre, keretes kijelölés a táblán.',
      'Lerakásra váró sorok a 3D asztalon is.',
      'Gyors játék: egyetlen forduló, választott feltétellel.',
      'Szabályváltozás: a kicserélt dzsóker a tábládra kerül, és még ugyanabban a lépésben le kell raknod.',
      'Az animációk ki- és bekapcsolhatók.',
    ],
    en: [
      'Arrange the tiles on your rack freely, gaps included.',
      'Rob with several tiles at once; box selection on the rack.',
      'Melds waiting to be laid show on the 3D table too.',
      'Quick game: a single round with the requirement you pick.',
      'Rule change: a swapped joker goes to your rack and must be laid in the same turn.',
      'Animations can be turned on or off.',
    ],
  },
  {
    version: '0.6.1',
    date: '2026-12-17',
    hu: [
      'A lapok mozognak: húzás, dobás, lerakás és rablás animálva, 2D-ben és 3D-ben.',
      'Hangok egy igazi, kézzel készített fa készlet felvételéből, némítás gombbal.',
      'Konfetti a megnyert fordulóért, tűzijáték és dobogó érmekkel a parti végén.',
      'Ranglista győzelmekkel és érmekkel, profil statisztika, az ezen a gépen játszott partik.',
      'A lapok mintája választható: festett panel vagy színes szám.',
      'A talon a lépés végén töltődik fel; ha elfogy, a dobott lapokból új stócok lesznek.',
    ],
    en: [
      'Tiles move: draws, discards, lays and robberies are animated in 2D and 3D.',
      'Sounds recorded from a real handmade wooden set, with a mute button.',
      'Confetti for a won round, fireworks and a medal podium at the end of a match.',
      'Leaderboard with wins and medals, profile stats, matches played on this device.',
      'Choose the tile design: painted panel or coloured number.',
      'The talon refills at the end of a turn; when it runs out, the discard stacks become new stacks.',
    ],
  },
  {
    version: '0.6',
    date: '2026-12-16',
    hu: [
      '3D asztal, 2D/3D váltással.',
      'Megjelenés: fa vagy műanyag lapok, negyedik szín, terítő és tábla színe.',
      'Szabályok oldal új játékosoknak.',
      'A gépek is részt vesznek a cserében; új, nehéz szint (Zoli, Erzsi).',
      'A kirabolt sorok jelölése.',
      'Színsorban a dzsóker bármelyik hiányzó színre cserélhető.',
    ],
    en: [
      '3D table, switchable with 2D.',
      'Look: wood or plastic tiles, fourth colour, tablecloth and rack colour.',
      'Rules page for new players.',
      'Bots join the swap; new hard level (Zoli, Erzsi).',
      'Robbed melds are marked.',
      'A joker in a set can be swapped for any missing colour.',
    ],
  },
  {
    version: '0.5',
    date: '2026-12-16',
    hu: [
      'Bejelentkezés Google-fiókkal, rangsorolt asztalok Élő-pontszámmal és 120 másodperces lépésidővel.',
      'Fogd és vidd: a lapokat húzással dobhatod el, teheted sorhoz vagy dzsókerre.',
      'Automatikus rablás: a legtöbb pontot kapod a legkevesebb lappal.',
      'Alapból 2 dzsóker; telefonos elrendezés.',
    ],
    en: [
      'Sign in with Google; ranked tables with Elo ratings and a 120-second turn clock.',
      'Drag and drop: drag tiles to discard, to a meld or onto a joker.',
      'Automatic robbery: you get the most points for the fewest tiles.',
      '2 jokers by default; phone layout.',
    ],
  },
  {
    version: '0.4',
    date: '2026-12-16',
    hu: ['Online játék: privát asztalok 4 betűs kóddal és meghívó linkkel, a szabad helyekre gép ülhet.', 'Élesben a faromi.ndavid.eu címen.'],
    en: ['Online play: private tables with a 4-letter code and an invite link; bots can take free seats.', 'Live at faromi.ndavid.eu.'],
  },
  {
    version: '0.3',
    date: '2026-12-15',
    hu: ['Gépi ellenfelek: Kata és Tibi (könnyű), Bence, Olga és Gizi (közepes).'],
    en: ['Computer opponents: Kata and Tibi (easy), Bence, Olga and Gizi (normal).'],
  },
  {
    version: '0.2',
    date: '2026-12-15',
    hu: ['Az első játszható változat: egy gépen, felváltva, 2D asztallal.'],
    en: ['The first playable version: on one device, taking turns, with a 2D table.'],
  },
  {
    version: '0.1',
    date: '2026-12-15',
    hu: ['A Farömi szabályai programként: a játékmotor, 61 teszttel.'],
    en: ['Farömi’s rules as a program: the game engine, with 61 tests.'],
  },
];

const SEEN_STORE = 'faromi-seen-version';

/** Compares version strings like 0.6.2 and 0.7. */
export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

/**
 * Releases this player hasn't seen yet. A first visit sees none (everything is new then);
 * a player from before this feature (has other Farömi data) last saw 0.7.2.
 */
export function unseenReleases(current = CHANGELOG[0]!.version): Release[] {
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(SEEN_STORE);
    if (!seen) {
      const returning = Object.keys(localStorage).some((k) => k.startsWith('faromi-') && k !== SEEN_STORE);
      if (!returning) {
        localStorage.setItem(SEEN_STORE, current);
        return [];
      }
      seen = '0.7.2';
    }
  } catch {
    return [];
  }
  return CHANGELOG.filter((r) => newer(r.version, seen!));
}

export function markSeen(current = CHANGELOG[0]!.version): void {
  try {
    localStorage.setItem(SEEN_STORE, current);
  } catch {
    /* shows again next time */
  }
}
