# Plan: "Dictation" and "Thematic vocabulary"

Plan only (15 December 2026). No content or code written. Names, URLs, splits and lists are proposals until the questions in section 5 are answered.

**Totals:** up to 95 dictations (27 free, 68 paid; about 400 sentences) and 15 theme pages (1,190 existing vocab items: 462 from free lessons, 728 from paid ones).

## 0. Quality rules and overlap

Same rules as docs/plans/mistakes-and-dialogues.md: no thin pages, no repeat of our lessons, reading texts, mistake pages or dialogues, no look-alikes of other sites (none consulted), everything new written fresh. Counts below come from scripts run over content/ (not committed). They are upper bounds: hand selection will drop more.

## 1. Dictation (paid, some free)

### 1.1 Picking sentences

Sentences are copied exactly from reading texts, one dictation per text.

| Level | Words per sentence | Sentences per dictation |
|---|---|---|
| A1 | 4 to 8 | 5 |
| A2 | 5 to 11 | 5 |
| B1 | 7 to 14 | 5 |
| B2 | 9 to 18 | 4 |
| C1 | 11 to 22 | 4 |
| C2 | 12 to 25 | 4 |

A script proposes, a person chooses. The script rejects:

- digits, quotation marks, brackets, colons, semicolons, dashes and ellipses;
- a capitalized word after the first (names, places);
- any glossary word of that text (the "rare words" test);
- in paid texts, the first 2 paragraphs, because they're already public as the preview.

By hand:

- reject names at the start of a sentence (*Yasmine travaille…*);
- reject sentences where the ear can't decide the spelling (*il habite / ils habitent*, *ami / amie*) unless grammar inside the sentence does; otherwise list the second spelling in `also`;
- reject sentences that make no sense alone (a pronoun with no antecedent);
- prefer sentences that practise something audible (liaison, elision, nasal vowels).

A dictation needs at least 3 good sentences. A text with fewer gets none; no sentence is bent or rewritten to fill it.

**What the script found:** 95 of the 110 texts give 3 or more sentences, and 78 give 4 or more. The 15 that give fewer than 3 are mostly A1 and B1.

Stored in the reading file's frontmatter, so no second copy of the text exists:

```yaml
dictation:
  - id: dictation-a1-<words>-s001   # permanent
    text: "Exact sentence from a paragraph."
    also: []                        # other accepted spellings
```

validate:content checks that `text` is in the body, is in range, and (for paid texts) appears nowhere public.

### 1.2 Free and paid

**Proposed:** a dictation follows its text. Free text, free dictation.

| | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| Free texts | 9 | 9 | 7 | 7 | 0 | 0 |
| Paid texts | 11 | 11 | 13 | 13 | 15 | 15 |

Before the "fewer than 3 sentences" cut: 32 free, 78 paid. After it: 27 free, 68 paid. Free sentences are already readable on the reading page, so a smaller free set would protect little.

### 1.3 Flow

1. Sentence 1 of 5: **Play** (tap again to stop or replay, no limit) and the existing 🐢 Slow switch (rate 0.7).
2. A text box, with accent buttons if the player already has them (check at build time).
3. **Check:** the learner's words and the correct sentence, word by word, with the English-language feedback "correct", "accent", "wrong", "missing", "extra". Colour plus a text label, so it doesn't rely on colour alone.
4. **Next**. At the end: words right out of words total, the sentences to retry, and a link to the reading text.

lib/speech-player.ts needs no change: one chunk per sentence through `toggle`. With no French voice installed, the page says so and offers the reading text, because hidden buttons would leave an empty exercise.

### 1.4 Marking: changes to lib/check-answer.ts

`checkAnswer` stays as it is: it compares whole strings and can't say which word is wrong. Add a pure `gradeDictation(input, sentence, also)`:

- split both into words after `normalizeAnswer` (so capitals, punctuation, apostrophe style, œ/oe and hyphens are ignored, as elsewhere on the site);
- align the two word lists by edit distance, so one missing word doesn't mark everything after it wrong;
- return one status per word, and the best result across `text` and `also`.

**Proposed for accents:** a near-miss, as in the rest of the site. The word counts, is shown in amber with the right spelling, and the sentence isn't "perfect". It counts as **wrong** when:

- the unaccented form is another common word: *a/à, ou/où, sur/sûr, du/dû, des/dès*;
- the accent changes what's heard at the end of a word: *mange/mangé, passe/passé*. In dictation that's a listening error.

*la/là* stays a near-miss. Other points:

- **Cedilla:** treated as an accent.
- **Apostrophes:** *j ai* or *jai* for *j'ai* is wrong; curly and straight are the same.
- **Punctuation and capitals:** not marked.
- **Numbers:** sentences with digits are excluded.

Tests go in lib/check-answer.test.ts.

### 1.5 URL and placement

**Proposed: its own section**, `/dictation` and `/dictation/<level>/<slug>` (the reading text's slug). A tab on the reading page would show the answers beside the box. Each reading page gets one link, after its questions: "Practise this text as a dictation". The dictation page links back.

- **SEO:** only `/dictation` is indexed, with real explanatory text. The single dictation pages are an input box and little else, so they're `noindex` and left out of the sitemap (thin-page rule).
- **Known paths:** add `dictation`, so unknown slugs return a real 404.
- **Title / meta (index):** "French dictation practice, A1 to C2" / "Listen to French sentences, type them and see which words to fix. Free at A1 to B2."

### 1.6 Gating and leaks

- Reuse the reading gate: the same ReadingAccess proof and the same has_access check. A new `loadDictation(access)` sits in lib/reading.ts, the only file reader.
- A signed-out or unpaid visitor gets the title, level, sentence count and paywall. No sentence, not even one.
- The sentences reach the browser only in the granted response. The speech engine needs the text, so a paying user can read it in developer tools; that's accepted for any device-spoken audio.
- **Leak scan:** scripts/reading-bundle.test.ts already scans paid sentences of 5 words or more. Add every paid dictation sentence as a needle whatever its length, because A1 ones can be 4 words. scripts/reading-imports.test.ts covers the new loader, and test:gating gains the dictation routes.

### 1.7 Progress

**No new table and no SQL is needed** in any option.

| Option | What's saved | Per learner | Catch |
|---|---|---|---|
| (i) Nothing | Score on screen only | 0 | No "done" marks |
| (ii) This browser | Best score per dictation in localStorage | under 10 KB | Not synced between devices |
| (iii) Account | One `lesson_progress` row per dictation, id `dictation-…` | at most 95 rows, about 20 KB with index | See below |

For (iii): the ids join lib/generated/progress-index.json with `kind: "dictation"`, and the progress page must not count them as lessons. `apply_progress` caps a learner at **600 rows**: 326 lessons + 110 texts + 95 dictations = 531, leaving 69. Much more content later would need a SQL change. The typed text is never stored in any option.

**Proposed:** (iii), because learners will expect the same "done" marks as reading. (ii) is the safer choice if the 600 cap matters.

## 2. Thematic vocabulary (free)

### 2.1 The paid-vocab problem (your choice)

Only A1, A2 and 4 sample lessons are public. 728 of the 1,190 words belong to paid lessons.

| Option | What a free visitor sees | Themes possible | Leak scan |
|---|---|---|---|
| (a) Free words only | Words from A1, A2 and sample lessons | 6 with 40 or more words: food, travel, town, people, health, phone and letters. Eating out (39), hobbies (39) and home (33) are borderline. Business, money, technology and law disappear. | **No change.** Fresh sentences must avoid paid card phrases, and the scan catches it if they don't |
| (b) Paid words shown partly | All free words, a few paid words per page, the rest counted and locked | All 15, but 4 have no free words, so they're mostly locked | Needs a list of exactly which paid fields may be public, generated from the theme files; everything else still fails. This weakens a strict rule and needs its own tests |
| (c) Paid pages | Title, intro and a paywall | All 15, but it's no longer a free SEO feature, and locked pages are thin | Same gate as reading; add theme words to the needles |

A mix is possible: (a) for the everyday themes, and no page for the others until you decide.

### 2.2 Themes

Kept if the theme has at least 40 words, from at least 3 lessons, with no lesson above half.

| Theme (slug) | Words | Free | Paid | Lessons | What the page adds beyond the tables | Overlap check |
|---|---|---|---|---|---|---|
| food-and-cooking | 83 | 45 | 38 | 6 | Shop → store → cook → taste; partitives by food; *cuire / cuisiner* | Link the food false-friends page; don't repeat it |
| eating-out | 43 | 39 | 4 | 4 | Arrive, order, problem, pay; waiter's lines vs yours | **Closest to a1/ordering-at-a-cafe:** no dialogue, no reuse of its phrases as examples |
| home-and-housing | 58 | 33 | 25 | 4 | Room by room, then renting; *chez, à la maison* | 43% from a2/home-and-chores |
| travel-and-transport | 57 | 41 | 16 | 4 | Book, leave, delay, lose; *en / à* with transport | Link english-on and four-ways-to-leave |
| town-and-directions | 67 | 67 | 0 | 5 | Giving a route; *au / à la / à l'*; *tourner, traverser* | All A1-A2; link false-friends-around-town |
| health-and-body | 92 | 41 | 51 | 5 | Symptoms → pharmacy → doctor; *avoir mal à* | Register: everyday vs medical terms |
| people-and-feelings | 94 | 68 | 26 | 6 | Describing, then relating; agreement in pairs | a1/family and describing-people tables are regrouped, not copied |
| hobbies-and-culture | 122 | 39 | 83 | 6 | *jouer à / de, faire de*; giving a verdict on a film or book | No single lesson above a quarter |
| work-and-careers | 82 | 20 | 62 | 5 | Apply → interview → first month; job-title gender | Don't repeat b1/cover-letter phrases |
| phone-email-and-letters | 96 | 50 | 46 | 6 | By register: text, email, letter | Link formal-correspondence for layout |
| school-and-study | 45 | 19 | 26 | 3 | Stages, exams, research; *passer / réussir un examen* | 47% from one lesson: the weakest theme kept |
| business-meetings | 96 | 0 | 96 | 5 | Open, argue, negotiate, close | All paid |
| money-and-economy | 70 | 0 | 70 | 3 | Personal → company → public money | All paid |
| technology-and-media | 97 | 0 | 97 | 5 | Devices, online life, news | All paid |
| law-and-administration | 88 | 0 | 88 | 4 | A form's journey; contract and court words | All paid; no legal advice or figures |

**Dropped:**

| Theme | Reason |
|---|---|
| Environment (25) | One lesson only: it would be a copy of b1/environment |
| Holidays and celebrations (22) | One lesson only |
| Time and dates (57) | Over half from a1/days-months-dates; closed lists add nothing when regrouped |
| Clothes and shopping (45) | 71% from a1/shopping-for-clothes |
| Weather, nature, environment (42) | 60% from one lesson |
| Kitchen (33) | 70% from one lesson: merged into food-and-cooking |
| Family (66) and feelings (39) separately | Merged into people-and-feelings |

### 2.3 Page shape

1. H1, then 100 words on when you need this vocabulary.
2. **Words by situation** (3 to 5 headings, none copied from a lesson's table groups): French with article, pronunciation, English, level badge, Listen button.
3. **Gender patterns** on this page's own nouns, with the exceptions named.
4. **Word partners:** 8 to 12 collocations.
5. **In sentences:** 12 to 20 fresh examples with translations (not one per word).
6. **Mistakes to watch:** 3 to 5; where a Common mistakes page exists, link it instead.
7. **Self-check:** 6 to 8 items through lib/check-answer.ts, nothing saved (`record={false}`).
8. Links to the source lessons and one or two reading texts.

At least 400 words of prose in sections 1, 3 and 6 (the validator counts them). No situation heading takes more than half its words from one lesson table. check:repeats also compares the new sentences with lessons and reading texts.

Files: `content/vocabulary/<theme>.mdx`, read only by lib/vocabulary.ts. A page lists existing vocab ids; the words come from the lessons through lib/lessons.ts, so nothing is retyped, no new vocab id is made and /review is unchanged. Permanent ids `vocabulary-<theme>-ex001`.

### 2.4 URLs, SEO, audio

- `/vocabulary` (index with each theme's description and word count) and `/vocabulary/<theme>`, all prerendered.
- **Title:** `French {theme} vocabulary: words and gender` (hand-shortened past 45 characters; the layout adds the site name). Index: "French vocabulary by theme".
- **Meta description:** `{n} French words for {situations}, with gender, pronunciation, audio and a quick check.` At most 155 characters.
- **JSON-LD:** LearningResource + BreadcrumbList. No FAQPage.
- **Sitemap:** both routes; `lastModified` is the newest of the theme file and its source lessons.
- **Known paths:** add `vocabulary`. public/llms.txt gets a line.
- **Listen:** one button per word and per sentence, with the existing `itemChunks`. No audio files.

## 3. Batches and tests

| Batch | Contents |
|---|---|
| D0 | `gradeDictation` and its tests |
| D1 | Dictation loader, validator, pages, gate, leak and gating tests, progress |
| D2 | Sentences: A1, A2, B1 |
| D3 | Sentences: B2, C1, C2; then the menu link |
| V0 | Vocabulary loader, validator, pages, SEO (after question 1) |
| V1 | town, food, travel, people, health |
| V2 | eating out, home, hobbies, work, phone and letters |
| V3 | school, business, money, technology, law (only if question 1 allows) |

Each batch is one prompt, stops for review and is logged in docs/progress-log.md. A section stays out of the menu and sitemap until it has content.

**Every batch:** `validate:content`, `test:content`, `test:checker`, `audit:content`, `build`, `test:gating`, `test:seo`, `test:known-paths`, and the leak scan after the build (`test:reading`, `test:review`). V1 to V3 add `check:repeats`.

**Code batches (D0, D1, V0):** also the CLAUDE.md full checks.

### Review entries (docs/review-needed.md)

- `dictation-<level>-<words>`: each `also` spelling; sentences with homophones or agreement the ear can't settle; anything the device voice may mispronounce (checked by ear on Windows and one phone).
- `vocabulary-<theme>`, riskiest first: gender patterns and exceptions, "wrong" claims, collocations, register labels, pronunciation, facts.

New pages join the native-speaker list without blocking launch (question 10).

## 4. Risks

- **Homophones** are the main way a correct listener gets marked wrong. Hand selection and `also` are the only guards.
- **Device voices differ.** A clumsy voice makes dictation much harder than it makes a Listen button.
- **Search overlap:** theme pages can compete with vocabulary lessons; eating-out and town are the closest.
- **Review load:** about 400 dictation sentences to check for ambiguity, and 15 new pages.

## 5. Questions for you

1. **Paid vocabulary on free pages:** option (a) free words only, (b) partly shown, (c) paid pages, or a mix?
2. **Free dictations:** follow the text (27 free), or fewer (for example 3 per level)? Should C1 and C2 get any free one, although they have no free text?
3. **Accents:** near-miss with the exceptions in 1.4, or always wrong?
4. **Progress:** (i) nothing, (ii) this browser, or (iii) account?
5. **URLs and names:** `/dictation` and `/vocabulary`, named "Dictation" and "Vocabulary" (or "Thematic vocabulary")?
6. **Header:** both in the "More" menu, as for mistakes and dialogues?
7. **Pricing wording:** do the pricing cards mention dictation, with what words, and do existing buyers and subscribers get it (the plan assumes yes)?
8. **Paywall wording** for a paid dictation: the existing paragraph, or a sentence of its own?
9. **Theme list:** keep all 15, keep school-and-study although one lesson gives 47% of it, or cut further?
10. **Launch** before native-speaker review?
11. **Order:** dictation first or vocabulary first, and before or after the remaining mistake and dialogue batches?

## 6. Decisions (owner, Prompt 144)

These replace any proposal above that says otherwise. Record only; no code written.

1. **Vocabulary words:** free (A1 and A2) lesson words only, plus newly written words to fill out a theme. No paid-lesson words and no leak-scan exceptions (option (a) in 2.1, extended with new words).
2. **Free dictations** follow the reading texts: 27 free (A1 1-9, A2 1-9, B1 1-7, B2 1-7 as the free texts stand). None at C1 or C2.
3. **Accents:** a missing accent is a near-miss, but wrong where it changes the word (a/à, mange/mangé, and the like).
4. **Progress:** dictation progress is saved in this browser only (option (ii)).
5. **URLs and names:** /dictation and /vocabulary, named "Dictation" and "Vocabulary".
6. **Header:** both go in the More menu. No more items go in More after these.
7. **Pricing:** "Dictation from the reading texts" on the paid card and "Free dictations from A1 to B2" on the free card, shown only once dictations exist. Existing buyers and subscribers get access automatically.
8. **Paid dictation paywall sentence:** "This dictation is included in full access, with every paid lesson, reading text, dialogue and dictation from A1 to C2."
9. **Themes:** a theme stays only if newly written words make it a solid page without leaning on one lesson; otherwise it is dropped. The themes that still qualify are listed below.
10. **Launch** before native-speaker review; everything is listed in docs/review-needed.md.
11. **Order:** remaining mistake batches, then remaining dialogue batches, then dictation, then vocabulary.

### Themes that still qualify (rule 9)

Free-lesson word counts below come from A1 and A2 lesson vocab (the theme-to-lesson grouping is mine, so treat the numbers as approximate). A theme needs about 40 words for a solid page, with no lesson above half; new words fill the gap.

| Theme | Free words | Biggest lesson share | Verdict |
|---|---|---|---|
| town-and-directions | 65 | 38% | Keep |
| food-and-cooking | 70 | 46% | Keep (merge eating-out into it) |
| people-and-feelings | 94 | 28% | Keep |
| phone-email-and-letters | 62 | 32% | Keep |
| hobbies-and-culture | 58 | 38% | Keep |
| travel-and-transport | 40 | 48% | Keep, needs a few new words |
| health-and-body | 46 | 57% | Keep only with about 15 new words, so body-and-health drops below half |
| eating-out | 16 | 100% | Drop as its own page; merged into food-and-cooking |
| home-and-housing | 25 | 100% | Drop |
| work-and-careers | 25 | 80% | Drop |
| school-and-study | 19 | 100% | Drop |
| business-meetings, money-and-economy, technology-and-media, law-and-administration | 0 | n/a | Drop: no free words, and new words alone would copy the paid lessons |

**Seven themes qualify** (town, food, people, phone and letters, hobbies, travel, health). Batch V1-V3 shrink to V1 (town, food, people, phone) and V2 (hobbies, travel, health).
