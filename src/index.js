import { homedir } from 'node:os';
import { collect } from './collect.js';
import { redact } from './redact.js';
import { render } from './render.js';

export { collect, userText } from './collect.js';
export { coreCommand, isTest, outcome } from './commands.js';
export { redact } from './redact.js';
export { render } from './render.js';
export { defaultDir, findSession, listSessions, projectSlug } from './sessions.js';

/** Applies `fn` to every string in plain data. */
const mapStrings = (value, fn) => (typeof value === 'string' ? fn(value)
  : Array.isArray(value) ? value.map((v) => mapStrings(v, fn))
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)])) : value);

/**
 * Builds a handoff note from a session file.
 * @returns {Promise<{ session: object, markdown: string, redacted: number }>}
 */
export async function handoff({ id, path }, { secrets = false, full = false, home = homedir() } = {}) {
  let session = { id, ...await collect(path) };
  let redacted = 0;
  if (!secrets) {
    const homes = [...new Set([home, home.replace(/\\/g, '/')])].filter((h) => h.length > 1);
    session = mapStrings(session, (text) => {
      const { text: clean, count } = redact(text);
      redacted += count;
      // The home folder often contains the user's name.
      return homes.reduce((t, h) => t.replace(new RegExp(`${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'gi'), '~'), clean);
    });
  }
  return { session, markdown: render(session, { full }), redacted };
}
