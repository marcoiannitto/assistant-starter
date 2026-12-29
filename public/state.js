// v.0.1.0 2026-12-29 | What the whole app knows, and how areas get their colour.
export const S = { ready: false, profile: null, brain: null, plugins: [], version: '' };
export const on = (plugin) => S.plugins.includes(plugin);
const COLOURS = ['#2b4bd0', '#0e8a6d', '#8a3fc0', '#c2571a', '#0b7fa8', '#b02a6b', '#6b7a12', '#5a6478'];
export const areaColour = (a) => { const i = S.profile?.areas.indexOf(a) ?? -1; return i < 0 ? '#8b94a8' : COLOURS[i % COLOURS.length]; };
export const go = (page) => { if (location.hash === `#/${page}`) window.dispatchEvent(new Event('hashchange')); else location.hash = `#/${page}`; };
