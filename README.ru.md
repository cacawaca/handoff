# handoff

![handoff: одна страница о том, что было в прошлой сессии](docs/cover.svg)

**Новая сессия Claude Code, как и ваш коллега, ничего не знает о предыдущей. handoff делает из журнала сессии записку на одну страницу: цель, ваши уточнения, изменённые файлы, упавшие команды и настоящее состояние тестов.**

[English version](README.md)

Пример на выдуманной сессии:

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

Обратите внимание на «1 edit after this run»: после последнего запуска тестов файл ещё раз правили. Когда итог пишут по памяти, такие детали теряются.

## Как пользоваться

Запустите в папке проекта. Нужен Node.js 20 или новее. Зависимостей нет, модель не вызывается, данные никуда не отправляются.

```bash
npx github:cacawaca/handoff                      # последняя сессия этой папки
npx github:cacawaca/handoff --out HANDOFF.md     # записать в файл
claude "Прочитай HANDOFF.md и продолжай"
```

| Параметр | Что делает |
| :- | :- |
| `<id или файл>` | другая сессия: начало её id или файл `.jsonl` |
| `--list` | недавние сессии этой папки |
| `--previous` | предпоследняя сессия, удобно вызывать из новой |
| `--project <путь>` | другая папка проекта |
| `--out <файл>` | записать в файл; существующий не перезаписывается без `--force` |
| `--full` | не сокращать длинные сообщения и списки |
| `--no-redact` | оставить секреты и пути к домашней папке |
| `--json` | собранные факты в JSON |

Коды возврата: 0 всё в порядке, 2 ошибка в параметрах или сессия не найдена.

## Откуда что берётся

| Раздел | Источник |
| :- | :- |
| Goal, Said later (цель и уточнения) | сообщения, набранные человеком; ответы инструментов, служебные вставки и сообщения других агентов пропускаются |
| Open todos | инструменты задач или `TodoWrite`, без завершённых пунктов |
| Files changed | успешные правки, в том числе субагентов, и изменения из shell-команд, если ваша версия Claude Code их записывает |
| Tests | последний запуск каждой тестовой команды; результат берётся из итоговой строки. Если его скрыл `\| tail`, он назван неясным, а не успешным |
| Commands that failed | команды, которые так и не выполнились успешно; одноразовые скрипты только подсчитаны |
| Last message | последний ответ как есть |

## Ограничения

- Программа пересказывает журнал и не оценивает его. Решения и причины попадут в записку, только если о них кто-то написал.
- Строки считаются по всем правкам: изменённая дважды учтётся дважды. Чистую разницу покажет `git diff`.
- «Did not pass later» относится к той же самой команде. Если исправление проверили другой командой, программа этого не поймёт.
- Скрываются секреты известных форматов: распространённые API-ключи, JWT, приватные ключи, `password=` и пароли в URL. Имена, почта и необычные секреты останутся. Прочитайте записку, прежде чем делиться ею.
- Могут попасть сообщения из ветки разговора, которую вы отмотали назад.
- Формат журнала внутренний и может измениться.

## Похожие инструменты

Если нужны ещё и рассуждения с тупиковыми ходами, пусть записку пишет модель, например через [claude-code-handoff-skill](https://github.com/ostikwhy-blip/claude-code-handoff-skill). Это стоит токенов, и сделать это надо до конца сессии. handoff работает и с уже закрытой сессией.

<!-- family -->
## Другие инструменты

Маленькие, без зависимостей, каждый делает одно дело.

| | |
| :- | :- |
| **Экономия токенов** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Дизайн** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Безопасность** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Код и агенты** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Разработка ИИ-приложений** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Тексты и данные** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

Лицензия: MIT
