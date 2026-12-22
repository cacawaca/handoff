import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handoff, projectSlug } from '../src/index.js';
import { Transcript } from './support/fixture.js';

const BIN = fileURLToPath(new URL('../bin/handoff.js', import.meta.url));
const temp = [];
after(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'handoff-')); temp.push(dir); return dir; };
const note = async (transcript, options) => handoff(transcript.save(join(folder(), 's.jsonl')), options);

test('goal and corrections are what a person typed, nothing else', async () => {
  const { session } = await note(new Transcript()
    .user('caveat', { isMeta: true })
    .user('<command-name>/clear</command-name><command-args></command-args>')
    .user('Add coupons to the checkout<system-reminder>internal</system-reminder>')
    .tool('Read', { file_path: '/work/shop/a.js' }, 'text')
    .user('<task-notification>done</task-notification>', { origin: { kind: 'task-notification' } })
    .user('[Request interrupted by user]')
    .user('Summary of the talk so far', { isCompactSummary: true })
    .user('subagent prompt', { isSidechain: true })
    .user([{ type: 'text', text: 'Only one coupon per order' }, { type: 'image', source: {} }], { origin: { kind: 'human' } })
    .user('<command-name>/review</command-name><command-args>the cart</command-args>'));
  assert.equal(session.goal, 'Add coupons to the checkout');
  assert.deepEqual(session.corrections, ['Only one coupon per order', '/review the cart']);
});

test('files: counts edits and lines, skips failed edits, folds case and slashes on Windows paths', async () => {
  const patch = { structuredPatch: [{ lines: [' a', '-b', '+c', '+d'] }] };
  const { session } = await note(new Transcript({ cwd: 'C:\\Work\\shop' }).user('x')
    .tool('Edit', { file_path: 'C:\\Work\\shop\\src\\a.js' }, 'ok', { result: patch })
    .tool('Edit', { file_path: 'c:/work/shop/src/a.js', old_string: 'same\nold\nend', new_string: 'same\nnew\nnewer\nend' }, 'ok')
    .tool('Edit', { file_path: 'C:\\Work\\shop\\src\\b.js' }, 'String not found', { error: true })
    .tool('Write', { file_path: 'C:\\Work\\shop\\new.md', content: 'one\ntwo\n' }, 'ok', { result: { type: 'create', structuredPatch: [] } })
    .tool('Write', { file_path: 'C:\\Work\\shop-old\\x.md', content: 'one' }, 'ok')
    .bash('sed -i s/a/b/ src/c.js', '', 0, { bashEditDiff: { changedFiles: ['src/c.js'], changedLines: [{ added: 5, removed: 4 }] } }));
  assert.deepEqual(session.files.map(({ path, edits, added, removed, created }) => [path, edits, added, removed, created]), [
    ['src/a.js', 2, 4, 2, false], ['new.md', 1, 2, 0, true], ['src/c.js', 1, 5, 4, false],
  ]);
  assert.equal(session.outside, 1);
});

test('commands: open failures are listed, fixed ones only counted', async () => {
  const { session, markdown } = await note(new Transcript().user('x')
    .bash('npm run build', 'error: missing file', 2)
    .bash('cd /work/shop && npm run build 2>&1 | tail -5', 'built')
    .bash('npm run lint', 'a.js: unexpected token', 1).bash('npm run lint', 'a.js: still wrong', 1)
    .bash('python - <<EOF\nboom\nEOF', 'Traceback', 1)
    .bash('ls'));
  assert.deepEqual(session.failures.map((f) => [f.command, f.failures, f.passedLater]), [['npm run build', 1, true], ['npm run lint', 2, false]]);
  assert.match(markdown, /`npm run lint`: failed 2 times, exit code 1, and did not pass later\. Last output: a\.js: still wrong/);
  assert.match(markdown, /1 other command failed first and passed later/);
  assert.match(markdown, /1 one-off script failed/);
});

test('tests: the last run counts, and edits after it are pointed out', async () => {
  const { session, markdown } = await note(new Transcript().user('x')
    .bash('npm test', '# pass 3\n# fail 2', 1)
    .tool('Edit', { file_path: '/work/shop/a.js', old_string: 'a', new_string: 'b' }, 'ok')
    .bash('npm test 2>&1 | tail -4', '# pass 5\n# fail 0')
    .tool('Edit', { file_path: '/work/shop/a.js', old_string: 'b', new_string: 'c' }, 'ok'));
  assert.deepEqual(session.tests, [{ command: 'npm test', status: 'passed', summary: '# pass 5', editsAfter: 1 }]);
  assert.match(markdown, /last run passed \(# pass 5\)\. 1 edit after this run/);
});

test('subagents: their files and tests count, their messages and failed attempts do not', async () => {
  const dir = folder();
  const main = new Transcript().user('Do it').says('Finished').save(join(dir, 's.jsonl'));
  new Transcript().user('agent prompt', { isSidechain: true }).tool('Write', { file_path: '/work/shop/agent.js', content: 'x' }, 'ok').bash('npm run nope', 'x', 1).bash('npm test', '# pass 1').says('agent report')
    .save(join(dir, 's', 'subagents', 'agent-1.jsonl'));
  const { session } = await handoff(main);
  assert.deepEqual([session.files.map((f) => f.path), session.failures, session.tests.length, session.last, session.corrections], [['agent.js'], [], 1, 'Finished', []]);
});

test('todos: both the task tools and TodoWrite', async () => {
  const tasks = await note(new Transcript().user('x')
    .tool('TaskCreate', { subject: 'Write docs' }, 'Task #1 created successfully: Write docs')
    .tool('TaskCreate', { subject: 'Fix cart' }, '', { result: { task: { id: '2', subject: 'Fix cart' } } })
    .tool('TaskCreate', { subject: 'Old' }, 'Task #3 created successfully: Old')
    .tool('TaskUpdate', { taskId: '1', status: 'completed' }).tool('TaskUpdate', { taskId: '2', status: 'in_progress' }).tool('TaskUpdate', { taskId: '3', status: 'deleted' }));
  assert.deepEqual(tasks.session.todos, [{ text: 'Fix cart', status: 'in_progress' }]);
  const todos = await note(new Transcript().user('x')
    .tool('TodoWrite', { todos: [{ content: 'A', status: 'pending' }] }).tool('TodoWrite', { todos: [{ content: 'A', status: 'completed' }, { content: 'B', status: 'pending' }] }));
  assert.deepEqual(todos.session.todos.map((t) => t.text), ['B']);
});

test('last message: parts of one message are joined; copies and broken lines are ignored', async () => {
  const dir = folder();
  const transcript = new Transcript().user('x').says('Old news').says('Part one', 'm1').says('Part two', 'm1');
  const saved = transcript.save(join(dir, 's.jsonl'));
  appendFileSync(saved.path, `\n${JSON.stringify(transcript.entries[0])}\n{"type":"assistant","mess`);
  const { session } = await handoff(saved);
  assert.deepEqual([session.last, session.corrections], ['Part one\n\nPart two', []]);
});

test('secrets and the home folder are replaced unless asked otherwise', async () => {
  const transcript = () => new Transcript({ cwd: '/home/jo/shop' }).user('Use DB_PASSWORD=hunter22 from /home/jo/.env, not /home/jonas').bash('API_TOKEN=abc123xyz npm run sync', 'no', 1);
  const clean = await note(transcript(), { home: '/home/jo' });
  assert.ok(!clean.markdown.includes('hunter22') && !clean.markdown.includes('abc123xyz'));
  assert.match(clean.markdown, /from ~\/\.env, not \/home\/jonas/);
  assert.equal(clean.redacted, 2);
  assert.ok((await note(transcript(), { home: '/home/jo', secrets: true })).markdown.includes('hunter22'));
});

test('markdown: long texts are cut and say so; an empty session still gives a note', async () => {
  const long = new Transcript().user('g'.repeat(2000));
  for (let i = 0; i < 20; i++) long.user(`Correction ${i}`);
  const { markdown } = await note(long);
  assert.match(markdown, /\[\.\.\. 500 more characters\]/);
  assert.match(markdown, /8 earlier messages not shown/);
  assert.ok(markdown.includes('20. Correction 19') && !markdown.includes('Correction 7\n'));
  assert.ok((await note(long, { full: true })).markdown.includes('g'.repeat(2000)));
  assert.match((await note(new Transcript())).markdown, /No message from a person was found/);
});

test('cli: finds the newest session of a project; exit codes', () => {
  const dir = folder();
  const project = folder();
  const store = join(dir, projectSlug(project));
  new Transcript({ cwd: project }).user('Older goal').save(join(store, 'aaaa1111.jsonl'));
  new Transcript({ cwd: project }).user('Newer goal').save(join(store, 'bbbb2222.jsonl'));
  utimesSync(join(store, 'aaaa1111.jsonl'), 1000, 1000);
  const run = (...args) => spawnSync(process.execPath, [BIN, '--dir', dir, ...args], { encoding: 'utf8', cwd: project });
  // The temp folder may be a link; pass the path explicitly like a user would.
  const here = ['--project', project];
  assert.match(run(...here).stdout, /> Newer goal/);
  assert.match(run(...here, '--previous').stdout, /> Older goal/);
  assert.match(run('aaaa').stdout, /> Older goal/);
  assert.match(run(join(store, 'aaaa1111.jsonl')).stdout, /> Older goal/);
  assert.match(run(...here, '--list').stdout, /^bbbb2222 .*Newer goal\naaaa1111 .*Older goal\n$/);
  assert.equal(JSON.parse(run(...here, '--json').stdout).goal, 'Newer goal');

  const out = join(dir, 'note.md');
  assert.equal(run(...here, '--out', out).status, 0);
  assert.equal(run('aaaa', '--out', out).status, 2);
  assert.match(readFileSync(out, 'utf8'), /Newer goal/);
  assert.equal(run('aaaa', '--out', out, '--force').status, 0);
  assert.match(readFileSync(out, 'utf8'), /Older goal/);

  for (const args of [['--nope'], ['zzzz'], ['none.jsonl'], ['--project', join(dir, 'other')], ['--dir', join(dir, 'gone')], ['a', 'b']]) {
    const { status, stderr } = run(...args);
    assert.equal(status, 2, args.join(' '));
    assert.ok(stderr && !stderr.includes('    at '), args.join(' '));
  }
  assert.ok(!existsSync(join(project, 'note.md')));
});
