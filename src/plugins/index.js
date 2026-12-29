// v.0.3.0 2026-12-29 | The plugins. Each is one file. New plugin = make the file, add it to this list. It then appears in More, Plugins with its own switch.
import { voice } from './voice.js';
import { calendar } from './calendar.js';
import { notes } from './notes.js';
import { get } from '../db.js';

export const PLUGINS = [voice, calendar, notes];
/** Switched on or off by the owner. At the start only a plugin with `start: true` is on. */
export const pluginsOn = async (env) => { const on = (await get(env, 'plugins', true)) || {}; return PLUGINS.filter((p) => on[p.id] ?? !!p.start); };
