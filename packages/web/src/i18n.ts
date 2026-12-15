/** Hungarian (default) and English texts. Game terms follow the rules dictionary. */
import type { Color, WinType } from '@faromi/engine';

export type Lang = 'hu' | 'en';

const T = {
  newMatch: ['Új römiparti', 'New match'],
  continueMatch: ['Folytatás', 'Continue'],
  players: ['Játékosok', 'Players'],
  playerN: ['{n}. játékos', 'Player {n}'],
  settings: ['Beállítások', 'Settings'],
  jokers: ['Dzsókerek', 'Jokers'],
  fourthColor: ['Negyedik szín', 'Fourth colour'],
  material: ['Lapok anyaga', 'Tile material'],
  wood: ['fa', 'wood'],
  plastic: ['műanyag', 'plastic'],
  jokerPenalty: ['Táblán maradt dzsóker', 'Joker left on rack'],
  points: ['pont', 'points'],
  start: ['Kezdés', 'Start'],
  round: ['{n}. forduló', 'Round {n}'],
  cycle: ['{n}. kör', 'Cycle {n}'],
  dealer: ['osztó', 'dealer'],
  talon: ['Talon', 'Talon'],
  adulap: ['Adulap', 'Face-up tile'],
  tiles: ['{n} lap', '{n} tiles'],
  drawTalon: ['Húzás a talonból', 'Draw from talon'],
  take: ['Felvétel', 'Take'],
  takeAdulap: ['Felvétel (csak a győzelemhez)', 'Take (only to win)'],
  dsOf: ['{name} dobott lapjai', '{name}’s discards'],
  dsRight: ['jobbról', 'on your right'],
  dsOpposite: ['szemben', 'opposite'],
  dsOwn: ['saját, ide dobsz', 'yours, you discard here'],
  turnOf: ['{name} lép', '{name}’s turn'],
  passTo: ['Add át a gépet: {name}', 'Pass the device to {name}'],
  passHint: ['A többiek ne nézzenek oda!', 'Others, look away!'],
  ready: ['Kész vagyok', 'I’m ready'],
  rack: ['Táblád', 'Your rack'],
  sortColor: ['Szín szerint', 'By colour'],
  sortNumber: ['Szám szerint', 'By number'],
  makeMeld: ['Sor összeállítása', 'Make a meld'],
  jokersLow: ['Dzsóker alulra', 'Jokers at the low end'],
  layMelds: ['Lerakás', 'Lay down'],
  cancel: ['Mégse', 'Cancel'],
  ok: ['Rendben', 'OK'],
  discard: ['Eldobás', 'Discard'],
  undoLays: ['Visszavonás (lerakások, adulap)', 'Undo (lays, face-up tile)'],
  add: ['Hozzáadás', 'Add'],
  rob: ['Rablás', 'Rob'],
  staged: ['Lerakásra vár', 'Ready to lay'],
  yourMelds: ['Sorok', 'Melds'],
  stolen: ['Rabolt: {n} pont', 'Stolen: {n} points'],
  pendingJoker: ['Kicserélt dzsóker: azonnal fel kell használni', 'Swapped joker: use it now'],
  jokerHint: ['Dzsóker cseréje: jelöld ki a valódi lapot, majd kattints a dzsókerre.', 'Joker swap: select the real tile, then click the joker.'],
  openingHint: ['Első lépés: csak egy lapot dobsz el.', 'Opening turn: just discard one tile.'],
  firstCycleHint: ['Első kör: csak húzás és eldobás.', 'First cycle: draw and discard only.'],
  swapTitle: ['Csere', 'Swap'],
  swapHint: [
    'Jelöld ki azokat a lapokat, amelyekből kettő van, és titokban cserélnéd. Ha nem cserélsz, csak nyomd meg a gombot.',
    'Select tiles you hold twice to swap secretly. If you don’t want to swap, just press the button.',
  ],
  offer: ['Felajánlás ({n})', 'Offer ({n})'],
  noSwap: ['Nem cserélek', 'No swap'],
  received: ['A cserében kaptad:', 'You received in the swap:'],
  robTitle: ['Rablás: mit veszel el?', 'Robbery: what do you take?'],
  robValue: ['A lapod {x} pontot ér. Elveszel: {sum}. Segédlap: {rest}.', 'Your tile is worth {x}. Taking: {sum}. Substitute tile: {rest}.'],
  roundOver: ['A forduló véget ért', 'Round over'],
  won: ['{name} nyert: {type}', '{name} won: {type}'],
  noWinner: ['Nincs győztes (közös megegyezés)', 'No winner (by agreement)'],
  meldPts: ['Sorok', 'Melds'],
  stolenPts: ['Rablás', 'Stolen'],
  rackPts: ['Tábla', 'Rack'],
  bonus: ['Bónusz', 'Bonus'],
  roundTotal: ['Forduló', 'Round'],
  matchTotal: ['Összesen', 'Total'],
  nextRound: ['Következő forduló', 'Next round'],
  matchOver: ['A römiparti véget ért', 'Match over'],
  place: ['{n}. hely', '{n}. place'],
  agreeEnd: ['Elakadt forduló befejezése', 'End a stuck round'],
  agreeConfirm: ['Mindenki egyetért, hogy a forduló győztes nélkül ér véget?', 'Does everyone agree to end the round with no winner?'],
  yes: ['Igen', 'Yes'],
  scores: ['Pontok', 'Scores'],
  selected: ['Kijelölve: {n}', 'Selected: {n}'],
  needSelect: ['Előbb jelölj ki lapot a tábládon.', 'Select tiles on your rack first.'],
  needOne: ['Pontosan egy lapot jelölj ki.', 'Select exactly one tile.'],
  notMeld: ['Ezekből a lapokból nem lesz sor.', 'These tiles do not make a meld.'],
  notFit: ['Ez a lap nem illik oda.', 'That tile does not fit there.'],
  menu: ['Új játék', 'New game'],
  quitConfirm: ['Biztosan új játékot kezdesz? A mostani elveszik.', 'Start a new game? This one will be lost.'],
  prototype: ['Prototípus', 'Prototype'],
  human: ['Ember', 'Human'],
  bot: ['gép', 'bot'],
  easy: ['könnyű', 'easy'],
  normal: ['normál', 'normal'],
  persona_kata: ['kezdő', 'beginner'],
  persona_tibi: ['kezdő, kicsit óvatos', 'beginner, a little careful'],
  persona_bence: ['bátor rabló', 'bold robber'],
  persona_olga: ['óvatos, ritkán ad lapot', 'careful, rarely feeds others'],
  persona_gizi: ['gyűjtögető', 'collector'],
  needHuman: ['Legalább egy ember játékos kell.', 'At least one human player is needed.'],
  thinking: ['{name} gondolkodik…', '{name} is thinking…'],
  waitingSwap: ['A gépi játékosok döntenek a cseréről…', 'The bots are deciding on the swap…'],
  jokerName: ['dzsóker', 'joker'],
  logTalon: ['{name} húzott a talonból', '{name} drew from the talon'],
  logTake: ['{name} felvette: {tile}', '{name} took {tile}'],
  logAdulap: ['{name} felvette az adulapot', '{name} took the face-up tile'],
  logLay: ['{name} lerakott ({n} sor)', '{name} laid {n} meld(s)'],
  logExtend: ['{name} hozzátett a sorához', '{name} added to a meld'],
  logRob: ['{name} rabolt {owner} sorából', '{name} robbed {owner}’s meld'],
  logSwap: ['{name} dzsókert cserélt', '{name} swapped a joker'],
  logDiscard: ['{name} eldobta: {tile}', '{name} discarded {tile}'],
} as const;

export type Key = keyof typeof T;

export function tr(lang: Lang, key: Key, params: Record<string, string | number> = {}): string {
  let s: string = T[key][lang === 'hu' ? 0 : 1];
  for (const [k, v] of Object.entries(params)) s = s.replace(`{${k}}`, String(v));
  return s;
}

const COLOR_NAMES: Record<Color, [string, string]> = {
  red: ['piros', 'red'],
  blue: ['kék', 'blue'],
  yellow: ['sárga', 'yellow'],
  green: ['zöld', 'green'],
  black: ['fekete', 'black'],
};

export function colorName(lang: Lang, c: Color): string {
  return COLOR_NAMES[c][lang === 'hu' ? 0 : 1];
}

const WIN_NAMES: Record<WinType, [string, string]> = {
  normal: ['győzelem (+100)', 'win (+100)'],
  rummy: ['táblagyőzelem (+200)', 'going rummy (+200)'],
  superRummy: ['szupertábla (+300)', 'super rummy (+300)'],
};

export function winName(lang: Lang, w: WinType): string {
  return WIN_NAMES[w][lang === 'hu' ? 0 : 1];
}

const REQUIREMENTS: Record<number, [string, string]> = {
  1: ['Első lerakás: 3-as számsor', 'First meld: run of 3'],
  2: ['Első lerakás: 3-as számsor + 3-as színsor', 'First meld: run of 3 + set of 3'],
  3: ['Első lerakás: 4-es számsor', 'First meld: run of 4'],
  4: ['Első lerakás: 4-es számsor + 4-es színsor (mind a 4 szín)', 'First meld: run of 4 + set of 4 (all colours)'],
  5: ['Első lerakás: 5-ös számsor', 'First meld: run of 5'],
  6: ['Első lerakás: 5-ös számsor + 5-ös színsor (egy szín kétszer)', 'First meld: run of 5 + set of 5 (one colour twice)'],
};

export function requirement(lang: Lang, round: number): string {
  return REQUIREMENTS[round]![lang === 'hu' ? 0 : 1];
}

/** Hungarian versions of the rules engine's messages (the engine speaks English). */
const ERRORS_HU: Record<string, string> = {
  'A meld needs at least one real tile.': 'Egy sorban legalább egy valódi lapnak kell lennie.',
  'A robber never takes a joker.': 'Dzsókert nem lehet elrabolni.',
  'A round 6 set has exactly one colour twice.': 'A 6. fordulóban a színsorban pontosan egy szín szerepel kétszer.',
  'A run position must be 1 to 14.': 'Érvénytelen hely a számsorban.',
  'A set with all 4 colours cannot be robbed.': 'A mind a 4 színt tartalmazó színsort nem lehet kirabolni.',
  'A tile does not match its colour in the set.': 'Egy lap nem illik a színsorba.',
  'A tile does not match its place in the run.': 'Egy lap nem illik a helyére a számsorban.',
  'A tile is taken twice.': 'Egy lapot kétszer választottál.',
  'A tile is used twice.': 'Egy lapot kétszer választottál.',
  'Add at least one tile.': 'Adj hozzá legalább egy lapot.',
  'Add the missing colour.': 'Csak a hiányzó színnel lehet rabolni.',
  'All tiles of a run must have the same colour.': 'A számsor minden lapja azonos színű legyen.',
  'All tiles of a set must have different colours.': 'A színsor lapjai különböző színűek legyenek.',
  'All tiles of a set must have the same number.': 'A színsor minden lapján ugyanaz a szám legyen.',
  'Choose the one tile to take.': 'Válaszd ki az elvett lapot.',
  'Draw before laying any tiles.': 'Előbb húzz, csak utána rakj le.',
  'Draw first.': 'Előbb húzz.',
  'In a run, the new tile goes on an end.': 'A számsorba az új lap csak a végére kerülhet.',
  'It is not your turn.': 'Nem te következel.',
  'Lay at least one meld.': 'Rakj le legalább egy sort.',
  'No such joker in that meld.': 'Ebben a sorban nincs ilyen dzsóker.',
  'No such meld.': 'Nincs ilyen sor.',
  'No such player.': 'Nincs ilyen játékos.',
  'Nobody may lay melds in the first cycle.': 'Az első körben senki sem rakhat le.',
  'Only jokers stand for the doubled colour: swap a joker instead of robbing.':
    'A kétszer szereplő színt csak dzsókerek adják: rablás helyett cserélj dzsókert.',
  'Only middle tiles can be taken; both end tiles stay.': 'Csak középső lapot lehet elvenni, a két szélső lap marad.',
  'Put the real tile in the joker’s place.': 'A dzsóker helyére valódi lapot tegyél.',
  'Rob with a colour other than the one that is twice in the set.': 'Olyan színnel rabolj, amely nem szerepel kétszer a színsorban.',
  'Say where the tile goes in the run.': 'Add meg, hova kerül a lap a számsorban.',
  'Say which colour the tile counts as.': 'Add meg, milyen színnek számít a lap.',
  'Sets cannot be added to in round 4.': 'A 4. fordulóban színsorhoz nem lehet hozzáadni.',
  'Swapping is only possible before the first move.': 'Cserélni csak az első lépés előtt lehet.',
  'Take one tile from a set.': 'Színsorból egy lapot vehetsz el.',
  'That DS is empty.': 'Itt nincs dobott lap.',
  'That colour is not used in this game.': 'Ez a szín nincs ebben a játékban.',
  'That is not an opposite DS.': 'Innen nem húzhatsz.',
  'That is not possible right now.': 'Ez most nem lehetséges.',
  'That tile cannot be taken from this set.': 'Ezt a lapot nem veheted el ebből a színsorból.',
  'That tile does not fit there.': 'Ez a lap nem illik oda.',
  'That tile does not fit this set.': 'Ez a lap nem illik ebbe a színsorba.',
  'That tile is not in the meld.': 'Ez a lap nincs a sorban.',
  'That tile is not on your rack.': 'Ez a lap nincs a tábládon.',
  'That tile is not the one the joker stands for.': 'A dzsóker nem ezt a lapot helyettesíti.',
  'The DS on your right is empty.': 'Jobb oldalt nincs dobott lap.',
  'The face-up tile can only be taken to go out.': 'Az adulapot csak a győzelemhez lehet felvenni.',
  'The face-up tile cannot be taken after drawing from the talon or the right DS.':
    'Az adulapot nem veheted fel, ha a talonból vagy jobbról húztál.',
  'The face-up tile is gone.': 'Már nincs adulap.',
  'The first player only discards on the opening turn.': 'A kezdő játékos az első lépésben csak eldob.',
  'The numbers of a run must follow each other without gaps.': 'A számsor számai hézag nélkül kövessék egymást.',
  'The round is not over yet.': 'A forduló még nem ért véget.',
  'The talon is empty.': 'A talon kifogyott.',
  'This set cannot be robbed.': 'Ezt a színsort nem lehet kirabolni.',
  'Tiles added to a run must follow on without gaps.': 'A számsorhoz hézag nélkül lehet hozzáadni.',
  'Tiles can only be added at the ends of a run.': 'A számsorhoz csak a végeken lehet hozzáadni.',
  'After taking the face-up tile you cannot draw from the talon or the right DS.':
    'Az adulap felvétele után nem húzhatsz a talonból vagy jobbról.',
  'Keep one tile on your rack to discard.': 'Egy lapot meg kell tartanod a tábládon, hogy eldobhasd.',
  'Use the swapped joker first.': 'Előbb használd fel a kicserélt dzsókert.',
  'With the face-up tile you must go out this turn.': 'Az adulappal ebben a lépésben nyerned kell.',
  'You already took from that DS this turn.': 'Innen már húztál ebben a lépésben.',
  'You already took the face-up tile.': 'Az adulapot már felvetted.',
  'You can draw only one tile from the talon or the right DS.': 'A talonból vagy jobbról csak egy lapot húzhatsz.',
  'You can only add to your own melds without robbing.': 'Rablás nélkül csak a saját soraidhoz adhatsz hozzá.',
  'You cannot rob your own meld.': 'A saját sorodat nem rabolhatod ki.',
  'You have already answered the swap.': 'A cserére már válaszoltál.',
  'A tile was offered twice.': 'Egy lapot kétszer ajánlottál fel.',
  'Only duplicate numbered tiles can be swapped.': 'Csak olyan lapot cserélhetsz, amelyből kettő van.',
  'You can only offer one tile of a pair you hold twice.': 'Egy párból csak az egyik lapot ajánlhatod fel.',
  'You can only offer tiles from your rack.': 'Csak a tábládon lévő lapot ajánlhatod fel.',
  'You can rob from the cycle after your first meld.': 'Rabolni az első lerakásod utáni körtől lehet.',
  'You can swap a joker from the cycle after your first meld.': 'Dzsókert az első lerakásod utáni körtől cserélhetsz.',
};

const ERROR_PATTERNS_HU: [RegExp, string][] = [
  [/^A run needs at least (\d+) tiles in this round\.$/, 'Ebben a fordulóban a számsor legalább $1 lapos.'],
  [/^A set can have at most (\d+) tiles in this round\.$/, 'Ebben a fordulóban a színsor legfeljebb $1 lapos.'],
  [/^A set needs (\d+) tiles in this round\.$/, 'Ebben a fordulóban a színsor $1 lapos.'],
  [/^No sets may be laid in round \d\.$/, 'Ebben a fordulóban nem lehet színsort lerakni.'],
  [/^Sets cannot be robbed in round \d\.$/, 'Ebben a fordulóban színsort nem lehet kirabolni.'],
  [/^You can take at most (\d+) points for that tile\.$/, 'Ezért a lapért legfeljebb $1 pontot vehetsz el.'],
  [/^Your first meld in round \d needs a run and a set\.$/, 'Az első lerakásodhoz ebben a fordulóban számsor és színsor kell.'],
  [/^Your first meld in round \d needs a run\.$/, 'Az első lerakásodhoz számsor kell.'],
];

export function translateError(lang: Lang, message: string): string {
  if (lang === 'en') return message;
  if (ERRORS_HU[message]) return ERRORS_HU[message]!;
  for (const [re, hu] of ERROR_PATTERNS_HU) if (re.test(message)) return message.replace(re, hu);
  return message;
}
