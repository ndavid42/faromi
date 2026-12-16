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

/** Language switch as two flags. */
export function LangFlags(props: { lang: 'hu' | 'en'; setLang: (l: 'hu' | 'en') => void }) {
  return (
    <span className="flags" role="group" aria-label="Nyelv / Language">
      <button className={`flag ${props.lang === 'hu' ? 'on' : ''}`} title="Magyar" aria-label="Magyar" aria-pressed={props.lang === 'hu'} onClick={() => props.setLang('hu')}>
        <svg viewBox="0 0 30 20" aria-hidden="true">
          <rect width="30" height="6.67" fill="#ce2939" />
          <rect y="6.67" width="30" height="6.67" fill="#fff" />
          <rect y="13.33" width="30" height="6.67" fill="#477050" />
        </svg>
      </button>
      <button className={`flag ${props.lang === 'en' ? 'on' : ''}`} title="English" aria-label="English" aria-pressed={props.lang === 'en'} onClick={() => props.setLang('en')}>
        <svg viewBox="0 0 60 40" aria-hidden="true">
          <clipPath id="ukc">
            <rect width="60" height="40" />
          </clipPath>
          <g clipPath="url(#ukc)">
            <rect width="60" height="40" fill="#012169" />
            <path d="M0,0 60,40 M60,0 0,40" stroke="#fff" strokeWidth="8" />
            <path d="M0,0 60,40 M60,0 0,40" stroke="#c8102e" strokeWidth="3" />
            <path d="M30,0 V40 M0,20 H60" stroke="#fff" strokeWidth="12" />
            <path d="M30,0 V40 M0,20 H60" stroke="#c8102e" strokeWidth="7" />
          </g>
        </svg>
      </button>
    </span>
  );
}
