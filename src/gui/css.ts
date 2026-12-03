export const panelCss = `
.sd-root { box-sizing: border-box; height: 100%; display: flex; flex-direction: column; gap: 6px; padding: 8px 6px; overflow: hidden; font-size: 12.5px; }
.sd-head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 2px 4px; border-bottom: 1px solid var(--v2-border-border-base, rgba(127,127,127,.16)); }
.sd-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 6px; background: var(--v2-background-bg-muted, rgba(127,127,127,.1)); }
.sd-seg-btn { all: unset; box-sizing: border-box; padding: 3px 8px; border-radius: 4px; font-size: 11.5px; font-weight: 500; cursor: pointer; color: var(--v2-text-text-muted, rgba(127,127,127,.9)); transition: background .12s ease, color .12s ease; }
.sd-seg-btn:hover { color: var(--v2-text-text-base, inherit); }
.sd-seg-active { background: var(--v2-background-bg-base, rgba(255,255,255,.12)); color: var(--v2-text-text-base, inherit); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.sd-seg-btn:focus-visible { outline: 1px solid var(--v2-blue-600, #3b82f6); outline-offset: -1px; }

.sd-filter-pill { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 500; cursor: pointer; color: var(--v2-text-text-muted, rgba(127,127,127,.9)); border: 1px solid var(--v2-border-border-base, rgba(127,127,127,.22)); transition: background .12s ease, border-color .12s ease, color .12s ease; }
.sd-filter-pill:hover { background: var(--v2-background-bg-muted, rgba(127,127,127,.08)); color: var(--v2-text-text-base, inherit); }
.sd-filter-on { background: rgba(59,130,246,.14); border-color: rgba(59,130,246,.42); color: var(--v2-blue-600, #3b82f6); }
.sd-filter-count { font-variant-numeric: tabular-nums; opacity: .85; }

.sd-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.sd-detail { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; overflow: hidden; }
.sd-detail-head { flex: none; display: flex; flex-direction: column; gap: 4px; padding-bottom: 4px; border-bottom: 1px solid var(--v2-border-border-base, rgba(127,127,127,.16)); }
.sd-detail-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding: 0 6px; font-size: 11px; color: var(--v2-text-text-muted, rgba(127,127,127,.9)); }
.sd-meta-sep { opacity: .5; }
.sd-empty { padding: 16px 10px; font-size: 12px; color: var(--v2-text-text-muted, rgba(127,127,127,.85)); }
.sd-list { display: flex; flex-direction: column; gap: 1px; }
.sd-item { display: block; }

.sd-rowline { display: flex; align-items: center; gap: 2px; border-radius: 6px; padding-right: 4px; min-height: 28px; transition: background .1s ease; }
.sd-rowline:hover { background: var(--v2-background-bg-muted, rgba(127,127,127,.08)); }
.sd-current { background: var(--v2-background-bg-muted, rgba(127,127,127,.14)); }
.sd-current:hover { background: var(--v2-background-bg-muted, rgba(127,127,127,.18)); }
.sd-current .sd-title { font-weight: 500; }

.sd-chevron { all: unset; flex: none; width: 16px; height: 20px; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; cursor: pointer; color: var(--v2-text-text-muted, rgba(127,127,127,.8)); opacity: .8; }
.sd-chevron:hover { background: var(--v2-background-bg-muted, rgba(127,127,127,.14)); opacity: 1; }
.sd-chevron:focus-visible { outline: 1px solid var(--v2-blue-600, #3b82f6); }
.sd-chevron-spacer { flex: none; width: 16px; }

.sd-row { all: unset; display: flex; align-items: center; flex-wrap: nowrap; gap: 6px; box-sizing: border-box; flex: 1 1 auto; min-width: 0; min-height: 26px; padding: 3px 4px; border-radius: 4px; cursor: pointer; overflow: hidden; }
.sd-row-detail { cursor: pointer; }
.sd-row:focus-visible { outline: 1px solid var(--v2-blue-600, #3b82f6); outline-offset: -1px; }
.sd-row:disabled { cursor: default; }
.sd-deep { border-left: 1px solid var(--v2-border-border-base, rgba(127,127,127,.22)); padding-left: 7px; }

.sd-dot { flex: none; width: 6.5px; height: 6.5px; border-radius: 50%; background: var(--v2-text-text-faint, rgba(127,127,127,.45)); }
.sd-dot-running { background: var(--v2-blue-600, #3b82f6); animation: sd-pulse 1.5s ease-in-out infinite; }
.sd-dot-attention { background: var(--v2-orange-600, #f59e0b); animation: sd-pulse 1.2s ease-in-out infinite; }
@keyframes sd-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .32; } }
@media (prefers-reduced-motion: reduce) { .sd-dot-running, .sd-dot-attention { animation: none; } }
.sd-dot-succeeded { background: var(--v2-green-600, #30a46c); }
.sd-dot-failed { background: var(--v2-red-600, #e5484d); }
.sd-dot-interrupted { background: var(--v2-orange-600, #f76b15); }
.sd-dot-idle { background: var(--v2-text-text-faint, rgba(127,127,127,.35)); }

.sd-title { display: block; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.35; }
.sd-right { display: inline-flex; align-items: center; gap: 4px; flex: none; margin-left: auto; white-space: nowrap; }

.sd-branch-badge { display: inline-flex; align-items: center; gap: 2px; padding: 1px 5px; border-radius: 999px; font-size: 11px; font-variant-numeric: tabular-nums; color: var(--v2-text-text-muted, rgba(127,127,127,.85)); background: var(--v2-background-bg-muted, rgba(127,127,127,.1)); }
.sd-branch-badge svg { width: 11px; height: 11px; opacity: .75; }
.sd-branch-running { color: var(--v2-blue-600, #3b82f6); background: rgba(59,130,246,.12); }
.sd-branch-attention { color: var(--v2-orange-600, #f59e0b); background: rgba(245,158,11,.14); }

.sd-agent { flex: none; max-width: 68px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 5px; border-radius: 4px; font-size: 10.5px; color: var(--v2-text-text-muted, rgba(127,127,127,.9)); background: var(--v2-background-bg-muted, rgba(127,127,127,.1)); }
.sd-num { flex: none; line-height: 1.4; font-size: 11px; font-variant-numeric: tabular-nums; color: var(--v2-text-text-muted, rgba(127,127,127,.85)); }
.sd-time { min-width: 22px; text-align: right; }

.sd-action { flex: none; opacity: 0; transition: opacity .1s ease; }
.sd-rowline:hover .sd-action, .sd-rowline:focus-within .sd-action { opacity: 1; }
.sd-open, .sd-back { flex: none; }

.sd-tok { flex: none; display: inline-flex; align-items: baseline; gap: 2px; font-size: 10.5px; line-height: 1.4; font-variant-numeric: tabular-nums; color: var(--v2-text-text-muted, rgba(127,127,127,.9)); white-space: nowrap; }
.sd-tok-icon { flex: none; display: inline-flex; align-items: center; line-height: 1; }
.sd-tok-text { flex: none; }

.sd-tabs { flex: none; display: flex; gap: 2px; border-bottom: 1px solid var(--v2-border-border-base, rgba(127,127,127,.22)); }
.sd-tab { all: unset; box-sizing: border-box; padding: 4px 9px; border-radius: 4px 4px 0 0; cursor: pointer; font-size: 11.5px; color: var(--v2-text-text-muted, rgba(127,127,127,.9)); }
.sd-tab:hover { background: var(--v2-background-bg-muted, rgba(127,127,127,.08)); }
.sd-tab-active { color: var(--v2-text-text-base, inherit); font-weight: 500; background: var(--v2-background-bg-muted, rgba(127,127,127,.12)); }
.sd-tab:focus-visible { outline: 1px solid var(--v2-blue-600, #3b82f6); outline-offset: -1px; }

.sd-out { flex: 1 1 auto; min-height: 0; overflow: auto; box-sizing: border-box; margin: 0; padding: 8px 10px; border-radius: 6px; background: var(--v2-background-bg-muted, rgba(127,127,127,.07)); font-size: 11.5px; }
.sd-out:focus-visible { outline: 1px solid var(--v2-blue-600, #3b82f6); outline-offset: -1px; }
.sd-out-state { color: var(--v2-text-text-muted, rgba(127,127,127,.9)); }

.sd-more { all: unset; padding: 6px 8px; border-radius: 4px; cursor: pointer; font-size: 11.5px; color: var(--v2-blue-600, #3b82f6); }
.sd-more:hover { background: var(--v2-background-bg-muted, rgba(127,127,127,.08)); }

.sd-footer { flex: none; display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px; padding: 6px 4px 0; border-top: 1px solid var(--v2-border-border-base, rgba(127,127,127,.16)); color: var(--v2-text-text-muted, rgba(127,127,127,.85)); font-size: 11px; }
.sd-footer-live { color: var(--v2-blue-600, #3b82f6); font-weight: 500; }
.sd-footer-sep { flex: none; opacity: .5; }
.sd-muted { opacity: .55; }
.sd-pending { font-style: italic; opacity: .8; }

.sd-reason { display: flex; flex-direction: column; margin: 0 6px 4px 0; padding: 3px 6px; color: var(--v2-text-text-muted, rgba(127,127,127,.85)); font-size: 11px; line-height: 1.4; }
.sd-reason-block > summary { display: flex; align-items: baseline; gap: 4px; padding: 2px 0; list-style: none; cursor: pointer; line-height: 1.4; }
.sd-reason-block > summary::-webkit-details-marker { display: none; }
.sd-reason-block > summary::before { content: "▸"; flex: none; width: 8px; }
.sd-reason-block[open] > summary::before { content: "▾"; }
.sd-reason-block > summary > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-reason-block + .sd-reason-block { margin-top: 3px; }
.sd-reason-text { margin-left: 11px; margin-top: 4px; margin-bottom: 4px; padding-left: 6px; border-left: 1px solid var(--v2-border-border-base, rgba(127,127,127,.22)); line-height: 1.45; max-height: 220px; overflow: auto; white-space: pre-wrap; }
`
