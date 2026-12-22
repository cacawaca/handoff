import { existsSync, readdirSync } from 'node:fs';
import { isAbsolute, join, posix } from 'node:path';
import { coreCommand, isOneOff, isTest, outcome } from './commands.js';
import { readEntries } from './sessions.js';

const SHELLS = new Set(['Bash', 'PowerShell']);
const EDITORS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const slashes = (path) => path.replace(/\\/g, '/');

const blocks = (entry) => (Array.isArray(entry.message?.content) ? entry.message.content : []);
const textOf = (content) => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '');

/** The words a person typed, or null for tool results and messages made by the app. */
export function userText(entry) {
  if (entry.type !== 'user' || entry.isMeta || entry.isSidechain || entry.isCompactSummary) return null;
  if (entry.origin?.kind && entry.origin.kind !== 'human') return null;
  if (entry.turnOrigin?.kind && !['human', 'sdk'].includes(entry.turnOrigin.kind)) return null;
  if (blocks(entry).some((b) => b?.type === 'tool_result')) return null;
  const raw = textOf(entry.message?.content);
  const command = /<command-name>\s*([^<]+?)\s*<\/command-name>/.exec(raw);
  if (command) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(raw)?.[1].trim();
    return args ? `${command[1]} ${args}` : null; // a bare /clear or /model says nothing about the task
  }
  const text = raw.replace(/<(system-reminder|local-command-\w+|task-notification|ide_\w+)\b[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/^\[Request interrupted by user[^\]]*\]\s*$/gm, '').trim();
  return text || null;
}

/** Reads one transcript (and those of its subagents) into the facts a handoff note needs. */
export async function collect(path) {
  const state = {
    cwd: null, branch: null, started: null, ended: null, compactions: 0,
    messages: [], files: new Map(), commands: new Map(), oneOffs: { failed: 0 }, tests: new Map(), tasks: new Map(), last: null, editTimes: [],
  };
  await readTranscript(path, state, true);
  const agents = path.replace(/\.jsonl$/, '');
  // Files and tests of subagents are part of the result; their failed attempts and own task lists are noise.
  for (const file of subagentFiles(join(agents, 'subagents'))) await readTranscript(file, { ...state, commands: new Map(), oneOffs: { failed: 0 }, tasks: new Map() }, false);

  const { cwd } = state;
  const files = [...state.files.values()].map((f) => ({ ...f, path: relativeTo(cwd, f.path) }));
  return {
    cwd, branch: state.branch, started: state.started, ended: state.ended, compactions: state.compactions,
    goal: state.messages[0] ?? null, corrections: state.messages.slice(1),
    files: files.filter((f) => !isOutside(f.path)).sort((a, b) => b.edits - a.edits || a.path.localeCompare(b.path)),
    outside: files.filter((f) => isOutside(f.path)).length,
    failedScripts: state.oneOffs.failed,
    failures: [...state.commands.values()].filter((c) => c.failures > 0),
    tests: [...state.tests.values()].sort((a, b) => a.time.localeCompare(b.time))
      .map(({ time, ...t }) => ({ ...t, editsAfter: state.editTimes.filter((edit) => edit > time).length })),
    todos: [...state.tasks.values()].filter((t) => !['completed', 'deleted'].includes(t.status)),
    last: state.last?.text ?? null,
  };
}

function subagentFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true }).map(String).filter((name) => /agent-[^\\/]*\.jsonl$/.test(name)).map((name) => join(dir, name));
}

const isOutside = (path) => path.startsWith('../') || path.startsWith('/') || /^[a-zA-Z]:\//.test(path);

function relativeTo(cwd, path) {
  const base = slashes(cwd ?? '').replace(/\/$/, '');
  const windows = /^[a-zA-Z]:/.test(base);
  const same = (a, b) => (windows ? a.toLowerCase() === b.toLowerCase() : a === b);
  return base && same(path.slice(0, base.length + 1), `${base}/`) ? path.slice(base.length + 1) : path;
}

async function readTranscript(path, state, main) {
  const calls = new Map();
  const done = new Set();
  for await (const entry of readEntries(path)) {
    if (main) readMeta(entry, state);
    for (const block of blocks(entry)) {
      if (block?.type === 'tool_use') calls.set(block.id, block);
      else if (block?.type === 'tool_result' && calls.has(block.tool_use_id) && !done.has(block.tool_use_id)) {
        done.add(block.tool_use_id);
        onResult(calls.get(block.tool_use_id), block, entry, state);
      }
    }
  }
}

function readMeta(entry, state) {
  state.cwd ??= entry.cwd ?? null;
  if (entry.gitBranch && entry.gitBranch !== 'HEAD') state.branch = entry.gitBranch;
  if (entry.timestamp) {
    state.started ??= entry.timestamp;
    state.ended = entry.timestamp;
  }
  if (entry.subtype === 'compact_boundary') state.compactions++;
  const said = userText(entry);
  if (said) state.messages.push(said);
  if (entry.type !== 'assistant' || entry.isSidechain || entry.isApiErrorMessage) return;
  const text = textOf(entry.message?.content).trim();
  if (!text) return;
  // One message is stored as several entries when it mixes text and tool calls.
  const id = entry.message.id;
  state.last = id && state.last?.id === id ? { id, text: `${state.last.text}\n\n${text}` } : { id, text };
}

function onResult({ name, input }, { content, is_error: isError }, entry, state) {
  const result = entry.toolUseResult;
  if (SHELLS.has(name) && typeof input?.command === 'string') {
    onCommand(input.command, textOf(content), Boolean(isError), entry, state);
    onShellDiff(result?.bashEditDiff, entry, state);
  } else if (EDITORS.has(name) && !isError) onEdit(name, input ?? {}, entry, state);
  else if (name === 'TodoWrite' && !isError && Array.isArray(input?.todos)) {
    state.tasks.clear();
    input.todos.forEach((todo, i) => state.tasks.set(`todo${i}`, { text: todo.content, status: todo.status }));
  } else if (name === 'TaskCreate' && !isError) {
    const id = result?.task?.id ?? /#(\d+)/.exec(textOf(content))?.[1];
    if (id) state.tasks.set(String(id), { text: input?.subject, status: 'pending' });
  } else if (name === 'TaskUpdate' && !isError) {
    const task = state.tasks.get(String(input?.taskId ?? input?.id ?? input?.task_id));
    if (task) Object.assign(task, input.status && { status: input.status }, input.subject && { text: input.subject });
  }
}

function onCommand(command, text, isError, { toolUseResult: result, timestamp: time = '' }, state) {
  const { status, exitCode, summary } = outcome(command, text, isError, Boolean(result?.hiddenRunFailure));
  if (status === 'unknown' && !isTest(command)) return;
  const core = coreCommand(command);
  if (isTest(command)) {
    if (!(state.tests.get(core)?.time > time)) state.tests.set(core, { command: core, status, summary, time });
    return;
  }
  if (isOneOff(command)) {
    if (status === 'failed') state.oneOffs.failed++;
    return;
  }
  const known = state.commands.get(core) ?? { command: core, failures: 0, passedLater: false };
  if (status === 'failed') Object.assign(known, { failures: known.failures + 1, passedLater: false, exitCode, summary });
  else known.passedLater = known.failures > 0;
  state.commands.set(core, known);
}

function changed(path, { cwd, timestamp = '' }, state, { added = 0, removed = 0, created = false, deleted = false }) {
  const full = slashes(isAbsolute(path) || /^[a-zA-Z]:/.test(path) ? path : posix.join(slashes(cwd ?? state.cwd ?? ''), slashes(path)));
  const key = /^[a-zA-Z]:/.test(full) ? full.toLowerCase() : full;
  const file = state.files.get(key) ?? { path: full, edits: 0, added: 0, removed: 0, created: false, deleted: false };
  file.edits++;
  file.added += added;
  file.removed += removed;
  file.created ||= created && file.edits === 1;
  file.deleted = deleted;
  state.files.set(key, file);
  state.editTimes.push(timestamp);
}

const lineCount = (text) => (text ? String(text).replace(/\n$/, '').split('\n').length : 0);

function onEdit(name, input, entry, state) {
  const result = entry.toolUseResult;
  const path = input.file_path ?? input.notebook_path ?? input.path;
  if (typeof path !== 'string') return;
  const hunks = Array.isArray(result?.structuredPatch) ? result.structuredPatch : [];
  const patch = hunks.flatMap((h) => h?.lines ?? []);
  if (patch.length) {
    changed(path, entry, state, { added: patch.filter((l) => l[0] === '+').length, removed: patch.filter((l) => l[0] === '-').length });
  } else if (name === 'Write') {
    changed(path, entry, state, { added: lineCount(input.content ?? input.file_text), created: result?.type === 'create' || /created successfully/i.test(String(result ?? '')) });
  } else {
    changed(path, entry, state, diffSize(input.old_string, input.new_string));
  }
}

/** Added and removed lines without the common start and end. */
function diffSize(before, after) {
  if (typeof before !== 'string' || typeof after !== 'string') return {};
  const a = before.split('\n');
  const b = after.split('\n');
  while (a.length && b.length && a[0] === b[0]) { a.shift(); b.shift(); }
  while (a.length && b.length && a.at(-1) === b.at(-1)) { a.pop(); b.pop(); }
  return { added: b.length, removed: a.length };
}

/** Recent versions of Claude Code record which files a shell command changed. */
function onShellDiff(diff, entry, state) {
  (diff?.changedFiles ?? []).forEach((path, i) => changed(path, entry, state, {
    added: diff.changedLines?.[i]?.added, removed: diff.changedLines?.[i]?.removed,
    created: diff.createdFiles?.includes(path), deleted: diff.deletedFiles?.includes(path),
  }));
}
