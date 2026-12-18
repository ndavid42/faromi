import { type ReactNode, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

/** Places in the page header that the game table fills: info on the left, the opposite player in the middle, actions and scores on the right. */
export interface Slots {
  info: HTMLElement | null;
  log: HTMLElement | null;
  top: HTMLElement | null;
  actions: HTMLElement | null;
  scores: HTMLElement | null;
}

export const SlotContext = createContext<Slots>({ info: null, log: null, top: null, actions: null, scores: null });

/** Renders its children into a header slot (nothing until the slot exists). */
export function Slot(props: { to: keyof Slots; children: ReactNode }) {
  const el = useContext(SlotContext)[props.to];
  return el ? createPortal(props.children, el) : null;
}

/**
 * Language switch: one button with the flag cut diagonally, Hungarian top left and English
 * bottom right (Dave, 2026-12-18). The current language's half is bright; a click switches.
 */
export function LangFlags(props: { lang: 'hu' | 'en'; setLang: (l: 'hu' | 'en') => void }) {
  const hu = props.lang === 'hu';
  const label = hu ? 'English' : 'Magyar';
  return (
    <button className="flag langtoggle" title={label} aria-label={hu ? 'Switch to English' : 'Váltás magyarra'} onClick={() => props.setLang(hu ? 'en' : 'hu')}>
      <svg viewBox="0 0 60 40" aria-hidden="true">
        <defs>
          <clipPath id="lt-hu">
            <polygon points="0,0 60,0 0,40" />
          </clipPath>
          <clipPath id="lt-uk">
            <polygon points="60,0 60,40 0,40" />
          </clipPath>
        </defs>
        <g clipPath="url(#lt-hu)" opacity={hu ? 1 : 0.45}>
          <rect width="60" height="13.34" fill="#ce2939" />
          <rect y="13.33" width="60" height="13.34" fill="#fff" />
          <rect y="26.66" width="60" height="13.34" fill="#477050" />
        </g>
        <g clipPath="url(#lt-uk)" opacity={hu ? 0.45 : 1}>
          <rect width="60" height="40" fill="#012169" />
          <path d="M0,0 60,40 M60,0 0,40" stroke="#fff" strokeWidth="8" />
          <path d="M0,0 60,40 M60,0 0,40" stroke="#c8102e" strokeWidth="3" />
          <path d="M30,0 V40 M0,20 H60" stroke="#fff" strokeWidth="12" />
          <path d="M30,0 V40 M0,20 H60" stroke="#c8102e" strokeWidth="7" />
        </g>
        <path d="M60,0 0,40" stroke="rgba(0,0,0,.35)" strokeWidth="1.5" />
      </svg>
    </button>
  );
}
