import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Color } from '@faromi/engine';
import { CLOTHS, CLOTH_COLOR, DEFAULT_LOOK, type Look, RACKS, RACK_COLOR, clothOf, lookClasses, rackOf, systemReducedMotion } from './look';
import { PALETTE_NAMES } from './palette';
import { setTipsOn, tipsOn } from './Tips';
import { type Key, type Lang, colorName, tr } from './i18n';

/**
 * The Megjelenés window (Dave picked the picture-card design, 2026-12-19): a live preview on top,
 * three tabs, and every choice shown with real tiles. It is put straight under <body>, outside the
 * app's own look classes, so each picture can show a look other than the current one.
 */
export function LookWindow(props: { lang: Lang; look: Look; onChange: (l: Look) => void; onClose: () => void }) {
  const { lang, look, onChange } = props;
  const t = (key: Key) => tr(lang, key);
  const [tab, setTab] = useState<'tiles' | 'table' | 'other'>('tiles');
  const [tips, setTips] = useState(tipsOn);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [props.onClose]);
  const set = (part: Partial<Look>) => onChange({ ...look, ...part });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  const tiles = (l: Look, spec: [Color, number][]) => (
    <div className={`lookrow ${lookClasses(l)}`}>
      {spec.map(([c, v], i) => (
        <span key={i} className={`tile c-${c}`}>
          <span className="num">{v}</span>
          <span className="dot" />
        </span>
      ))}
    </div>
  );
  const run: [Color, number][] = [['red', 4], ['red', 5], ['red', 6]];
  const four: [Color, number][] = [['red', 7], ['blue', 7], ['yellow', 7], ['green', 7]];
  const cloth = CLOTH_COLOR[clothOf(look)];
  const rack = RACK_COLOR[rackOf(look)];

  return createPortal(
    <div className="modal lookmodal" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="lookwin" role="dialog" aria-label={t('look')}>
        <div className="lookhead">
          <h2>{t('look')}</h2>
          <button className="lookx" aria-label={t('done')} onClick={props.onClose}>✕</button>
        </div>
        <div className="lookprev" style={{ background: cloth }}>
          <span className="lookprevlbl">{t('lookPreview')}</span>
          {tiles(look, [['red', 11], ['red', 12], ['red', 13], ['blue', 1], ['yellow', 9], ['green', 9]])}
          <div className="lookprevrack" style={{ background: `linear-gradient(${rack[0]}, ${rack[1]})` }} />
        </div>
        <div className="looktabs" role="tablist">
          {(['tiles', 'table', 'other'] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {t(k === 'tiles' ? 'lookTiles' : k === 'table' ? 'lookTable' : 'lookOther')}
            </button>
          ))}
        </div>
        <div className="lookbody">
          {tab === 'tiles' && (
            <>
              <h3>{t('lookMaterial')}</h3>
              <div className="lookgrid g2">
                {/* Picking a material also picks its set's pattern, like the real sets (Dave, 2026-12-19). */}
                <Card on={look.material === 'wood'} title={cap(t('wood'))} sub={t('wood_sub')} onPick={() => set({ material: 'wood', design: 'painted' })}>
                  {tiles({ ...look, material: 'wood', design: 'painted' }, run)}
                </Card>
                <Card on={look.material === 'plastic'} title={cap(t('plastic'))} sub={t('plastic_sub')} onPick={() => set({ material: 'plastic', design: 'ink' })}>
                  {tiles({ ...look, material: 'plastic', design: 'ink' }, run)}
                </Card>
              </div>
              <h3>{t('lookPattern')}</h3>
              <div className="lookgrid g2">
                {(['painted', 'ink'] as const).map((d) => (
                  <Card key={d} on={look.design === d} title={cap(t(`design_${d}`))} sub={t(`design_${d}_sub`)} onPick={() => set({ design: d })}>
                    {tiles({ ...look, design: d }, run.slice(0, 2))}
                  </Card>
                ))}
              </div>
              <h3>{t('lookColours')}</h3>
              <div className="lookgrid g3">
                {PALETTE_NAMES.map((p) => (
                  <Card key={p} on={look.palette === p} title={cap(t(`palette_${p}`))} onPick={() => set({ palette: p })}>
                    {tiles({ ...look, palette: p }, four)}
                  </Card>
                ))}
              </div>
              <div className="lookpair">
                <div>
                  <h3>{t('fourthColor')}</h3>
                  <div className="lookgrid g2">
                    {(['green', 'black'] as const).map((f) => (
                      <Card key={f} on={look.fourth === f} title={cap(colorName(lang, f))} onPick={() => set({ fourth: f })}>
                        {tiles({ ...look, fourth: f }, [['green', 8]])}
                      </Card>
                    ))}
                  </div>
                </div>
                <div>
                  <h3>{t('shapes')}</h3>
                  <div className="lookgrid g2">
                    {([false, true] as const).map((on) => (
                      <Card key={String(on)} on={look.shapes === on} title={cap(t(on ? 'shapes_card_on' : 'shapes_card_off'))} sub={on ? '● ■ ▲ ◆' : undefined} onPick={() => set({ shapes: on })}>
                        {tiles({ ...look, shapes: on }, four.slice(0, 2))}
                      </Card>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
          {tab === 'table' && (
            <>
              <h3>{t('lookCloth')}</h3>
              <div className="lookgrid g3">
                {(['auto', ...CLOTHS] as const).map((c) => {
                  const bg = c === 'auto'
                    ? `linear-gradient(135deg, ${CLOTH_COLOR.walnut} 50%, ${CLOTH_COLOR.linen} 50%)`
                    : CLOTH_COLOR[c];
                  return (
                    <Card key={c} on={look.cloth === c} title={t(`cloth_${c}` as Key)} sub={c === 'auto' ? t('auto_sub') : undefined} onPick={() => set({ cloth: c })}>
                      <div className="lookcloth" style={{ background: bg }}>
                        {tiles(look, [['red', 5], ['blue', 5]])}
                      </div>
                    </Card>
                  );
                })}
              </div>
              <h3>{t('lookRack')}</h3>
              <div className="lookgrid g3">
                {(['auto', ...RACKS] as const).map((r) => {
                  const bg = r === 'auto'
                    ? `linear-gradient(90deg, ${RACK_COLOR.pine[0]} 50%, ${RACK_COLOR.black[0]} 50%)`
                    : `linear-gradient(${RACK_COLOR[r][0]}, ${RACK_COLOR[r][1]})`;
                  return (
                    <Card key={r} on={look.rack === r} title={t(`rack_${r}` as Key)} sub={r === 'auto' ? t('auto_sub') : undefined} onPick={() => set({ rack: r })}>
                      <div className="lookrackpic">
                        <span className="upper" style={{ background: bg }} />
                        <span className="lower" style={{ background: bg }} />
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
          {tab === 'other' && (
            <>
              <h3>{t('motion')}</h3>
              <div className="lookseg">
                {(['auto', 'on', 'off'] as const).map((m) => (
                  <button key={m} className={look.motion === m ? 'on' : ''} onClick={() => set({ motion: m })}>
                    {cap(t(`motion_${m}`))}
                    {m === 'auto' && <small>({systemReducedMotion() ? t('motion_off') : t('motion_on')})</small>}
                  </button>
                ))}
              </div>
              <h3>{t('tips')}</h3>
              <div className="lookseg">
                {([true, false] as const).map((on) => (
                  <button
                    key={String(on)}
                    className={tips === on ? 'on' : ''}
                    onClick={() => {
                      setTipsOn(on);
                      setTips(on);
                    }}
                  >
                    {cap(t(on ? 'motion_on' : 'motion_off'))}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="lookfoot">
          <button className="ghost" onClick={() => onChange(DEFAULT_LOOK)}>{t('lookReset')}</button>
          <button className="primary" onClick={props.onClose}>{t('done')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Card(props: { on: boolean; title: string; sub?: string; onPick: () => void; children: React.ReactNode }) {
  return (
    <button className={`lookcard ${props.on ? 'on' : ''}`} aria-pressed={props.on} onClick={props.onPick}>
      <span className="lookpic">{props.children}</span>
      <b>{props.title}</b>
      {props.sub && <small>{props.sub}</small>}
      {props.on && <i className="lookchk">✓</i>}
    </button>
  );
}
