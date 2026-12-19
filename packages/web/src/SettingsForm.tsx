import type { Settings } from '@faromi/engine';
import { type Key, type Lang, requirement, tr } from './i18n';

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


