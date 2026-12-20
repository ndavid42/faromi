/**
 * Achievement badges: a small wooden tile with a painted panel in the group's colour and a
 * white "engraved" glyph, like the tiles of the handmade set. Plain SVG strings, so the same
 * drawing serves the game, the profile grid and the unlock popup.
 */
export type BadgeGroup = 'rummy' | 'rob' | 'win' | 'points' | 'luck' | 'keep' | 'online';

export const GROUP_COLORS: Record<BadgeGroup, [string, string]> = {
  rummy: ['#f2b630', '#c98a12'],
  rob: ['#d8463c', '#a82a22'],
  win: ['#2f6fcf', '#1d4f9e'],
  points: ['#2e9a4e', '#1d7036'],
  luck: ['#7a6c9e', '#584b7c'],
  keep: ['#d9772b', '#a8541a'],
  online: ['#1f9a9a', '#13706f'],
};

const STROKE = 'stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';
const W = `fill="none" ${STROKE}`;
const F = 'fill="#fff"';
const txt = (s: string, size = 18, y = 40) =>
  `<text x="32" y="${y}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="${size}" ${F}>${s}</text>`;
const tile = (x: number, y: number, r = 0, s = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><rect x="-6" y="-8.5" width="12" height="17" rx="2.5" fill="currentColor" ${STROKE}/><circle cx="0" cy="4" r="1.6" ${F}/></g>`;
const smiley = (x: number, y: number, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><circle r="9" ${W}/><circle cx="-3.2" cy="-2.2" r="1.4" ${F}/><circle cx="3.2" cy="-2.2" r="1.4" ${F}/><path d="M-4.5 2.5 Q0 7 4.5 2.5" ${W}/></g>`;
const star = (x: number, y: number, r: number) => {
  const p = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    return `${(x + rr * Math.cos(a)).toFixed(1)},${(y + rr * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${p}" ${F}/>`;
};
const fan = `${tile(20, 37, -18, 1.3)}${tile(44, 37, 18, 1.3)}${tile(32, 33, 0, 1.3)}`;
const crown = (y = 16, s = 1) => `<g transform="translate(32 ${y}) scale(${s})"><path d="M-11 5 L-11 -4 L-5.5 1 L0 -6 L5.5 1 L11 -4 L11 5 Z" ${F}/></g>`;
const robot = (x: number, y: number, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -8 V-11" ${W}/><circle cy="-12" r="1.8" ${F}/><rect x="-7" y="-8" width="14" height="12" rx="3" ${F}/><circle cx="-3" cy="-2.5" r="1.7" fill="currentColor"/><circle cx="3" cy="-2.5" r="1.7" fill="currentColor"/><path d="M-3 1.2 H3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M-9.5 -4 V0 M9.5 -4 V0" ${W}/></g>`;
const person = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cy="-6" r="4" ${F}/><path d="M-7 7 Q-7 -1 0 -1 Q7 -1 7 7 Z" ${F}/></g>`;
const sack = (s = 1, y = 0) =>
  `<g transform="translate(32 ${34 + y}) scale(${s})"><path d="M-6 -14 L6 -14 L3 -8 Q14 -2 13 9 Q12 16 0 16 Q-12 16 -13 9 Q-14 -2 -3 -8 Z" ${W}/><path d="M-4 -8 L4 -8" ${W}/></g>`;
const bolt = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M2 -11 L-6 2 L0 2 L-2 11 L6 -2 L0 -2 Z" ${F}/></g>`;
const cloud = (y = 26) => `<path d="M18 ${y + 8} Q12 ${y + 8} 12 ${y + 2} Q12 ${y - 4} 19 ${y - 4} Q21 ${y - 12} 30 ${y - 12} Q39 ${y - 12} 41 ${y - 4} Q52 ${y - 4} 52 ${y + 3} Q52 ${y + 8} 46 ${y + 8} Z" ${W}/>`;
const arrowsSwap = `<path d="M17 25 H44 M38 19 L44 25 L38 31" ${W}/><path d="M47 40 H20 M26 34 L20 40 L26 46" ${W}/>`;

export interface BadgeDef {
  id: string;
  group: BadgeGroup;
  hu: [string, string];
  en: [string, string];
  glyph: string;
}

export const BADGES: BadgeDef[] = [
  { id: 'rummy', group: 'rummy', hu: ['Táblás', 'Nyerj egy fordulót táblagyőzelemmel.'], en: ['Going rummy', 'Win a round by going rummy.'], glyph: fan },
  { id: 'super', group: 'rummy', hu: ['Szupertábla', 'Nyerj szupertáblával (kint a 2. körben).'], en: ['Super rummy', 'Win with a super rummy (out in cycle 2).'], glyph: `${fan}${star(48, 15, 7)}${star(16, 15, 5)}` },
  { id: 'rummyMaster', group: 'rummy', hu: ['Táblamester', '10 táblagyőzelem összesen.'], en: ['Rummy master', '10 times going rummy.'], glyph: `${crown(15, 0.9)}${tile(21, 42, -18, 1.15)}${tile(43, 42, 18, 1.15)}${tile(32, 39, 0, 1.15)}` },
  { id: 'faceUp', group: 'rummy', hu: ['Adulappal ki', 'Menj ki az adulappal.'], en: ['Out with the face-up', 'Go out with the face-up tile.'], glyph: `${tile(32, 36, -10, 1.5)}${star(46, 17, 7)}` },
  { id: 'firstRob', group: 'rob', hu: ['Első zsákmány', 'Rabolj először.'], en: ['First loot', 'Rob for the first time.'], glyph: sack() },
  { id: 'bigHaul', group: 'rob', hu: ['Nagy fogás', '100+ rabolt pont egy fordulóban.'], en: ['Big haul', 'Rob 100+ points in one round.'], glyph: `${sack(0.9, -3)}${txt('100', 11, 40)}` },
  { id: 'outlaw', group: 'rob', hu: ['Betyár', '5 rablás egy fordulóban.'], en: ['Outlaw', '5 robberies in one round.'], glyph: `<path d="M10 22 Q32 12 54 22 L52 30 Q32 22 12 30 Z" ${F}/><path d="M12 32 Q32 26 52 32 Q52 42 42 42 Q36 42 32 37 Q28 42 22 42 Q12 42 12 32 Z" ${F}/><circle cx="23" cy="35" r="3" fill="currentColor"/><circle cx="41" cy="35" r="3" fill="currentColor"/><path d="M24 50 Q32 54 40 50" ${W}/>` },
  { id: 'jokerHunter', group: 'rob', hu: ['Dzsókervadász', '10 dzsókercsere összesen.'], en: ['Joker hunter', 'Swap out 10 jokers.'], glyph: `${smiley(32, 32, 1.25)}<circle cx="32" cy="32" r="18" ${W}/><path d="M32 8 V16 M32 48 V56 M8 32 H16 M48 32 H56" ${W}/>` },
  { id: 'firstRound', group: 'win', hu: ['Első forduló', 'Nyerj meg egy fordulót.'], en: ['First round', 'Win a round.'], glyph: star(32, 33, 18) },
  { id: 'firstMatch', group: 'win', hu: ['Első parti', 'Nyerj meg egy partit.'], en: ['First match', 'Win a match.'], glyph: `<path d="M21 14 H43 V26 Q43 38 32 38 Q21 38 21 26 Z" ${F}/><path d="M21 18 H14 Q14 28 22 29 M43 18 H50 Q50 28 42 29" ${W}/><path d="M32 38 V46 M24 50 H40" ${W}/>` },
  { id: 'sweep', group: 'win', hu: ['Hatos', 'Nyerd meg egy parti mind a 6 fordulóját.'], en: ['Clean sweep', 'Win all 6 rounds of a match.'], glyph: `${txt('6', 26, 42)}<path d="M16 46 Q8 32 16 18 M48 46 Q56 32 48 18" ${W}/><path d="M13 36 l-5 -2 M12 27 l-5 0 M51 36 l5 -2 M52 27 l5 0" ${W}/>` },
  { id: 'comeback', group: 'win', hu: ['Fordulat', 'Nyerj partit úgy, hogy az 5. forduló után utolsó voltál.'], en: ['Comeback', 'Win a match after being last after round 5.'], glyph: `<path d="M18 48 V30 Q18 18 30 18 H44" ${W}/><path d="M38 11 L45 18 L38 25" ${W}/><circle cx="18" cy="50" r="3" ${F}/>` },
  { id: 'botBeater', group: 'win', hu: ['Gépverő', 'Nyerj partit 3 nehéz gép ellen (tipp nélkül).'], en: ['Bot beater', 'Win a match against 3 hard bots (no hints).'], glyph: `<rect x="17" y="20" width="30" height="24" rx="5" ${W}/><path d="M32 20 V13" ${W}/><circle cx="32" cy="12" r="2.5" ${F}/><path d="M23 28 l5 5 M28 28 l-5 5 M36 28 l5 5 M41 28 l-5 5" ${W}/><path d="M25 39 H39" ${W}/>` },
  { id: 'allSix', group: 'win', hu: ['Mind a hat', 'Nyerj meg mind a 6 fordulótípust legalább egyszer.'], en: ['All six', 'Win each of the 6 round types.'], glyph: `<rect x="14" y="14" width="36" height="36" rx="7" ${W}/>${[[24, 23], [24, 32], [24, 41], [40, 23], [40, 32], [40, 41]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" ${F}/>`).join('')}` },
  { id: 'wholeGang', group: 'win', hu: ['Névsor', 'Győzd le mind a 7 gépi játékost egy-egy partiban.'], en: ['The whole gang', 'Beat each of the 7 bots in a match.'], glyph: `${robot(18, 24, 0.66)}${robot(32, 22, 0.66)}${robot(46, 24, 0.66)}${robot(11, 45, 0.66)}${robot(25, 45, 0.66)}${robot(39, 45, 0.66)}${robot(53, 45, 0.66)}` },
  { id: 'deadHeat', group: 'win', hu: ['Holtverseny', 'Osztozz az első helyen.'], en: ['Dead heat', 'Share first place in a match.'], glyph: `<rect x="12" y="30" width="18" height="18" rx="2" ${F}/><rect x="34" y="30" width="18" height="18" rx="2" ${F}/>${star(21, 20, 7)}${star(43, 20, 7)}` },
  { id: 'club1000', group: 'points', hu: ['Ezres klub', '1000+ pont egy partiban.'], en: ['1000 club', '1000+ points in one match.'], glyph: `${txt('1000', 17, 39)}<path d="M12 46 H52" ${W}/>` },
  { id: 'clean', group: 'points', hu: ['Tiszta parti', 'Egy egész parti −100 nélkül.'], en: ['Clean match', 'A whole match without a −100.'], glyph: `<path d="M32 11 L50 18 V31 Q50 45 32 53 Q14 45 14 31 V18 Z" ${W}/><path d="M23 32 L30 39 L42 25" ${W}/>` },
  { id: 'zero', group: 'points', hu: ['Nulla', 'Fejezz be egy fordulót pontosan 0 ponttal.'], en: ['Zero', 'End a round with exactly 0 points.'], glyph: `${txt('0', 30, 43)}<path d="M18 50 L46 14" ${W}/>` },
  { id: 'caughtOut', group: 'luck', hu: ['Pórul jártál', 'Az első −100-ad.'], en: ['Caught out', 'Your first −100.'], glyph: `${cloud(26)}<path d="M22 42 l-3 7 M32 42 l-3 7 M42 42 l-3 7" ${W}/>` },
  { id: 'tripleBlow', group: 'luck', hu: ['Hármas csapás', 'Három −100 egy partiban.'], en: ['Triple blow', 'Three −100s in one match.'], glyph: `${cloud(22)}${bolt(20, 43, 0.8)}${bolt(32, 45, 0.8)}${bolt(44, 43, 0.8)}` },
  { id: 'forgotJoker', group: 'luck', hu: ['Ottfelejtett dzsóker', 'Egy forduló úgy ér véget, hogy dzsóker van a tábládon.'], en: ['Forgotten joker', 'A round ends with a joker on your rack.'], glyph: `${smiley(28, 35, 1.3)}${txt('?', 18, 22).replace('x="32"', 'x="48"')}` },
  { id: 'stuck', group: 'luck', hu: ['Elakadtunk', 'Egy forduló megegyezéssel ér véget (🏳).'], en: ['Stuck', 'A round ends by agreement (🏳).'], glyph: `<path d="M20 52 V12" ${W}/><path d="M21 14 Q30 9 36 14 Q42 19 49 14 V32 Q42 37 36 32 Q30 27 21 32 Z" ${F}/>` },
  { id: 'fourSmiles', group: 'luck', hu: ['Négy mosoly', 'Legyen egyszerre mind a 4 dzsóker a tábládon (4 dzsókeres játékban).'], en: ['Four smiles', 'Hold all 4 jokers at once (games with 4 jokers).'], glyph: `${smiley(21, 22, 0.95)}${smiley(43, 22, 0.95)}${smiley(21, 44, 0.95)}${smiley(43, 44, 0.95)}` },
  { id: 'csabi', group: 'luck', hu: ['Csabicsere', 'Próbálj nem dupla lapot becsempészni a titkos cserébe, és bukj le.'], en: ["Csabi's swap", 'Try to slip a non-duplicate tile into the secret swap, and get busted.'], glyph: `${arrowsSwap}<circle cx="50" cy="14" r="8" ${F}/><text x="50" y="18.5" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="13" fill="currentColor">!</text>` },
  { id: 'ten', group: 'keep', hu: ['Tízes', '10 lejátszott parti.'], en: ['Ten', '10 matches played.'], glyph: `${tile(32, 32, 0, 2.3).replace(/<circle[^>]*\/>/, '')}${txt('10', 16, 37)}` },
  { id: 'hundred', group: 'keep', hu: ['Százas', '100 lejátszott parti.'], en: ['Hundred', '100 matches played.'], glyph: `<circle cx="32" cy="32" r="19" ${W}/><circle cx="32" cy="32" r="14" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="2 3"/>${txt('100', 13, 37)}` },
  { id: 'streak7', group: 'keep', hu: ['Hetes széria', 'Játssz 7 egymást követő napon.'], en: ['7-day streak', 'Play on 7 days in a row.'], glyph: `<path d="M32 10 Q44 22 44 34 Q44 50 32 52 Q20 50 20 36 Q20 28 26 22 Q26 30 31 31 Q28 20 32 10 Z" ${F}/>${txt('7', 15, 47).replace(F, 'fill="currentColor"')}` },
  { id: 'daily30', group: 'keep', hu: ['Napi rutin', '30 nap legalább egy játékkal.'], en: ['Daily habit', '30 days with at least one game.'], glyph: `<rect x="13" y="16" width="38" height="34" rx="5" ${W}/><path d="M13 26 H51 M22 11 V20 M42 11 V20" ${W}/>${txt('30', 14, 45)}` },
  { id: 'firstOnline', group: 'online', hu: ['Első online parti', 'Fejezz be egy online partit.'], en: ['First online match', 'Finish an online match.'], glyph: `<circle cx="32" cy="32" r="19" ${W}/><ellipse cx="32" cy="32" rx="8" ry="19" ${W}/><path d="M13 32 H51 M16 22 H48 M16 42 H48" ${W}/>` },
  { id: 'friends', group: 'online', hu: ['Baráti kör', 'Fejezz be egy partit 3 másik emberrel (gép nélkül).'], en: ['Circle of friends', 'Finish a match with 3 other people.'], glyph: `${person(32, 17, 0.8)}${person(16, 33, 0.8)}${person(48, 33, 0.8)}${person(32, 49, 0.8)}<circle cx="32" cy="33" r="5" ${W}/>` },
  { id: 'rematch', group: 'online', hu: ['Visszavágó', 'Játssz visszavágót.'], en: ['Rematch', 'Play a rematch.'], glyph: `<path d="M16 30 Q16 17 30 17 H42" ${W}/><path d="M37 11 L43 17 L37 23" ${W}/><path d="M48 34 Q48 47 34 47 H22" ${W}/><path d="M27 41 L21 47 L27 53" ${W}/>` },
  { id: 'climber', group: 'online', hu: ['Emelkedő', 'Érj el 1600 ranglista-pontot.'], en: ['Climber', 'Reach a 1600 rating.'], glyph: `<path d="M12 48 L24 34 L32 40 L48 18" ${W}/><path d="M40 17 H49 V26" ${W}/>${txt('1600', 10, 56)}` },
  { id: 'grandmaster', group: 'online', hu: ['Nagymester', 'Érj el 1800 ranglista-pontot.'], en: ['Grandmaster', 'Reach an 1800 rating.'], glyph: `${crown(26, 1.6)}${txt('1800', 11, 50)}` },
];

/** The badge as SVG: wooden tile, coloured panel, glyph. Locked badges are drawn grey. */
export function badgeSvg(b: BadgeDef, opts: { size?: number; locked?: boolean; uid?: string } = {}): string {
  const size = opts.size ?? 64;
  const [c1, c2] = opts.locked ? ['#8c8c8c', '#6b6b6b'] : GROUP_COLORS[b.group];
  const id = `bg${opts.uid ?? b.id}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 96" width="${size * 0.833}" height="${size}" style="color:${c2}">
<defs>
<linearGradient id="${id}w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd2a4"/><stop offset="1" stop-color="#cfa771"/></linearGradient>
<linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
</defs>
<rect x="2" y="2" width="76" height="92" rx="12" fill="url(#${id}w)" stroke="#9c7748" stroke-width="2"/>
<path d="M8 22 Q40 18 72 25 M8 60 Q40 56 72 64" stroke="#b98d57" stroke-width="1" fill="none" opacity=".45"/>
<rect x="9" y="10" width="62" height="76" rx="7" fill="url(#${id}p)"/>
<g transform="translate(2.8 10.8) scale(1.16)">${b.glyph}</g>
</svg>`;
}
