/** A small robot (bot seat) or person silhouette (human seat) before a player's name. */
export function PlayerIcon(props: { bot: boolean; title?: string }) {
  return props.bot ? (
    <svg className="picon bot" viewBox="0 0 24 24" role="img" aria-label={props.title}>
      {props.title && <title>{props.title}</title>}
      <line x1="12" y1="2.5" x2="12" y2="6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="2.5" r="1.6" fill="currentColor" />
      <rect x="4" y="6" width="16" height="13" rx="3.5" fill="currentColor" />
      <rect x="1.5" y="10" width="2" height="5" rx="1" fill="currentColor" />
      <rect x="20.5" y="10" width="2" height="5" rx="1" fill="currentColor" />
      <circle cx="9" cy="11.5" r="1.9" fill="var(--icon-bg, #174630)" />
      <circle cx="15" cy="11.5" r="1.9" fill="var(--icon-bg, #174630)" />
      <rect x="8.5" y="15" width="7" height="1.6" rx="0.8" fill="var(--icon-bg, #174630)" />
    </svg>
  ) : (
    <svg className="picon human" viewBox="0 0 24 24" role="img" aria-label={props.title}>
      {props.title && <title>{props.title}</title>}
      <circle cx="12" cy="7.5" r="4.5" fill="currentColor" />
      <path d="M3 22c0-5 4-8.5 9-8.5s9 3.5 9 8.5z" fill="currentColor" />
    </svg>
  );
}
