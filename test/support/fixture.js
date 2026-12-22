import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Builds synthetic Claude Code transcripts. Every entry gets its own uuid and a later timestamp. */
export class Transcript {
  constructor({ cwd = '/work/shop', branch = 'main', start = Date.UTC(2026, 0, 5, 9, 0) } = {}) {
    Object.assign(this, { cwd, branch, time: start, entries: [], n: 0 });
  }

  add(type, fields) {
    this.time += 60_000;
    this.entries.push({ type, uuid: `u${this.time}`, timestamp: new Date(this.time).toISOString(), cwd: this.cwd, gitBranch: this.branch, isSidechain: false, ...fields });
    return this;
  }

  user(text, fields = {}) { return this.add('user', { message: { role: 'user', content: text }, ...fields }); }

  says(text, id = `m${this.time}`) { return this.add('assistant', { message: { id, role: 'assistant', content: [{ type: 'text', text }] } }); }

  tool(name, input, text = '', { error = false, result } = {}) {
    const id = `t${this.n++}-${this.time}`;
    this.add('assistant', { message: { id: `m${id}`, content: [{ type: 'tool_use', id, name, input }] } });
    return this.add('user', { message: { content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: error }] }, toolUseResult: result });
  }

  bash(command, text = '', exitCode = 0, result) {
    return this.tool('Bash', { command }, exitCode ? `Exit code ${exitCode}\n${text}` : text, { error: Boolean(exitCode), result });
  }

  toString() { return this.entries.map((e) => JSON.stringify(e)).join('\n'); }

  save(path) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, this.toString());
    return { id: 'session', path };
  }
}
