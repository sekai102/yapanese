# PROGRESS

## Done (Phases 0, 1, Phase 3 kana, Phase 4, Phase 7 grammar slice)
- Server: SQLite + numbered migrations, idempotent review API, settings, export/import, daily backups, static hosting on 127.0.0.1:4173.
- Persistence test (`npm test`): PASSED (5 reviews + setting, SIGKILL, restart, identical state; export -> change -> import restores it).
- Kana: 208 characters in 6 groups (hiragana/katakana x basic, dakuten, yōon). Groups are added to your reviews from the Kana page; the choice is saved in the database. Distractors come from the same script and group.
- Phase 4: content loader + schema validator (`content-validate.mjs`, fails loudly at startup, `npm run validate`), 45 original N5 starter words in `content/vocab/n5-starter.json`, Vocab page with audio, vocab reviews (meaning and listening drills) in the same SRS queue, Progress page (7-day review forecast, accuracy by day, totals).
- Grammar (built early, at your request): 4 original N5 lessons in `content/grammar/n5-basics.json` (は/です, の, か, を). Each has objectives, explanation, audio examples with romaji, and a 5-question scored quiz (multiple choice + sentence building by tapping words). 80% passes, unlocks the next lesson, awards 50 XP once. Locked lessons can be tested out. Passes are saved in the `lesson_progress` table (migration 2) and included in export/import. Grammar content is validated at startup and by `npm run validate`.
- Grammar now has 14 N5 lessons (`n5-basics.json` + `n5-more.json`): は/です, の, か, を, に/へ, で, polite verb forms, じゃありません/でした, い- and な-adjectives, あります/います, すき with が, たい, ください.
- Voice picker in Settings (choose any installed Japanese voice, speed slider 0.5x to 1.2x, default 0.85x; saved in the database).
- Words per round setting (5 to 100, on Home and in Settings). Round builder `pickRound` puts most-overdue cards first, adds new cards (at most half the round), and never repeats a card within a round (unit-tested in `tests/round.test.mjs`).
- Writing pad on each new-character screen (free drawing only, no stroke checking).
- UI: calm theme (warm paper / soft charcoal, sage accent, no decoration, reduced-motion; 2026-12-26), dashboard home (stats, mastery per group, grammar, 7-day forecast, kana of the day), multi-column pages, round panel in drills and quizzes, hiragana chart, review drills (recognition + listening), 合格 stamp, settings.

## Fallbacks taken (no network in build environment, so `npm install` was impossible)
- No React/Vite/Fastify/Tailwind/Zod/Playwright/ts-fsrs: used plain HTML/JS + Node built-ins (`node:sqlite`, `node:http`, `node:test`).
- SRS is Leitner boxes (1,1,2,4,8,16,32 days), not FSRS.
- Fonts not bundled: falls back to system Japanese fonts. Add `@fontsource` files later for the exact look.
- Client retry queue uses localStorage, not IndexedDB (server DB is still the only source of truth).

## Not built yet
- Stroke-order animation (needs KanjiVG data, no network here), kanji, more grammar (て-form, counters, と/も/から, comparisons, N4+), Stage 0 lessons, N5 test-out exam, typing drills, graded reader, dictation, shadowing recorder, achievements, heatmap, Playwright/axe/Lighthouse checks, content validator, N4-N1.
- UI has NOT been visually checked in a browser or with axe yet.

## Next
Phase 5 (kanji pages, graded reader with furigana modes, tap-to-define, add-to-deck) is next. Vocab is kana-only until then. Stroke order once KanjiVG can be downloaded.
