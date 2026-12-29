// v.0.5.0 2026-12-29 | What the whole app knows, and how areas get their colour.
export const S = { ready: false, profile: null, brain: null, plugins: [], version: '' };
export const on = (plugin) => S.plugins.includes(plugin);
const COLOURS = ['#1b6660', '#2f6fb3', '#8a3fc0', '#c2571a', '#3d7a1f', '#b02a6b', '#6b7a12', '#5a6478'];
export const areaColour = (a) => { const i = S.profile?.areas.indexOf(a) ?? -1; return i < 0 ? '#8b94a8' : COLOURS[i % COLOURS.length]; };
export const go = (page) => { if (location.hash === `#/${page}`) window.dispatchEvent(new Event('hashchange')); else location.hash = `#/${page}`; };
