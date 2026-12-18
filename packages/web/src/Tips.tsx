import { useEffect, useRef, useState } from 'react';
import type { Lang } from './i18n';

/**
 * First-game guide (Dave, 2026-12-18): one short hint at a time, for the situation the player is
 * in. Each hint shows until the player does what it says (or taps "Got it"), then never again.
 * "No more tips" turns them off; the 🎨 look panel turns them back on.
 */
export type TipId = 'swap' | 'opening' | 'firstCycle' | 'draw' | 'lay' | 'rob' | 'joker' | 'discard' | 'arrange';

const STORE = 'faromi-tips-v1';
interface Saved {
  off: boolean;
  seen: TipId[];
}
function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<Saved> | null;
    return { off: raw?.off === true, seen: Array.isArray(raw?.seen) ? raw.seen : [] };
  } catch {
    return { off: false, seen: [] };
  }
}
function save(s: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* not remembered */
  }
}
export const tipsOn = () => !load().off;
export function setTipsOn(on: boolean) {
  save(on ? { off: false, seen: [] } : { ...load(), off: true });
}

const TEXT: Record<TipId, [string, string]> = {
  swap: [
    'Ha van két egyforma lapod, az egyiket titokban felajánlhatod cserére: jelöld ki, aztán „Felajánlás”. Ha nem akarsz cserélni, nyomd meg a „Nem cserélek” gombot.',
    'If you have two identical tiles, you can secretly offer one for a swap: select it, then “Offer”. If you don’t want to swap, press “No swap”.',
  ],
  opening: [
    'Te kezdesz: neked 15 lapod van, ezért most nem húzol, csak eldobsz egyet. Húzd a lapot a saját dobott lapjaidra (a bal alsó sarokban).',
    'You start: you have 15 tiles, so you don’t draw now, just discard one. Drag a tile onto your own discard stack (bottom left corner).',
  ],
  firstCycle: [
    'Az első körben még senki sem rakhat le: csak húzol egy lapot, aztán eldobsz egyet.',
    'In the first cycle nobody may lay melds yet: you just draw a tile, then discard one.',
  ],
  draw: [
    'Húzz egy lapot: koppints a talonra (középen), vagy vedd el a jobb alsó sarokban lévő dobott lapot. A szemközti sarkokban lévők tetejét is elveheted.',
    'Draw a tile: tap the talon (in the middle), or take the tile from the discard stack in the bottom right corner. You may also take the tops of the stacks in the far corners.',
  ],
  lay: [
    'Ha van elég lapod a forduló feltételéhez (fent, sárgával), jelöld ki őket és húzd az asztalodra. A ✓ gombbal rakod le őket.',
    'If you have tiles for this round’s first meld (shown in yellow at the top), select them and drag them to your table. The ✓ button lays them down.',
  ],
  rob: [
    'Most már rabolhatsz: húzz egy lapot valaki más sorára, és cserébe ugyanannyi pontot érő lapokat kapsz a sorból.',
    'Now you can rob: drag a tile onto someone else’s meld, and you get tiles worth the same points from it in return.',
  ],
  joker: [
    'A dzsókert kicserélheted azzal a lappal, amit helyettesít: húzd a lapot a dzsókerre. A dzsóker a tábládra kerül, és ebben a lépésben le kell raknod.',
    'You can swap a joker for the tile it stands for: drag that tile onto the joker. The joker comes to your rack and must be laid this turn.',
  ],
  discard: [
    'A lépés végén dobj el egy lapot: húzd a saját dobott lapjaidra a bal alsó sarokban.',
    'End your turn by discarding a tile: drag it onto your own discard stack in the bottom left corner.',
  ],
  arrange: [
    'Amíg a többiek lépnek: a lapokat húzva rendezheted a tábládat, a bal oldali gombok pedig szín vagy szám szerint sorba rakják őket.',
    'While the others play: drag tiles to arrange your rack, and the buttons beside it sort them by colour or number.',
  ],
};

/** Shows the first unseen tip among the ones that fit now. */
export function TipBar(props: { lang: Lang; fits: TipId[] }) {
  const [saved, setSaved] = useState(load);
  const tip = saved.off ? undefined : props.fits.find((id) => !saved.seen.includes(id));
  // A tip that was on screen and no longer fits has done its job: it is seen.
  const shown = useRef<TipId | undefined>(undefined);
  useEffect(() => {
    const prev = shown.current;
    shown.current = tip;
    if (prev && prev !== tip && !props.fits.includes(prev)) {
      const s = load();
      if (!s.seen.includes(prev)) {
        const next = { ...s, seen: [...s.seen, prev] };
        save(next);
        setSaved(next);
      }
    }
  }, [tip, props.fits]);
  if (!tip) return null;
  const hu = props.lang === 'hu';
  const done = (off: boolean) => {
    const s = load();
    const next = off ? { ...s, off: true } : { ...s, seen: [...s.seen, tip] };
    save(next);
    setSaved(next);
  };
  return (
    <div className="tipbar" role="note">
      <span className="tipicon" aria-hidden="true">💡</span>
      <span className="tiptext">{TEXT[tip][hu ? 0 : 1]}</span>
      <span className="tipbtns">
        <button className="ghost" onClick={() => done(false)}>
          {hu ? 'Értem' : 'Got it'}
        </button>
        <button className="linkish" onClick={() => done(true)}>
          {hu ? 'Nincs több tipp' : 'No more tips'}
        </button>
      </span>
    </div>
  );
}
