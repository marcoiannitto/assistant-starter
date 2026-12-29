// v.0.3.0 2026-12-29 | Voice: speech to text with Cloudflare's built-in AI. The recording is never stored.
import { Oops } from '../db.js';
import { profileOf } from '../profile.js';

const MODEL = '@cf/openai/whisper-large-v3-turbo', MAX = 8 * 1024 * 1024;

export const voice = {
  id: 'voice', name: 'Voice', start: true, about: 'Speak instead of typing. A microphone appears next to every message box.',
  routes: {
    'POST /voice': async (env, req) => {
      if (Number(req.headers.get('content-length') || 0) > MAX) throw new Oops('That recording is too long. Keep it under 5 minutes.', 413);
      const b = new Uint8Array(await req.arrayBuffer());
      if (b.length > MAX) throw new Oops('That recording is too long. Keep it under 5 minutes.', 413);
      if (b.length < 1000) throw new Oops('I heard nothing. Hold the phone closer and try again.');
      if (!env.AI) throw new Oops('Speech to text is not connected.', 502);
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      const p = await profileOf(env);
      let out;
      try { out = await env.AI.run(MODEL, { audio: btoa(s), task: 'transcribe', vad_filter: true, initial_prompt: `Notes and tasks of ${p.name}. Areas: ${p.areas.join(', ')}.` }); } catch (e) {
        console.error('voice', e.message);
        throw new Oops('The recording could not be turned into text. Try again, or type it.', 502);
      }
      const text = (out?.text || '').trim();
      if (!text) throw new Oops('I heard nothing. Hold the phone closer and try again.');
      return { text };
    },
  },
};
