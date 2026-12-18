import { useState } from 'react';
import { setTipsOn, tipsOn } from './Tips';
import { PALETTE_NAMES } from './palette';
import type { Settings } from '@faromi/engine';
import { CLOTHS, CLOTH_COLOR, type Look, RACKS, RACK_COLOR, systemReducedMotion } from './look';
import { type Key, type Lang, colorName, requirement, tr } from './i18n';

export function SettingsEditor(props: { lang: Lang; settings: Settings; onChange: (s: Settings) => void; ranked?: boolean; noLength?: boolean }) {
  const { lang, settings } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  return (
    <>
        {!props.ranked && !props.noLength && (
          <Choice
            label={t('gameLength')}
            value={settings.onlyRound ? 'quick' : 'full'}
            options={['full', 'quick'] as const}
            show={(v) => t(v === 'full' ? 'fullMatch' : 'quickGame')}
            onPick={(v) => props.onChange({ ...settings, onlyRound: v === 'quick' ? (settings.onlyRound ?? 1) : undefined })}
          />
        )}
        {!props.ranked && !props.noLength && settings.onlyRound && (
          <>
            <Choice
              label={t('quickRound')}
              value={settings.onlyRound}
              options={[1, 2, 3, 4, 5, 6] as const}
              show={(r) => ['', '3', '3 + 3', '4', '4 + 4', '5', '5 + 5'][r]!}
              onPick={(onlyRound) => props.onChange({ ...settings, onlyRound })}
            />
            <p className="muted small quickreq">{requirement(lang, settings.onlyRound)}</p>
          </>
        )}
        {!props.ranked && <Choice label={t('jokers')} value={settings.jokers} options={[2, 4]} show={(v) => String(v)} onPick={(jokers) => props.onChange({ ...settings, jokers })} />}
        {!props.ranked && (
        <Choice
          label={t('jokerPenalty')}
          value={settings.jokerPenalty}
          options={[5, 50] as const}
          show={(v) => `−${v} ${t('points')}`}
          onPick={(jokerPenalty) => props.onChange({ ...settings, jokerPenalty })}
        />
        )}
    </>
  );
}

export function Choice<T extends string | number>(props: { label: string; value: T; options: readonly T[]; show: (v: T) => string; onPick: (v: T) => void }) {
  return (
    <div className="choice">
      <span>{props.label}</span>
      <div className="seg">
        {props.options.map((o) => (
          <button key={String(o)} className={o === props.value ? 'on' : ''} onClick={() => props.onPick(o)}>
            {props.show(o)}
          </button>
        ))}
      </div>
    </div>
  );
}


/** The player's own look of the table; it can be changed at any time, also mid-game. */
export function LookEditor(props: { lang: Lang; look: Look; onChange: (l: Look) => void }) {
  const { lang, look } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  return (
    <>
      <Choice label={t('material')} value={look.material} options={['wood', 'plastic'] as const} show={(v) => t(v)} onPick={(material) => props.onChange({ ...look, material })} />
      <Choice label={t('tileDesign')} value={look.design} options={['painted', 'ink'] as const} show={(v) => t(`design_${v}`)} onPick={(design) => props.onChange({ ...look, design })} />
      <Choice
        label={t('motion')}
        value={look.motion}
        options={['auto', 'on', 'off'] as const}
        show={(v) => (v === 'auto' ? `${t('motion_auto')} (${systemReducedMotion() ? t('motion_off') : t('motion_on')})` : t(`motion_${v}`))}
        onPick={(motion) => props.onChange({ ...look, motion })}
      />
      <TipsChoice lang={lang} />
      <Choice label={t('palette')} value={look.palette} options={PALETTE_NAMES} show={(v) => t(`palette_${v}`)} onPick={(palette) => props.onChange({ ...look, palette })} />
      <Choice
        label={t('shapes')}
        value={look.shapes ? 'on' : 'off'}
        options={['off', 'on'] as const}
        show={(v) => t(v === 'on' ? 'shapes_on' : 'shapes_off')}
        onPick={(v) => props.onChange({ ...look, shapes: v === 'on' })}
      />
      <Choice label={t('fourthColor')} value={look.fourth} options={['green', 'black'] as const} show={(v) => colorName(lang, v)} onPick={(fourth) => props.onChange({ ...look, fourth })} />
      <Swatches
        label={t('cloth')}
        value={look.cloth}
        options={['auto', ...CLOTHS]}
        color={(v) => (v === 'auto' ? null : CLOTH_COLOR[v as keyof typeof CLOTH_COLOR])}
        name={(v) => t(`cloth_${v}` as Key)}
        onPick={(cloth) => props.onChange({ ...look, cloth: cloth as Look['cloth'] })}
      />
      <Swatches
        label={t('rackColor')}
        value={look.rack}
        options={['auto', ...RACKS]}
        color={(v) => (v === 'auto' ? null : RACK_COLOR[v as keyof typeof RACK_COLOR][0])}
        name={(v) => t(`rack_${v}` as Key)}
        onPick={(rack) => props.onChange({ ...look, rack: rack as Look['rack'] })}
      />
    </>
  );
}

/** First-game tips on/off; turning them on shows every tip again. */
function TipsChoice(props: { lang: Lang }) {
  const [on, setOn] = useState(tipsOn);
  const t = (key: Key) => tr(props.lang, key);
  return (
    <Choice
      label={t('tips')}
      value={on ? 'on' : 'off'}
      options={['on', 'off'] as const}
      show={(v) => t(v === 'on' ? 'motion_on' : 'motion_off')}
      onPick={(v) => {
        setTipsOn(v === 'on');
        setOn(v === 'on');
      }}
    />
  );
}

function Swatches(props: { label: string; value: string; options: string[]; color: (v: string) => string | null; name: (v: string) => string; onPick: (v: string) => void }) {
  return (
    <div className="choice">
      <span>{props.label}</span>
      <div className="seg swatches">
        {props.options.map((o) => {
          const c = props.color(o);
          return (
            <button key={o} className={o === props.value ? 'on' : ''} title={props.name(o)} aria-label={props.name(o)} onClick={() => props.onPick(o)}>
              {c ? <span className="swatch" style={{ background: c }} /> : props.name(o)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
