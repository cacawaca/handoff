import { basename } from 'node:path';

const LIMITS = { goal: 1500, correction: 400, corrections: 12, files: 40, failures: 8, tests: 8, last: 3000 };
const MARK = { pending: '[ ]', in_progress: '[~] (in progress)' };

const when = (iso) => (iso ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : 'unknown');
const quote = (text) => text.split(/\r?\n/).map((line) => (line ? `> ${line}` : '>')).join('\n');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

function cut(text, limit) {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '').trimEnd()} [... ${text.length - limit} more characters]`;
}

/** Inline code that survives backticks inside the command. */
function code(text) {
  const fence = '`'.repeat(Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length)) + 1);
  return fence.length > 1 ? `${fence} ${text} ${fence}` : `\`${text}\``;
}

/** The note as Markdown. `full` keeps long messages and lists whole. */
export function render(session, { full = false } = {}) {
  const limit = (key) => (full ? Infinity : LIMITS[key]);
  const out = [`# Handoff: ${session.cwd ? basename(session.cwd.replace(/\\/g, '/')) : session.id}`, ''];
  const facts = [`Claude Code session ${code(session.id)}`, `${when(session.started)} to ${when(session.ended)}`];
  if (session.branch) facts.push(`branch ${code(session.branch)}`);
  out.push(`${facts.join(', ')}.`);
  if (session.cwd) out.push(`Folder: ${code(session.cwd)}`);
  if (session.compactions) out.push(`The conversation was compacted ${plural(session.compactions, 'time')}, so the agent may have lost early details.`);

  const section = (title, lines) => { if (lines.length) out.push('', `## ${title}`, '', ...lines); };
  section('Goal', [session.goal ? quote(cut(session.goal, limit('goal'))) : 'No message from a person was found.']);
  section('Said later', corrections(session.corrections, limit));
  section('Open todos', session.todos.map((t) => `- ${MARK[t.status] ?? '[ ]'} ${oneLine(t.text ?? '')}`));
  section(session.files.length ? `Files changed (${session.files.length})` : 'Files changed', files(session, limit));
  section('Tests', tests(session.tests, limit));
  section('Commands that failed', failures(session, limit));
  section('Last message from Claude', session.last ? [quote(cut(session.last, limit('last')))] : []);
  return `${out.join('\n')}\n`;
}

// The newest messages matter most, so the middle is what gets dropped.
function corrections(messages, limit) {
  const max = limit('corrections');
  const from = Math.max(0, messages.length - max);
  const lines = messages.slice(from).map((text, i) => `${from + i + 1}. ${cut(oneLine(text), limit('correction'))}`);
  return from ? [`${plural(from, 'earlier message')} not shown (--full shows them).`, '', ...lines] : lines;
}

function files({ files: list, outside }, limit) {
  const lines = list.slice(0, limit('files')).map((f) => {
    const size = f.added || f.removed ? `, +${f.added} -${f.removed}` : '';
    const state = f.deleted ? ', deleted' : f.created ? ', new' : '';
    return `- ${code(f.path)}: ${plural(f.edits, 'edit')}${size}${state}`;
  });
  if (list.length > lines.length) lines.push(`- ...and ${list.length - lines.length} more`);
  if (outside) lines.push(`- ${plural(outside, 'file')} outside the project folder`);
  return lines;
}

// Newest last; a failing run is never the one that is left out.
function tests(list, limit) {
  const failing = list.filter((t) => t.status === 'failed').slice(-limit('tests'));
  const rest = list.filter((t) => t.status !== 'failed');
  const room = Math.max(1, limit('tests') - failing.length);
  const shown = new Set([...failing, ...rest.slice(-room)]);
  const lines = list.filter((t) => shown.has(t)).map(testLine);
  if (shown.size < list.length) lines.unshift(`- ${plural(list.length - shown.size, 'earlier test command')} not shown (--full shows them)`);
  return lines;
}

function testLine({ command, status, summary, editsAfter }) {
  const result = { passed: 'passed', failed: '**failed**', unknown: 'result unclear (output was cut, or the exit code belongs to another command)' }[status];
  const stale = editsAfter ? `. ${plural(editsAfter, 'edit')} after this run` : '';
  return `- ${code(cut(command, 160))}: last run ${result}${summary ? ` (${cut(oneLine(summary), 120)})` : ''}${stale}`;
}

function failures({ failures: list, failedScripts }, limit) {
  const open = list.filter((c) => !c.passedLater);
  const fixed = list.length - open.length;
  const lines = open.slice(-limit('failures')).map((c) => {
    const exit = c.exitCode === undefined ? '' : `, exit code ${c.exitCode}`;
    return `- ${code(cut(c.command, 160))}: failed ${plural(c.failures, 'time')}${exit}, and did not pass later${c.summary ? `. Last output: ${cut(oneLine(c.summary), 160)}` : ''}`;
  });
  if (open.length > lines.length) lines.push(`- ...and ${open.length - lines.length} earlier ones`);
  if (fixed) lines.push(`- ${plural(fixed, 'other command')} failed first and passed later`);
  if (failedScripts) lines.push(`- ${plural(failedScripts, 'one-off script')} failed (inline code, not listed)`);
  return lines;
}
