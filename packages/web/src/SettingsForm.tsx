import type { Settings } from '@faromi/engine';
import { type Key, type Lang, colorName, tr } from './i18n';

export function SettingsEditor(props: { lang: Lang; settings: Settings; onChange: (s: Settings) => void; ranked?: boolean }) {
  const { lang, settings } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  return (
    <>
        {!props.ranked && <Choice label={t('jokers')} value={settings.jokers} options={[2, 4]} show={(v) => String(v)} onPick={(jokers) => props.onChange({ ...settings, jokers })} />}
        <Choice
          label={t('fourthColor')}
          value={settings.fourthColor}
          options={['green', 'black'] as const}
          show={(v) => colorName(lang, v)}
          onPick={(fourthColor) => props.onChange({ ...settings, fourthColor })}
        />
        <Choice
          label={t('material')}
          value={settings.material}
          options={['plastic', 'wood'] as const}
          show={(v) => t(v)}
          onPick={(material) => props.onChange({ ...settings, material })}
        />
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

