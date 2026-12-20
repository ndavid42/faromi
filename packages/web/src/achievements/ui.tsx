import { useEffect, useState } from 'react';
import { type Key, type Lang, tr } from '../i18n';
import { play } from '../sound';
import { BADGES, type BadgeDef, type BadgeGroup, badgeSvg } from './icons';
import { loadAch, onUnlock } from './index';

const name = (b: BadgeDef, lang: Lang) => (lang === 'hu' ? b.hu : b.en);

/** Xbox-style popup at the top of the screen for each newly unlocked achievement (Dave, 2026-12-20). */
export function AchievementToast(props: { lang: Lang }) {
  const [queue, setQueue] = useState<string[]>([]);
  useEffect(() => onUnlock((ids) => setQueue((q) => [...q, ...ids])), []);
  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    play('pop');
    const id = setTimeout(() => setQueue((q) => q.slice(1)), 4200);
    return () => clearTimeout(id);
  }, [current]);
  const b = BADGES.find((x) => x.id === current);
  if (!b) return null;
  return (
    <div key={current} className="achtoast" role="status" onClick={() => setQueue((q) => q.slice(1))}>
      <span className="achtoast-icon" dangerouslySetInnerHTML={{ __html: badgeSvg(b, { size: 46, uid: `toast-${b.id}` }) }} />
      <span>
        <span className="achtoast-t1">🏆 {tr(props.lang, 'achUnlocked')}</span>
        <span className="achtoast-t2">{name(b, props.lang)[0]}</span>
      </span>
    </div>
  );
}

const GROUPS: [BadgeGroup, Key][] = [
  ['rummy', 'achG_rummy'],
  ['rob', 'achG_rob'],
  ['win', 'achG_win'],
  ['points', 'achG_points'],
  ['luck', 'achG_luck'],
  ['keep', 'achG_keep'],
  ['online', 'achG_online'],
];

/** Every achievement: unlocked ones in colour with their date, locked ones grey with how to get them. */
export function AchievementsPage(props: { lang: Lang; onDone: () => void }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const [state, setState] = useState(loadAch);
  useEffect(() => onUnlock(() => setState(loadAch())), []);
  const got = BADGES.filter((b) => state.unlocked[b.id]).length;
  const date = (ms: number) => new Date(ms).toLocaleDateString(props.lang === 'hu' ? 'hu-HU' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
  return (
    <main className="setup narrow achpage">
      <h1>{t('achievements')}</h1>
      <p className="muted">
        {t('achCount', { n: got, total: BADGES.length })}
        <span className="achbar">
          <span style={{ width: `${(100 * got) / BADGES.length}%` }} />
        </span>
      </p>
      {GROUPS.map(([g, key]) => (
        <section key={g}>
          <h2>{t(key)}</h2>
          <div className="achgrid">
            {BADGES.filter((b) => b.group === g).map((b) => {
              const at = state.unlocked[b.id];
              const [title, how] = name(b, props.lang);
              return (
                <div key={b.id} className={`achcard${at ? '' : ' locked'}`} title={how}>
                  <span dangerouslySetInnerHTML={{ __html: badgeSvg(b, { size: 70, locked: !at, uid: `grid-${b.id}` }) }} />
                  <strong>{title}</strong>
                  <span className="small">{how}</span>
                  {at ? <span className="small achdate">{date(at)}</span> : null}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <p className="muted small">{t('achNote')}</p>
      <button onClick={props.onDone}>{t('back')}</button>
    </main>
  );
}
