import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coreCommand, isTest, outcome, redact } from '../src/index.js';

test('isTest: recognises runners, not mentions of them', () => {
  for (const c of ['npm test', 'npm run test:unit -- --watch=false', 'cd app && npx vitest run', 'CI=1 pnpm test', 'node --test test/a.js', 'python -m pytest -q', '.venv/bin/python -m pytest', './gradlew :app test', 'cargo test', 'make test', './run_tests.sh', 'npm run build; go test ./...']) {
    assert.equal(isTest(c), true, c);
  }
  for (const c of ['grep "npm test" README.md', 'git commit -m "add npm test"', 'cat test/a.js', 'make latest', 'node app.js --test', 'npm run build', "cat > a.sh <<'EOF'\nnpm test\nEOF"]) {
    assert.equal(isTest(c), false, c);
  }
});

test('coreCommand: a retry with other decoration is the same command', () => {
  for (const c of ['npm run build', 'cd /work/shop && npm run build', 'npm run build 2>&1 | tail -20', 'cd "/my app"; npm run  build 2>&1; echo "exit $?"']) assert.equal(coreCommand(c), 'npm run build', c);
  assert.notEqual(coreCommand('npm run build:prod'), 'npm run build');
});

test('outcome: a test result is read from the output, not only from the exit code', () => {
  const status = (...args) => outcome(...args).status;
  assert.equal(status('npm test | tail', 'Tests:       2 failed, 5 passed, 7 total', false), 'failed');
  assert.equal(status('npm test | tail', 'Tests:       7 passed, 7 total', false), 'passed');
  assert.equal(status('npm test | tail', 'Done.', false), 'unknown');
  assert.equal(status('npm test; echo done', 'done', false), 'unknown');
  assert.equal(status('cd app && npm test 2>&1', 'quiet', false), 'passed');
  assert.equal(status('set -o pipefail; npm test | tail', 'quiet', false), 'passed');
  assert.equal(status('npm test', 'Command running in background with ID: b1', false), 'unknown');
  assert.equal(status('npm test', 'Exit code 1\nboom', true), 'failed');
  assert.equal(status('pytest -q', '3 failed, 10 passed in 1.21s', false), 'failed');
  assert.equal(status('pytest -q', '10 passed in 1.21s', false), 'passed');
  assert.equal(status('node --test', '# pass 12\n# fail 0', false), 'passed');
  assert.equal(status('node --test', '# pass 12\n# fail 1', false), 'failed');
  assert.equal(status('go test ./...', 'ok  \tshop/cart\t0.01s', false), 'passed');
  assert.equal(status('go test ./...', 'ok  \tshop/cart\t0.01s\nFAIL\tshop/pay\t0.02s', false), 'failed');
  assert.equal(status('dotnet test', 'Passed!  - Failed:     0, Passed:    12, Skipped:     0', false), 'passed');
});

test('outcome: rejected calls are not failures, and neither is a search without matches', () => {
  assert.equal(outcome('rm -rf x', "The user doesn't want to proceed with this tool use.", true).status, 'unknown');
  assert.equal(outcome('grep -rn foo src', 'Exit code 1', true).status, 'passed');
  assert.equal(outcome('grep -rn foo nowhere', 'Exit code 2\ngrep: nowhere: No such file', true).status, 'failed');
  const build = outcome('npm run build', 'Exit code 2\nsrc/a.ts(3,1): error TS2304: Cannot find name\n\nnpm notice', true);
  assert.deepEqual([build.status, build.exitCode, build.summary], ['failed', 2, 'src/a.ts(3,1): error TS2304: Cannot find name']);
});

test('redact: replaces common secrets', () => {
  // Built at run time, so that secret scanners do not mistake this file for a leak.
  const body = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  const secrets = [`sk-${'ant-api03-'}${body}`, `${'gh'}p_${body}`, `${'AK'}IA${'ABCDEFGH12345678'}`, `eyJ${'hbGciOiJI'}.eyJ${'zdWIiOiIx'}.${body}`];
  for (const secret of secrets) {
    const { text, count } = redact(`before ${secret} after`);
    assert.ok(!text.includes(secret.slice(-12)) && text.startsWith('before ') && text.endsWith(' after'), text);
    assert.equal(count, 1);
  }
  assert.equal(redact('postgres://app:hunter22@db/shop').text, 'postgres://app:[secret]@db/shop');
  assert.equal(redact('DB_PASSWORD=hunter22 npm start').text, 'DB_PASSWORD=[secret] npm start');
  assert.equal(redact('{"api_key": "hunter22x"}').text, '{"api_key": "[secret]"}');
  assert.equal(redact(`curl -H "Authorization: Bearer ${body}"`).text, 'curl -H "Authorization: Bearer [secret]"');
  assert.equal(redact(`-----BEGIN ${'RSA PRIVATE'} KEY-----\nabc\n-----END ${'RSA PRIVATE'} KEY-----`).text, '[private key]');
});

test('redact: leaves ordinary text alone', () => {
  for (const text of [
    'Rename the token parser and add a password field', 'password=$DB_PASSWORD', 'token: <your token>', 'const token = getToken(request)', 'api_key: process.env.KEY',
    'src/auth/token.ts:42', 'https://example.com/a?b=c', 'max_tokens: 4096', 'commit 3f2a9c1d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b', 'risk-assessment-and-planning-document',
  ]) assert.equal(redact(text).text, text);
});
