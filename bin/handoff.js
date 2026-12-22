#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { collect, defaultDir, findSession, handoff, listSessions, redact } from '../src/index.js';

const USAGE = `handoff - turn a Claude Code session into a short note for the next session or a colleague

Usage:
  handoff                    the newest session of the current folder
  handoff <id or file>       another session: the start of its id, or a .jsonl file
  handoff --list             recent sessions of the current folder

Options:
  --project <path>   folder of the project (default: the current one)
  --previous         the session before the newest, for use inside a running session
  --out <file>       write the note to a file; refuses to overwrite it without --force
  --force            overwrite the file given with --out
  --full             do not shorten long messages and lists
  --no-redact        keep secrets and home folder paths (they are replaced by default)
  --json             the collected facts instead of Markdown
  --dir <path>       transcript folder (default ~/.claude/projects)
  --version, --help

No model is used and nothing is sent anywhere.
Exit codes: 0 ok, 2 bad usage or no session found.
`;

const fail = (message) => { console.error(message); return 2; };

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: 'string', default: '.' }, dir: { type: 'string' }, out: { type: 'string' }, list: { type: 'boolean' }, previous: { type: 'boolean' },
      force: { type: 'boolean' }, full: { type: 'boolean' }, 'no-redact': { type: 'boolean' }, json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.help) { process.stdout.write(USAGE); return 0; }
  if (values.version) { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); return 0; }
  if (positionals.length > 1) return fail(`Expected one session, got ${positionals.length}.\n\n${USAGE}`);
  const isPath = positionals[0]?.endsWith('.jsonl');
  const dir = values.dir ?? defaultDir();
  if (!isPath && !existsSync(dir)) return fail(`No transcripts found in ${dir}`);

  if (values.list) return list(listSessions(values.project, dir), values);
  const found = positionals[0] ? findSession(positionals[0], dir) : listSessions(values.project, dir).slice(values.previous ? 1 : 0).slice(0, 1);
  if (!found.length) {
    if (isPath) return fail(`No such file: ${positionals[0]}`);
    return fail(positionals[0] ? `No session starts with "${positionals[0]}".` : `No ${values.previous ? 'earlier ' : ''}Claude Code session found for this folder. Try --list, --project <path>, or give a session id.`);
  }
  if (found.length > 1) return fail(`"${positionals[0]}" matches ${found.length} sessions: ${found.slice(0, 5).map((s) => s.id).join(', ')}`);
  if (values.out && existsSync(values.out) && !values.force) return fail(`${values.out} exists. Use --force to overwrite it.`);

  const { session, markdown, redacted } = await handoff(found[0], { secrets: values['no-redact'], full: values.full });
  const text = values.json ? `${JSON.stringify(session, null, 2)}\n` : markdown;
  if (values.out) writeFileSync(values.out, text);
  else process.stdout.write(text);
  if (values.out) console.error(`Wrote ${values.out}`);
  if (redacted) console.error(`Replaced ${redacted} possible secret${redacted === 1 ? '' : 's'}. Check the note before you share it.`);
  return 0;
}

async function list(sessions, { json, 'no-redact': raw }) {
  const rows = [];
  for (const { id, path, mtime } of sessions.slice(0, 10)) {
    const goal = (await collect(path)).goal ?? '';
    rows.push({ id, changed: new Date(mtime).toISOString(), goal: raw ? goal : redact(goal).text });
  }
  if (json) console.log(JSON.stringify(rows, null, 2));
  else if (!rows.length) return fail('No Claude Code session found for this folder.');
  else for (const r of rows) console.log(`${r.id.slice(0, 8)}  ${r.changed.slice(0, 16).replace('T', ' ')}  ${r.goal.replace(/\s+/g, ' ').slice(0, 80) || '(no message)'}`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.code?.startsWith('ERR_PARSE_ARGS') ? `${error.message}\n\n${USAGE}` : `handoff: ${error.message}`);
  process.exitCode = 2;
}
