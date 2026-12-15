/** Shared styles for the scale-hub pages (theme variables come from styles.scss). */
export const SH_STYLES = `
  .sh-grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
  .sh-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 1rem; }
  .sh-card h3 { margin: 0 0 .75rem; font-size: 1rem; color: var(--text-heading); }
  .sh-muted { color: var(--text-muted); font-size: .85rem; }
  .sh-row { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
  .sh-kv { display: grid; grid-template-columns: auto 1fr; gap: .25rem .75rem; font-size: .9rem; }
  .sh-kv dt { color: var(--text-secondary); }
  .sh-kv dd { margin: 0; font-variant-numeric: tabular-nums; }
  .sh-table { width: 100%; border-collapse: collapse; font-size: .85rem; }
  .sh-table th, .sh-table td { text-align: left; padding: .4rem .5rem; border-bottom: 1px solid var(--border); }
  .sh-table th { color: var(--text-secondary); font-weight: 600; }
  .sh-table tr.clickable { cursor: pointer; }
  .sh-table tr.clickable:hover, .sh-table tr.selected { background: var(--bg-subtle); }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .8rem; }
  .badge { display: inline-block; padding: .1rem .5rem; border-radius: 999px; font-size: .75rem; font-weight: 600; }
  .badge.SUCCEEDED, .badge.ok { background: var(--success-bg); color: var(--success-text); }
  .badge.FAILED, .badge.bad { background: var(--error-bg); color: var(--error-text); }
  .badge.UNKNOWN, .badge.warn { background: var(--warning-bg); color: var(--warning-text); }
  .badge.PROCESSING, .badge.info { background: var(--brand-light); color: var(--brand-text); }
  .sh-error { background: var(--error-bg); color: var(--error-text); padding: .6rem .8rem; border-radius: var(--radius-sm); font-size: .85rem; margin-bottom: 1rem; }
  .sh-note { background: var(--bg-subtle); border-radius: var(--radius-sm); padding: .6rem .8rem; font-size: .85rem; color: var(--text-secondary); }
  button.sh-btn { padding: .45rem .9rem; border-radius: var(--radius-sm); border: 1px solid var(--border-strong); background: var(--bg-surface); color: var(--text-primary); cursor: pointer; font-size: .85rem; }
  button.sh-btn.primary { background: var(--brand); border-color: var(--brand); color: #fff; }
  button.sh-btn:disabled { opacity: .5; cursor: not-allowed; }
  select, input[type=number] { padding: .4rem .5rem; border-radius: var(--radius-sm); border: 1px solid var(--border-strong); background: var(--bg-surface); color: var(--text-primary); }
  .tile { font-size: 1.5rem; font-weight: 700; color: var(--text-heading); font-variant-numeric: tabular-nums; }
`;
