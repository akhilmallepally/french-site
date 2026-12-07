# Reading section plan (compréhension écrite)

Status: step 1 (format, validation and gating) is built (Prompt 86); step 2 wrote the 15 texts for A1, A2 and B1 (Prompt 87) and step 3 the 15 for B2, C1 and C2 (Prompt 88; docs/reading-writing-log.md). Step 4 built the pages, the header menu, the links and the real-browser test (Prompt 89). Prompt 94 added texts 6 to 10 for A1, A2 and B1, all premium, and the phone-number rule (section 11). The decisions in "Fixed" and the answers in section 9 are the owner's and final.

**Fixed (owner, Prompt 85):**
- Levels A1 to C2, 5 texts per level (30 in all), 6 questions per text. Since Prompt 94, A1, A2 and B1 have 10 texts each (45 in all; `TEXTS_PER_LEVEL` in lib/reading.ts).
- Questions and their instructions are in French (simple French at A1 and A2).
- Target lengths, in words: A1 150, A2 250, B1 400, B2 550, C1 700, C2 850.
- DELF-style text types: stories, emails and messages, notices and adverts at the lower levels; articles and opinion pieces on neutral topics higher up.
- Free per text: A1 4 of 5, A2 4 of 5, B1 2 of 5, B2 2 of 5, C1 none, C2 none. That's 12 free and 18 premium. Texts 6 to 10 (Prompt 94) are all premium: 12 free and 33 premium.
- Every text is original: written new, never copied, adapted or closely paraphrased from a book, article, website or exam paper.
- No political opinions and no contested topics. Opinion pieces stay on everyday subjects.

## 1. Content format

**Recommendation: one MDX file per text in `content/reading/<level>/<slug>.mdx`**, read only through lib/lessons.ts (or a sibling, lib/reading.ts, that it shares its parser and loaders with). That way the text, the questions and the checks live together, as for lessons.

**Frontmatter:**
- `id`: permanent, `reading-<level>-<slug-words>` (for example `reading-a2-les-voisins-du-dessus`). It matches the lesson id pattern that `apply_progress` already accepts, and the `reading-` prefix can never collide with a lesson id.
- `title`: the French title.
- `description`: one short English sentence, for the listing, the locked page and SEO.
- `level`: A1 to C2.
- `order`: 1 to 5 within the level.
- `textType`: from a fixed list: `story`, `email`, `message`, `notice`, `advert`, `letter`, `article`, `opinion`, `interview`, `blog`.
- `topic`: from a fixed list of allowed topics (section 6).
- `access`: `free` or `premium`.
- `words`: the word count. The validator recomputes it with lib/word-count.ts and fails if it differs, so the listing can show it without reading the body.
- `exercises`: the 6 questions (section 2).
- Optional `vocab` with `group: "glossary"`: a few words above the level, shown under the text, as in B2 to C2 longer texts.

**The text:**
- The MDX body holds the text only, in paragraphs.
- The page numbers the paragraphs (§1, §2…), so questions and feedback can point to them.
- An optional single `<ReadingSource>` line (for example "Courriel" or "Article paru dans un journal local") gives the frame. It's labelled as invented, as C2 texts already are.

**Question ids:** `<id>-ex001` to `<id>-ex006`. `apply_progress` already requires that pattern (an exercise id must start with its lesson id), so scores save with no migration. Ids are stable once published, as for lessons.

**The progress index:** readings join lib/generated/progress-index.json with a `kind: "reading"` marker. Progress, sync and the server's id checks then treat them like lessons, while /progress can keep them out of lesson completion.

**Alternatives:**
- Readings as lessons with `type: "reading"` in content/lessons. Rejected: they'd enter the syllabus order, prev/next, prerequisites, the level counts and every lesson audit, which assume teaching lessons.
- One JSON or YAML file per text. Simpler to parse, but texts with paragraphs, italics and quotes are harder to write and review than in MDX.

## 2. Question types

**Recommendation: no new exercise type in v1.** The existing types cover the DELF-style questions:

| Question | Type | Notes |
|---|---|---|
| Choose the right answer (QCM) | `multiple-choice` | 3 or 4 options, all in French. |
| Vrai / Faux / On ne sait pas | `multiple-choice` | Options exactly `["Vrai", "Faux", "On ne sait pas"]`, in that order (a validator rule). "On ne sait pas" is used only when the text really doesn't say. |
| Relevez le mot (ou l'expression) qui… | `fill-in` | The word as it appears in the text. The checker's accent, capital and punctuation rules apply as for lessons. |
| A short fact (who, where, when, how many) | `fill-in` | A word, a name or a number; every valid form is listed. |
| Quelle phrase du texte montre que… ? | `multiple-choice` | Options are sentences quoted from the text, so no free writing needs grading. |

**Each question:**
- `prompt` in French, with the instruction: *Choisissez la bonne réponse.*, *Vrai, faux ou on ne sait pas ?*, *Relevez dans le texte le mot qui…*, *Répondez en un mot.*
- `explanation` in French: one short sentence naming the paragraph and quoting the words that decide it, for example « §2 : « Le magasin ouvre à 9 h » ».
- Two new optional fields, checked by the validator:
  - `paragraph`: the paragraph number it points to. The feedback can link back to it.
  - `evidence`: the exact words of the text that support the answer. The validator checks they appear verbatim in the body. Only an "On ne sait pas" answer may leave it out.

**A mix per text:** at least one multiple-choice, one Vrai / Faux / On ne sait pas, and one fill-in (*relevez*), so each text asks for both recognition and finding.

**Feedback and buttons in French on reading pages** (*Vérifier*, *Bonne réponse*, *Pas tout à fait*, *Question suivante*). That's a language option on the existing exercise player, not a new player (open question 1). Lessons keep their English feedback.

**Not in v1:**
- Ordering the events of a story (`reorder` is built for word chips, not sentences).
- Matching titles to paragraphs, and free-text answers (they can't be graded reliably).

## 3. Access

**Per text, not per level:** `access: free | premium` in the frontmatter decides. Two B1 and two B2 texts are free although B1 and B2 lessons are paid, and one A1 and one A2 text are premium although those lessons are free.

**The same guarantee as paid lessons and paid review cards:** premium text and questions never reach the browser or any public file without access.
- **Loading:** a premium text's body and questions are read from disk only by a loader that needs an access proof, like `loadLessonFull(LessonAccess)`. Only the server-side gate hands that proof out, after `hasActiveEntitlement` says "yes".
- **Pages:**
  - A free text is prerendered whole.
  - A premium text's page prerenders only its shell: title, level, type, word count and the description. The body sits in a request-time `<Suspense>` gate, as for gated lessons.
- **The gate's answers:**
  - signed out: the sign-in panel;
  - "no": the paywall (with the founder or yearly offer, whichever is live);
  - "unknown": "Couldn't check your access" with Retry, never the paywall and never the text;
  - "yes": the text and questions.
- **Free texts need no account,** like A1 and A2 lessons; scores stay in the browser until sign-in, then sync.
- **Tests:**
  - The build-output scan (as scripts/review-bundle.test.ts does for card text) checks that no premium text or question appears in `.next/static`, the prerendered HTML or any public file.
  - A wiring test checks that only the gate calls the premium loader.
  - test:gating adds a premium reading page: signed out, it serves the shell and no body.

**Alternative:** generate the texts into free and premium JSON files, as for review cards. That's not needed: readings render as pages, so the lesson loader's pattern fits better.

## 4. Pages

**/reading:**
- Grouped by level, A1 to C2. Each card shows the title, the type (*Courriel*, *Article*…), the word count, a "Free" badge or a lock, and the learner's best score (read in the browser, as /practice does).
- The page is static. Only the lock state streams in a slot of fixed size, so nothing moves when it arrives.

**/reading/<level>/<slug>:**
- The header: title, level, type, word count and the reading time.
- Then the text with numbered paragraphs, then the 6 questions.
- Each question's feedback has a "Voir le §N" link that jumps to the paragraph, with focus moved there; it's keyboard reachable.
- On a phone the text and questions stack, and a small "Revenir aux questions" link follows the text.
- The gate keeps the size of the content it replaces where possible: a skeleton of the text's height for signed-in learners.

**Links:**
- the home page: a "Lecture" card;
- /practice: a short "Reading" block linking to /reading;
- /progress: a "Reading" section (section 5);
- the header navigation, if the owner wants it there (open question 4).

**SEO:**
- Free texts are indexable, with the text in the HTML.
- Premium pages are indexable with the shell only: title, description, level, type, length. Their questions never appear.
- All 30 pages and /reading go in the sitemap.
- llms.txt describes the section, with no premium text and no prices.

## 5. Progress

**Saving:**
- Scores save and sync exactly like lessons: a run (best score, last run, completion at 80%) plus per-question results.
- They go through the existing stores and `apply_progress`, keyed by the reading id and its `-exNNN` question ids. No migration is needed.
- The caps hold: 356 lesson-like ids of 600, and about 4,800 exercise rows of 6,000.

**On /progress:** a "Reading" section with each level's texts done, best scores, and the next text to read. Readings don't count towards a level's lesson completion or the "Continue" line.

**Daily review: not in v1.** The texts' glossary words aren't taught words, and cards from texts would mix comprehension with vocabulary. It can be reconsidered once the texts exist.

## 6. Content checks to add

In validate:content (they fail the build):
- **Length:**
  - Word count within ±15% of the level's target (A1 128–172, A2 213–287, B1 340–460, B2 468–632, C1 595–805, C2 723–977), counted with lib/word-count.ts.
  - `words` equals the computed count.
- **Questions:** exactly 6, with ids `<id>-ex001` to `-ex006`, unique site-wide and never renamed once published (the published-ids list, as for review cards).
- **Question types and fields:**
  - Only `multiple-choice` and `fill-in`.
  - Vrai / Faux / On ne sait pas options exactly as fixed.
  - At least one of each kind (section 2).
  - `evidence` found verbatim in the body, and `paragraph` within the text.
- **Questions in French:** prompts and explanations start with one of the fixed French instructions. A simple check also rejects common English words (the, which, what, true, false…) in prompts, options and explanations.
- **Access counts:**
  - Exactly 5 texts per level, `order` 1 to 5 (since Prompt 94: 10 for A1, A2 and B1, `order` 1 to 10).
  - The free count per level is exactly A1 4, A2 4, B1 2, B2 2, C1 0, C2 0.
- **Ids:** unique, stable, with the `reading-` prefix; slugs unique within a level.

In audit:content (they warn, for a person to judge):
- **Topic:** `topic` must come from the allowed list. The validator fails on any other.
  - Proposed list: daily life, home and neighbours, food and cooking, shopping, travel and holidays, transport, city and village life, work habits, studies, hobbies and sport, nature and weather, health habits (no advice), technology in daily life, culture and leisure (cinema, books, music), festivals and traditions (non-religious framing), animals.
- **Banned topics:** a keyword list (French and English) scanned in titles, bodies and questions. Matches are reported for a person to judge, because words like *guerre* also appear in harmless phrases.
  - Elections, parties and politicians; governments and policy; religions and places of worship; wars, armies and attacks; immigration; abortion; and other divisive social issues.

## 7. Writing quality

- **Level-appropriate language:**
  - A coverage report (an extension of check:words) lists every word in a text that isn't in a vocab entry of the course up to that level, the cognate list, or the text's own glossary.
  - Target: at most about 3% such words at A1 and A2, which then go in the glossary or out of the text.
  - check:structures runs with the text placed at the end of its level, so B1 and B2 texts use only grammar taught by then.
  - C1 and C2 are checked by hand against their writing rules.
- **Every answer supported by the text:**
  - Mechanically: `evidence` must appear verbatim in the body.
  - The writer's self-check for each question: is the answer in the text? Could a careful reader defend a distractor? Is "On ne sait pas" truly not inferable?
  - The CLAUDE.md distractor and accepted-answer rules apply.
- **Originality:** each text is written new, and the writing log records that.
  - A similarity check against the course's own texts (shared 8-word runs with lessons and other readings) catches self-repeats.
  - Copying from outside sources can't be checked by a script. The rule is to write from a blank page on an invented situation, never from a source.
- **Native-speaker review:**
  - B1 to C2 texts join the parked review list: their bundles go to docs/review/, and docs/review-needed.md gets every point a fluent speaker should confirm.
  - A short reviewer brief gets a "Reading" section. A1 and A2 are checked by the same rules but not sent for review unless the owner asks (open question 5).

## 7b. Writing conventions (proposed, for CLAUDE.md in rollout step 1)

- **Text types by level:**
  - A1 and A2: messages, emails, notices, adverts, short stories, a blog post.
  - B1: emails, stories, a short article, an interview.
  - B2 to C2: articles, opinion pieces on everyday topics, letters, interviews, a longer narrative.
- **Invented and neutral:** invented names, places and organizations, labelled as invented. No real people, brands or figures presented as fact. Facts that could date (prices, laws, statistics) are avoided.
- **Opinion pieces** argue about everyday choices (car or bike in town, remote work habits, eating out), give both sides, and don't take a political stance.
- **No English translation** of the text on the page (it's comprehension practice); glossary words have an English gloss.

## 8. Rollout (one prompt each)

1. **Format, validation and gating:**
   - lib/reading.ts (parse and load, the access proof), the frontmatter and question checks from section 6, and the progress-index entries with `kind: "reading"`.
   - The gate, with test fixtures only (one free, one premium; no real content), and the build-output scan.
   - The writing conventions in CLAUDE.md.
2. **Texts A1 to B1** (15 texts, 90 questions). The quality checks from section 7, and the writing log.
3. **Texts B2 to C2** (15 texts, 90 questions). The same checks, plus the review bundles and reviewer-brief section for B1 to C2.
4. **Pages and integration:**
   - /reading, the text pages, and the French feedback mode of the player.
   - The home, /practice and /progress links and the /progress section.
   - Sitemap and llms.txt; test:gating additions; and a real-browser test: a free text read and scored, a premium text locked when signed out, and the score on /progress after a refresh.

## 9. The owner's answers (Prompt 86)

1. **Language on reading pages:** buttons, instructions and feedback are in simple French (*Vérifier*, *Bonne réponse !*). Sign-in, paywall and payment screens stay in English, as elsewhere on the site.
2. **Which texts are free:** the first ones in each level, by order: A1 1–4, A2 1–4, B1 1–2, B2 1–2. Everything else is premium, including all of C1 and C2.
3. **Glossary:** under each text, at most 8 words above the level, each a French word with its English meaning.
4. **Header link:** "Reading" gets a link in the site header. The header already wraps on phones, so step 4 also redesigns it for small screens (for example a menu button), keeping every link reachable by keyboard and screen reader. The section's display name lives in one constant, `READING_SECTION_NAME` in lib/reading-name.ts, so it can be renamed in one place.
5. **Native-speaker review:** A1 and A2 texts join the review list too, without blocking launch.

## 10. Step 1 as built (Prompt 86)

- **Format and loader:**
  - lib/reading.ts reads `content/reading/<level>/<slug>.mdx`. It holds the fixed rules: targets, free counts, question types, instructions, topics and text types.
  - `listReadings()` and `getReadingMeta()` return metadata only.
  - `loadReadingFull(access)` returns paragraphs, questions and glossary, and only with a `ReadingAccess`.
  - The frontmatter is the one in section 1, with the glossary as `glossary` (`id`, `fr`, `en`, optional `pron`).
  - Question ids are `<id>-ex001` to `-ex006`; glossary ids are `<id>-g001` onwards.
- **Validation** (scripts/validate-reading.ts, run by validate:content):
  - **Format:** folders, frontmatter, and a body of paragraphs only.
  - **Ids:**
    - reading ids, question ids and glossary ids unique, never a lesson's;
    - published ids never disappear (lib/generated/reading-published-ids.json, `npm run build:reading-ids`);
    - every id is published.
  - **Length:** `words` equals the count (lib/word-count.ts), within ±15% of the level's target.
  - **Questions:** exactly 6, multiple-choice or fill-in, at least one Vrai / Faux / On ne sait pas, one other multiple-choice and one fill-in. Vrai / Faux options exactly as fixed.
  - **French:** the prompts start with a fixed French instruction, explanations name the paragraph (« §N : … ») or say "Le texte ne dit pas…", and an English-word check runs.
  - **Evidence:** found word for word in its paragraph; none for an "On ne sait pas" answer.
  - **Glossary:** at most 8 words.
  - **Access:** by order.
  - **Topics:** from the allowed list, and a banned-topic word list (politics, religion, elections, wars, divisive social issues) in French and English. Any match fails; rephrase.
- **The in-between state:**
  - `EXPECTED_READING_TOTALS` (scripts/validate-content.ts) is 0 texts and 0 questions now. Step 2 sets 15 and 90, step 3 sets 30 and 180.
  - `COMPLETE_READING_LEVELS` lists the levels that must have all 5 texts: none now; A1, A2 and B1 after step 2; all after step 3.
  - Until a level is listed it may have fewer than 5 texts, never more, and each text's access must already match its order.
- **Progress:**
  - Readings join lib/generated/progress-index.json after the lessons, with `kind: "reading"`. A separate `readingTotals` leaves the lesson totals unchanged.
  - The progress action's id checks (lib/progress-validate.ts) therefore accept a reading's run and question results with no other change. Unknown readings and questions of another text are rejected.
  - Readings count against the per-user caps in validate:content.
- **Gating:**
  - lib/reading-gate.ts decides per text and is the only module that creates a `ReadingAccess`: free texts at once, without reading the session; premium texts by signed out, no, unknown or yes.
  - lib/reading-access.ts (server-only) runs it with `getCurrentUser()` and `hasActiveEntitlement`. Only it calls `loadReadingFull`.
- **The proof:**
  - scripts/reading-imports.test.ts: no client module reaches lib/reading.ts, the gate or the access check; only lib/reading.ts names content/reading; only lib/reading-access.ts loads full texts; only lib/reading-gate.ts creates the proof.
  - scripts/reading-bundle.test.ts scans .next/static, public/ and every prerendered page for each premium text's sentences, prompts and glossary words (glossary words that are already free lesson vocabulary are public). It covers both the site's premium texts (none yet) and the premium fixture, and its detector is tested on a planted leak. It skips public/conjugation, which holds public verb tables by the owner's decision (docs/plans/conjugation.md) and is kept to that format by scripts/conjugation-format.ts.
- **Tests:** `npm run test:reading` (scripts/reading.test.ts, reading-imports.test.ts, reading-bundle.test.ts), also run by test:content. They use two fixtures in scripts/fixtures/reading (one free, one premium); no real texts are in content/.

## 11. Texts 6 to 10 for A1, A2 and B1 (Prompt 94)

- **Counts:** `TEXTS_PER_LEVEL` (lib/reading.ts) is A1, A2 and B1 10, B2, C1 and C2 5; `order` runs from 1 to that number. `EXPECTED_READING_TOTALS` is 45 texts and 270 questions, and every level is complete.
- **Access:** unchanged rule: the first texts by order are free (A1 1–4, A2 1–4, B1 1–2, B2 1–2) and every other text is premium, so texts 6 to 10 are premium.
- **Phone numbers:** a reading text may only use a French phone number from the ranges France's regulator keeps for fiction: Arcep decision 2018-0881 as modified (national numbering plan, version of 1 January 2026), "Numéros pour oeuvres audiovisuelles", the numbers starting 01 99 00, 02 61 91, 03 53 01, 04 65 71, 05 36 49 and 06 39 98 (then 4 digits), which Arcep never assigns. validate:content finds French numbers (0X XX XX XX XX with spaces, dots, hyphens or none, and +33 or 0033 forms) in the title, description, text, questions, evidence and glossary, and rejects any other number. Four texts were changed to fit (ids unchanged): *La fête de la rue des Lilas*, *Les cours de cuisine de Margot*, *Peux-tu garder Pacha ?* and *Travaux dans l'immeuble*, plus the two test fixtures.
- **The texts:** docs/reading-writing-log.md, "Texts 6 to 10".

## 12. Texts 6 to 10 for B2, C1 and C2 (Prompt 95)

- **Counts:** `TEXTS_PER_LEVEL` is 10 at every level; `EXPECTED_READING_TOTALS` is 60 texts and 360 questions, and every level is complete.
- **Access:** unchanged: A1 1–4, A2 1–4, B1 1–2 and B2 1–2 are free, everything else is premium (so every text 6 to 10, and all of C1 and C2).
- **Pricing card:** "All 60 reading texts" and "220+ lessons from B1 to C2" are checked by validate:content against the real counts (lib/plan-features.ts).
- **The texts:** docs/reading-writing-log.md, "Texts 6 to 10: B2, C1 and C2".

## 13. Five free texts each for A1 and A2 (Prompt 122)

- **Counts:** `TEXTS_PER_LEVEL` is A1 15, A2 15 and 10 at every other level; `EXPECTED_READING_TOTALS` is 70 texts and 420 questions, and every level is complete.
- **Access and order:** the new texts are free and sit right after the first four free texts, so A1 and A2 are free 1–9 and premium 10–15 (the premium texts moved from orders 5–10 to 10–15; every id is unchanged, and progress is stored by id). B1 and B2 are unchanged (free 1–2).
- **Length:** the new free texts target 250 words ±15% (213 to 287) at both levels (`targetWords` in lib/reading.ts); every other text keeps its level's target.
- **Pricing card:** "Free reading texts from A1 to B2" on the Introductory card; "All 70 reading texts" on the paid card, which validate:content requires to equal the real count.
- **The texts:** docs/reading-writing-log.md, "Free texts 5 to 9: A1 and A2".

## 14. Five free texts each for B1 and B2 (Prompt 126)

- **Counts:** `TEXTS_PER_LEVEL` is 15 from A1 to B2 and 10 at C1 and C2; `EXPECTED_READING_TOTALS` is 80 texts and 480 questions, and every level is complete.
- **Access and order:** the new texts are free and sit right after the first two free texts, so B1 and B2 are free 1–7 and premium 8–15 (the premium texts moved from orders 3–10 to 8–15; every id is unchanged, and progress is stored by id).
- **Length:** the new free texts target 250 words ±15% (213 to 287), like the A1 and A2 ones (`targetWords` in lib/reading.ts); every other text keeps its level's target.
- **Pricing card:** "All 80 reading texts" on the paid card (validate:content requires it to equal the real count).
- **The texts:** docs/reading-writing-log.md, "Free texts 3 to 7: B1 and B2".

## 15. Five premium texts each for A1, A2 and B1 (Prompt 128)

- **Counts:** `TEXTS_PER_LEVEL` is 20 at A1, A2 and B1, 15 at B2 and 10 at C1 and C2; `EXPECTED_READING_TOTALS` is 95 texts and 570 questions, and every level is complete.
- **Access and order:** the new texts are premium and sit at the end of each level (orders 16 to 20). Free texts are unchanged (A1 and A2 1–9, B1 1–7), every published id is unchanged, and the premium ranges are now A1 and A2 10–20, B1 8–20.
- **Length:** each new text keeps its level's original target (A1 150, A2 250, B1 400, ±15%); only the free texts added after the first ones target 250.
- **Pricing card:** "All 95 reading texts" on the paid card (validate:content requires it to equal the real count).
- **The texts:** docs/reading-writing-log.md, "Premium texts 16 to 20: A1, A2 and B1".

## 16. Five premium texts each for B2, C1 and C2 (Prompt 129)

- **Counts:** `TEXTS_PER_LEVEL` is 20 from A1 to B2 and 15 at C1 and C2; `EXPECTED_READING_TOTALS` is 110 texts and 660 questions, and every level is complete.
- **Access and order:** the new texts are premium and sit at the end of each level (B2 orders 16 to 20; C1 and C2, which have no free texts, orders 11 to 15). Free texts are unchanged (A1 and A2 1–9, B1 and B2 1–7), every published id is unchanged, and the premium ranges are now A1 and A2 10–20, B1 and B2 8–20, all of C1 and C2.
- **Length:** each new text keeps its level's original target (B2 550, C1 700, C2 850, ±15%).
- **Pricing card:** "All 110 reading texts" on the paid card (validate:content requires it to equal the real count).
- **The texts:** docs/reading-writing-log.md, "Premium texts: B2 16 to 20, C1 and C2 11 to 15".
