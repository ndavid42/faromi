/** "What's new" after an update, and the whole version history. */
import { type Release, CHANGELOG } from './changelog';
import type { Lang } from './i18n';
import { LangFlags } from './Slots';

const dateText = (iso: string, lang: Lang) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(lang === 'hu' ? 'hu-HU' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });

function ReleaseList(props: { releases: Release[]; lang: Lang }) {
  return (
    <>
      {props.releases.map((r) => (
        <section key={r.version} className="release">
          <h3>
            v{r.version} <span className="muted small">{dateText(r.date, props.lang)}</span>
          </h3>
          <ul>
            {(props.lang === 'hu' ? r.hu : r.en).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** The box a returning player sees once after an update. */
export function WhatsNewModal(props: { lang: Lang; releases: Release[]; onClose: () => void; onHistory: () => void }) {
  const hu = props.lang === 'hu';
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="panel whatsnew" role="dialog" aria-modal="true">
        <h2>🎉 {hu ? 'Mi újság?' : 'What’s new'}</h2>
        <p className="muted small">{hu ? 'Amióta legutóbb itt jártál:' : 'Since your last visit:'}</p>
        <div className="wnlist">
          <ReleaseList releases={props.releases} lang={props.lang} />
        </div>
        <div className="actions">
          <button className="primary" onClick={props.onClose}>
            {hu ? 'Rendben' : 'Got it'}
          </button>
          <button className="ghost" onClick={props.onHistory}>
            {hu ? 'Teljes verziótörténet' : 'Full version history'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Every version, newest first (from the start page footer). */
export function HistoryPage(props: { lang: Lang; onClose: () => void; setLang: (l: Lang) => void }) {
  const hu = props.lang === 'hu';
  return (
    <div className="rulespage history" role="dialog" aria-modal="true">
      <div className="rulesinner">
        <div className="ruleshead">
          <h1>{hu ? 'Verziótörténet' : 'Version history'}</h1>
          <div className="rulesbar">
            <LangFlags lang={props.lang} setLang={props.setLang} />
            <button className="ghost" onClick={props.onClose}>
              ✕ {hu ? 'Bezárás' : 'Close'}
            </button>
          </div>
        </div>
        <ReleaseList releases={CHANGELOG} lang={props.lang} />
      </div>
    </div>
  );
}
