# handoff

![handoff: One page about what the last session did](docs/cover.svg)

**A new Claude Code session, or a colleague, knows nothing about the last one. handoff turns the session log into a one-page note: the goal, your corrections, changed files, failed commands and the real state of the tests.**

[Русская версия](README.ru.md)

Output for a made-up session:

````markdown
# Handoff: shop

Claude Code session `5f0c1a7e-3b7d-4c55-9a51-0d6f3c2b8e10`, 2026-03-03 09:13 UTC to 2026-03-03 09:44 UTC, branch `coupons`.
Folder: `/home/me/shop`

## Goal

> Add coupon codes to the checkout. A coupon is a percentage or a fixed amount. The staging key is SHOP_API_KEY=[secret] if you need it.

## Said later

1. Only one coupon per order, and never below zero
2. Use cents everywhere, no floats

## Open todos

- [ ] Run the migration on a real database

## Files changed (3)

- `src/coupons.ts`: 4 edits, +106 -13, new
- `src/checkout.ts`: 2 edits, +27 -10
- `test/coupons.test.ts`: 1 edit, +61 -0, new

## Tests

- `npm test`: last run passed (Tests: 47 passed, 47 total). 1 edit after this run

## Commands that failed

- `npm run migrate`: failed 1 time, exit code 1, and did not pass later. Last output: Error: connect ECONNREFUSED 127.0.0.1:5432
- 1 other command failed first and passed later

## Last message from Claude

> Amounts are now integers in cents. I have not rerun the tests after this change, and the migration in `db/012_coupons.sql` could not run because PostgreSQL is not started here.
````

The note says "1 edit after this run". That kind of detail is easy to lose when the summary is written from memory.

## Use

Run it in the project folder. It needs Node.js 20 or newer, has no dependencies, calls no model and sends nothing anywhere.

```bash
npx github:cacawaca/handoff                      # newest session of this folder
npx github:cacawaca/handoff --out HANDOFF.md     # write it to a file
claude "Read HANDOFF.md and continue"
```

| Option | Effect |
| :- | :- |
| `<id or file>` | another session: the start of its id, or a `.jsonl` file |
| `--list` | recent sessions of this folder |
| `--previous` | the session before the newest; use it inside a new session |
| `--project <path>` | another project folder |
| `--out <file>` | write to a file; an existing file is kept unless you add `--force` |
| `--full` | do not shorten long messages and lists |
| `--no-redact` | keep secrets and home folder paths |
| `--json` | the collected facts as JSON |

Exit codes: 0 ok, 2 bad usage or no session found.

## Where each part comes from

| Part | Source |
| :- | :- |
| Goal, Said later | messages typed by a person; tool results, reminders and messages from other agents are left out |
| Open todos | the task tools or `TodoWrite`, without finished items |
| Files changed | successful edits, also by subagents, and changes by shell commands if your version of Claude Code records them |
| Tests | the last run of each test command, judged by the runner's summary. A result hidden by `\| tail` is called unclear, not passed |
| Commands that failed | commands that never succeeded later; one-off scripts are only counted |
| Last message | the final answer, as written |

## Limits

- It repeats what the log says and does not judge it. Decisions and reasons appear only if somebody wrote them in a message.
- Line counts add up all edits, so a line changed twice counts twice. Use `git diff` for the net result.
- "Did not pass later" is about the same command. A fix checked with a different command is not recognised.
- Redaction knows common formats: well-known API keys, JWT, private keys, `password=` and passwords in URLs. Names, emails and unusual secrets stay. Read the note before you share it.
- Messages from a branch you rewound can still appear.
- The transcript format is internal to Claude Code and may change.

## Related

If you want the reasoning and dead ends too, let the model write the note, for example with [claude-code-handoff-skill](https://github.com/ostikwhy-blip/claude-code-handoff-skill). That costs tokens and has to happen before the session ends; handoff also works on a session that is already over.

<!-- family -->
## More tools

Small, no dependencies, one job each.

| | |
| :- | :- |
| **Saving tokens** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Design** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Safety** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Code and agents** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Building AI apps** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Text and data** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

## License

MIT
