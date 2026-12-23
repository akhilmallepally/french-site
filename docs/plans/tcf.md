# TCF speaking section: plan (Prompt 156)

Status: approved with the decisions in section 11 (Prompt 157). Batches 1 and 2 are built (Prompt 158): the free Tâche 2 housing topic and its pages, hidden behind `TCF_LAUNCHED` (lib/tcf.ts). Nothing links to them from outside the section. Batch 3 (Prompt 160) added the Tâche 2 simulator and the free run; batch 4 (Prompt 163) added the free Tâche 3 topic, its pages and simulator. Prompt 159 moved the pages under /tcf/speaking. Batch 5a (Prompt 165) added the first 60 paid Tâche 2 phrases, with the preview, paywall and sign-in panel. Batch 5b (Prompt 167) added 55 more (ids -073 to -127, content/tcf/t2-theme-phrases.mdx): 115 paid in all. Batch 6 (Prompt 169) added 14 paid Tâche 2 templates (ids -002 to -015, content/tcf/t2-paid-templates.mdx) and 5 paid model dialogues (-002 to -006, content/tcf/t2-paid-dialogues.mdx), with previews and paywalls on their pages. Batch 7a (Prompt 171) added 17 paid Tâche 2 scenarios (ids -002 to -018, content/tcf/t2-paid-scenarios.mdx) with 70 warm-up items (content/tcf/t2-paid-warmups.mdx); the simulator lists their English titles as locked for a visitor without access and gives a visitor with access a picker with a Random button.

Sources: docs/sources/tcf-tache2.html and docs/sources/tcf-tache3.html (untracked). They are a list of what to cover, not text to paste.

## Decisions already made (owner)

1. **Access.** The TCF section is part of the existing paid access (lifetime and yearly). No new product or price. Existing buyers get it through has_access.
2. **Free.** The /tcf overview (format, what's inside, price) and one complete topic, housing: Tâche 2 "flat to rent", Tâche 3 "big city or smaller town". For each, its phrasebook entries, one template, one model dialogue and a full simulator run work fully.
3. **Paid.** Everything else, previewed like B1 to C2 lessons and gated like paid dialogues so the leak scan covers it. Previews: phrasebook, the first few entries; templates, the first template; model dialogues, the first 4 lines with the fade; simulator, a description only (timer, prompts and checklist locked); 20-day plan, the first few days.
4. **Header.** "TCF ▾" in the main row, with Overview, "Tâche 2: Asking for information" and "Tâche 3: Giving your opinion". On mobile, a TCF group in the existing menu.

## 1. Format facts

Speaking test (expression orale) of the TCF tout public and TCF Canada: 12 minutes.

| Task | Time | What the candidate does |
|---|---|---|
| Tâche 1 | 2 min | Guided interview |
| Tâche 2 | 5 min 30, of which 2 min preparation | Asks questions to get information in an everyday situation (3 min 30 of exchange) |
| Tâche 3 | 4 min 30, no preparation | Gives and defends an opinion |

TCF IRN differs and is out of scope. Tâche 1 has no tools; the overview only describes it.

**Format source:** France Éducation international, TCF tout public page, https://www.france-education-international.fr/test/tcf-tout-public, checked 20 December 2026. Speaking test 12 minutes; Tâche 1 2 minutes, no preparation; Tâche 2 5 minutes 30 including 2 minutes of preparation; Tâche 3 4 minutes 30, no preparation. (Recorded in Prompt 182 from the owner's check; every timing the site shows was compared with it, see docs/progress-log.md.)

## 2. What we keep and drop

**Keep, rewritten in our style:** phrasebook (Tâche 2: 127 entries; Tâche 3: 94), templates (15 and 4), model dialogues (Tâche 2: 6; Tâche 3: none in the source, so 12 are written new, one per prompt), scenarios and prompts (36 and 12, each Tâche 3 prompt with one follow-up), timer and simulator, self-rating checklists (8 and 6 items), one combined 20-day plan (the source has two).

**Drop:** the AI feedback button, dictation, anything using window.claude, the source design (section 12), JSON backup and import, "Add custom phrase".

**Flashcards (active recall) are dropped.** The good ones among the 18 "fix the error" cards become warm-up items in the simulator (decision 2).

**Also drop:** score claims ("14/20 = C1", "C1 target: 10 to 12 questions" presented as a rule) and "exam ready". We can't back them. Counts of questions stay as our own practice advice.

**Content rules:** British spelling with -ize, no em dashes, English teaching text, translated French, stable ids (tcf-t2-phrase-001 and so on), no legal or official figures in scenarios, invented names.

## 3. French check of the source files

Every phrase, fix card, template and its options, dialogue line, scenario, prompt, follow-up, checklist item and plan day was read. This is my check, not a native speaker's. Since everything is rewritten, these are things **not to carry over**.

### Tâche 3: errors

| Where | Source text | Correction |
|---|---|---|
| t3_g13 example | « Il aurait été souhaitable que l'on anticipe ces impacts plus tôt. » | « … que l'on **ait anticipé** … » |
| t3_oc7 fields | level: 'Conditionnel', tone: 'C1' | level: 'C1', tone: 'Conditionnel' (swapped) |
| Template 1, neutral | « on parle beaucoup de » + « le télétravail au quotidien » | « beaucoup **du** télétravail » |
| Template 2, formal | « l'exemple de » + « initiatives locales concrètes » | « l'exemple **d'**initiatives » |
| Template 3, formal | « Bien que l'argument de la rapidité soit recevable, **elle** comporterait des limites » | « elle » has no antecedent: « cette solution comporterait des limites » |
| Template 3 example | « elle permettrait de répondre à un besoin réel si l'on **fixe** un cadre clair » | « si l'on **fixait** un cadre clair » (or « elle permettra … si l'on fixe ») |
| t3_g7 example | « Tout en gagnant du temps, il faut préserver le contact humain. » | The gérondif has no matching subject: « Tout en gagnant du temps, **nous devons** préserver le contact humain. » |
| t3_en3 example | « ce n'est qu'un palliatif sans repenser notre consommation » | « … un palliatif **si nous ne repensons pas** notre consommation » |
| t3_vi5 English | "urban / regional planning" | "regional planning" (urban planning is *l'urbanisme*) |
| t3_g10 English | "That would allow to..." | "That would make it possible to..." |
| t3_cs12 tip | *Cela engendre*, *il en résulte que* as a "swap for on peut" | They express consequence; they don't replace *on peut* |

### Tâche 2: errors

| Where | Source text | Correction |
|---|---|---|
| Template 4, formal | « Est-ce que » + « l'assurance » + « est **compris** dans le forfait » | « est **comprise** » |
| Template 1, informal | « comment ça se passe pour {l'inscription / les horaires} de {ce séjour, cet appart} » | Several combinations don't make sense (*l'inscription de cet appart*): pair each option with its own noun |
| Phrase OUV 1 | « Bonjour Madame, Monsieur. » (on the phone) | « Bonjour Madame. » or « Bonjour Monsieur. » (*Madame, Monsieur* opens a letter) |
| Scenario "Bénévolat" | title « Un(e) ami(e) », text « Votre amie fait du bénévolat » | « Votre ami(e) » |
| "Cours de langue" dialogue | asks for a discount « pour deux trimestres », answer gives 10 % « pour une inscription à l'année » | Make the question and answer match (« à l'année ») |

### Tâche 2: rules stated too strongly

| Source text | Better |
|---|---|
| "Never « si je serais »" / "Never a conditional after si" (also template 2 itself has « s'il serait envisageable ») | No conditional after *si* **meaning "if"**. In an indirect question, *je me demande s'il serait possible* is correct. |
| « J'ai su que tu fais du yoga » marked as wrong | *J'ai su que* is correct ("I found out"). *On m'a dit que* is just more usual here. |
| « Quand est-ce que ça commence, les cours ? » given as an error | Correct spoken French; only less formal than *Quand les cours commencent-ils ?* |
| *au niveau de*, *suite à*, *revenir vers vous* as errors | Register or style choices; label them, don't mark them wrong. |
| « J'aimerais savoir dans quelle mesure il serait possible de faire un essai » as an error | Wordy rather than wrong. |

### Flagged for native review (uncertain)

- « …à condition que vous soyez prévenu 48 heures avant ? » (agreement depends on who *vous* is).
- « Le cas échéant, serait-il possible de reporter la date ? » with no earlier condition.
- « Je peux payer en deux fois, à condition de régler le premier versement dès l'inscription ? » (the caller proposing the school's condition sounds odd).
- « avoir deux poids, deux mesures » (more usual: « il y a deux poids, deux mesures »).
- « Sous un angle différent » (more idiomatic: « Vu sous un autre angle »).
- « soulève de nombreux débats » (« suscite » is probably better).
- « Restreindre la voiture en centre-ville » (« restreindre la place de la voiture »).
- « La formation continue favorise la montée en compétences en s'adaptant aux mutations du marché » (unclear who adapts).
- « Tout en valorisant le patrimoine culturel, il convient de soutenir… » (impersonal verb after a gérondif).
- « Certains hésiteraient tant que… » (« hésitent tant que » is probably meant).
- « La vie en grande ville vs dans une commune plus petite » (« ou », not « vs »).
- imperfect subjunctive offered after « J'aurais aimé que » with no "literary" label.

## 4. Overlap with our lessons and dialogues

The section links to lessons and dialogues and doesn't re-teach them. TCF pages show a short "Lessons behind this" list, as dialogue pages do (lesson ids, never hard-coded URLs).

| TCF material | Overlaps with | How we link |
|---|---|---|
| Question forms, indirect questions | a1-yes-no-questions, a1-question-words (free), b2-reported-questions-orders | Tâche 2 phrasebook and templates |
| Register, vous and tu | b2-registers, c1-register-shifting | Tâche 2 overview |
| Hedging, correcting yourself | c1-spoken-discourse-markers | Self-repair and reaction entries |
| Opinions and argument | b1-expressing-opinions, b2-nuancing-opinions, b2-debating, b2-argumentative-essay | Tâche 3 overview |
| Concession, connectors | c1-concession-and-hypothesis, c1-advanced-connectors | Tâche 3 templates |
| Speaking in public, debate, exposé | c1-public-speaking, c1-formal-debate, c1-exam-oral-presentation | "Go further". The exposé lesson starts from a document and is DALF-style, so the page says it isn't the TCF format |
| Housing | b1-housing-and-renting; dialogue would-you-do-the-washing-up (B1, free) | Free topic |

- No C1 lesson or dialogue text is copied. Phrases already taught get our own examples.
- CLAUDE.md says C1 lessons name no exam timings or formats, and C2 has no exam practice. The TCF section is separate from lessons, but the exception should be written down (done: CLAUDE.md, TCF section).

## 5. Pages, simulator, saving

### URLs

| URL | Content |
|---|---|
| /tcf | Temporary redirect (307) to /tcf/speaking once launched. It becomes a hub when a writing section exists |
| /tcf/speaking | Format, what's inside, what's free, price |
| /tcf/speaking/tache-2 | Task explained, cards for the tools |
| /tcf/speaking/tache-2/phrasebook | Phrases by category |
| /tcf/speaking/tache-2/templates | Sentence frames with choices |
| /tcf/speaking/tache-2/dialogues and /[slug] | List, then one model dialogue per page |
| /tcf/speaking/tache-2/simulator | Scenarios, timer, checklist |
| /tcf/speaking/plan | One 20-day plan for both tasks |
| /tcf/speaking/tache-3 (same four sub-pages) | Model answers live under /dialogues too: a short examiner and candidate exchange built round one monologue and one follow-up |

Where the rest of this plan says /tcf for the overview page, read /tcf/speaking.

### Code shape

- Content in content/tcf/ (MDX frontmatter), read only through lib/tcf.ts. Each item has `access: free | premium`.
- lib/tcf-gate.ts (pure, tested) and lib/tcf-access.ts (server only), copied from the dialogue gate: same states (granted, signed out, unpaid, unknown), same `hasActiveEntitlement(userId, "lessons")`.
- Paid bodies load on the server inside `<Suspense>` after the check. Client components receive content only as props and never import content.
- New paths go in lib/known-paths.ts (real 404s), the sitemap and content dates. scripts/validate-content.ts gains a TCF check (ids, access, counts).
- The header link and pricing bullet appear only once content exists, as with dialogues.

### Simulator

- A client component, tcf-simulator (built in batch 3: components/tcf/simulator.tsx and timer.tsx, clock in lib/tcf-timer.ts). The checklist is its own content kind, `checklist`. Tâche 2: 2:00 preparation then 3:30 exchange. Tâche 3: 4:30 straight, with optional markers (opening, arguments, conclusion) as our advice, not an exam rule.
- It shows the scenario, the points to ask about (tap to tick), question and follow-up counters (Tâche 2), a "follow-up question" button (Tâche 3), then the checklist rated 0, 1 or 2.
- **lib/speech-player.ts:** the examiner's opening and follow-ups are read aloud through the existing Listen button and Slow switch. Leaving the page stops the voice. With no French voice, the buttons don't appear.
- **Answer checker:** it can only grade fixed answers, so it **cannot grade a spoken run**. It is used only for an optional warm-up of 4 to 6 keyed items per scenario (form the question with a pinned cue, fix the error), run through the existing exercise player (`record={false}`, lib/check-answer.ts). The run itself is self-rated.
- No microphone, recording, transcript or AI feedback.

### Progress

Browser only, one localStorage key (fp-tcf-v1): run history (date, scenario id, checklist score, counters), ticked plan days, last scenario. No server action, no sync, no SQL. The page says progress stays on this device and is lost if browser data is cleared.

## 6. Free and preview, page by page

Each tool page shows, for a visitor without access: the free housing block first, then the preview of the paid rest, then the sign-in panel or paywall. With access, the whole page.

| Page | Free housing content | Preview of paid content |
|---|---|---|
| /tcf/speaking | Whole page | none |
| /tcf/speaking/tache-2, /tcf/speaking/tache-3 | Whole page (task and tool cards) | none |
| Tâche 2 phrasebook | Flat-renting entries: rent and charges, deposit and notice, furnished or not and lease, the flat and the area, inventory and flat-share; plus the openers, question forms, follow-ups and closing the free dialogue uses (about 12 in all) | First 6 entries |
| Tâche 2 templates | One frame for renting (documents and conditions), vous and tu | First template |
| Tâche 2 dialogue | "Flat to rent", whole, with Listen | Others: first 4 lines with the fade |
| Tâche 2 simulator | Full run on "flat to rent": timer, prompt, points, warm-up, checklist, saving | Description only |
| Tâche 3 phrasebook | City and town entries: transport, traffic, housing pressure, quality of life, planning; plus the opening, concession, example and conclusion moves the model uses (about 12) | First 6 entries |
| Tâche 3 templates | One concession frame for city or town | First template |
| Tâche 3 dialogue | "Big city or smaller town", whole, with the follow-up (**new writing**: the source has no model) | Others: first 4 lines with the fade |
| Tâche 3 simulator | Full run on the same topic | Description only |
| 20-day plan (/tcf/speaking/plan) | none | First 3 days |

- The free template is placed first, so "the first template" preview and the free one are the same item.
- Scenario titles are public in lists; scenario text, points, follow-ups and warm-ups of paid ones are not.

### Proving no paid text leaks

1. **scripts/tcf-bundle.test.ts** (in test:content): builds needles from every `premium` item outside the preview (phrases and translations, template frames and options, lines 5 onwards, scenarios, follow-ups, checklist, plan days from day 4) and runs `findLeaks` (scripts/leak-scan.ts) over .next/static, the prerendered files under .next/server/app and public/.
2. **test:gating** gains every /tcf URL, signed out: HTML, RSC and each prefetch and segment variant on a fresh server, checking the preview and free content are there and no paid needle is. Unknown /tcf paths are 404s with no paid text.
3. **lib/tcf-gate.test.ts** covers unpaid, unknown and malformed access; only a clear "yes" returns paid content.
4. Sitemap, page metadata and structured data use titles and public descriptions only.
5. A deliberate leak (one paid line put in a public component) must make the test fail, once, then is removed.
6. Manual, once: a signed-in account without access sees previews only; a buyer sees everything.

**Risk:** short phrases (*par ailleurs*, *charges comprises*) also appear in lessons and dialogues. The scan treats short entries as a list, like reading glossaries. In the other direction, free TCF text must not repeat a paid vocabulary card (this broke a check in dialogue batch 3).

## 7. Header

Header links point to /tcf/speaking, not to the redirect.

**Desktop (md and up), approved order:** Lessons, Reading, Conjugation, **TCF ▾**, Pricing, More ▾, account. The existing "More" dropdown becomes a shared component used twice, so both behave the same (click, Esc, click outside, current page marked).

**Width:** by my rough estimate, today's signed-out row uses about 650 of the 720 px at 768 px wide, and TCF needs about 70. That is right at the limit. It must be measured at 768 px, signed in and out. If it doesn't fit: first tighten the gaps from 24 to 16 px between md and lg (and show the account email only from lg). No link moves unless that still fails.

**Mobile:** the menu gains a "TCF" heading with the four links, after Conjugation, matching the desktop order. The Pricing button and menu button don't change. The panel gets about four rows taller, so check it on a short phone and let it scroll if needed.

Also update scripts/dialogue-offer.test.ts (it renders the menu). /tcf is also linked from the home page and the C1 level page, not from the footer.

## 8. Pricing page

Paid card, after the dialogues bullet in lib/plan-features.ts:

> **TCF speaking prep for Tâches 2 and 3: phrases, model answers and a timed simulator**

Free card: **A free TCF topic: housing**. Both show only once the section launches. No numbers, so checkPlanClaims needs no new rule.

## 9. No official look

- Wording is "Prepare for the TCF". Never "official", "certified", "guaranteed" or a promised score.
- No France Éducation international logo, colours or endorsement; no copied sample paper.
- Line on /tcf: "French Properly is an independent site. It isn't affiliated with or endorsed by France Éducation international, which runs the TCF."
- Page titles name "TCF Canada and TCF tout public".

## 10. Batches

One batch at a time, 30 minutes at most each. A batch that won't fit is split, not rushed. Every batch adds a progress-log entry, commits nothing, and puts new French in docs/review-needed.md.

| Batch | Work | Checks |
|---|---|---|
| 1 (done) | CLAUDE.md TCF conventions; lib/tcf.ts, gate and its test, validator | content checks, test:content |
| 2 (done) | Free Tâche 2 topic (phrases, template, dialogue) and its pages, /tcf overview, the hidden-until-launch switch; leak scan; published-ids file | content checks, test:content, test:gating |
| 3 (done) | Simulator for Tâche 2 (timer, warm-up, checklist, local saving) and the free run | content checks, test:content, test:checker; browser check |
| 4 (done) | Free Tâche 3 topic (first model), its pages and simulator variant. Then the free housing topic goes to the native reviewer | content checks, test:content, test:gating |
| 5a, 5b (done) | Paid Tâche 2 phrasebook (115 entries) | content checks, test:content, leak scan |
| 6 (done) | Paid Tâche 2 templates (14) and model dialogues (5) | same |
| 7a (done) | First 17 paid Tâche 2 scenarios with 70 warm-up items, picker and locked title list in the simulator | same |
| 7b (done) | The other 18 paid Tâche 2 scenarios (35 in all) with 90 more warm-up items (160 in all) | same |
| 8a (done) | Paid Tâche 3 phrasebook (71 entries) and templates (6) | same |
| 8b | Paid Tâche 3 prompts, with warm-ups | same (done in Prompt 177; no T3 warm-ups requested or written) |
| 8c (done) | The last 5 paid Tâche 3 prompts, each with a follow-up and a model answer (Prompt 179; 11 paid in all) | same |
| 8d, 8e | Not needed: the 8b and 8c prompts cover every paid Tâche 3 model (the combined 20-day plan is 8f) | n/a |
| 8f (done) | The combined 20-day plan at /tcf/speaking/plan, without the dropped features (decision 3; Prompt 181) | same |
| 9 (done, Prompts 182 and 183) | Header and mobile menu entries (lg breakpoint when launched), pricing bullets, home strip below the grid, C1 level page line, hub plan cards, format record, privacy sentence on the privacy page (all behind TCF_LAUNCHED in lib/tcf-launch.ts). C1 lesson links dropped (Prompt 183): the line would sit in the paid part, paying users have the header dropdown, and the C1 level page link covers free visitors. The privacy page "Last updated" date is changed at launch | content checks, test:content, test:tcf-gating |
| 10 (done, Prompt 184) | Clean build and 404 check, full checks, deliberate-leak test (both leaks caught), French and English read-through (report only, no fixes), page weight, launch checklist (§13). Open: one intermittent hidden-state HTML difference in test:tcf-gating (see progress log) | full checks (gating ran 12 to 29 minutes) Prompt 185: the previous-commit comparison moved out of test:tcf-gating into test:tcf-gating-2, which compares the visible text (Chromium, after the page has settled) and the RSC data of 21 pages, not raw HTML; streaming placeholders no longer fail it. |

The section stays hidden until it's complete: until launch, /tcf pages answer 404 on the live site and nothing links to them. Launch waits for the native speaker's review.

## 11. Decisions (owner, Prompt 157)

1. **Free phrasebook:** about 12 entries per task, housing plus the general phrases the free models use.
2. **Flashcards:** dropped. The "fix the error" cards are kept as warm-up items in the simulator.
3. **Plan:** one combined 20-day plan for Tâche 2 and Tâche 3, at /tcf/speaking/plan (Prompt 159).
4. **Tâche 3 models:** 12, one per prompt, written in batches.
5. **Labels:** phrases and templates carry B2, C1 or C2.
6. **Previews:** 6 phrasebook entries, 3 plan days. Paid scenario titles are public; their content is not.
7. **Pricing:** paid card bullet "TCF speaking prep for Tâches 2 and 3: phrases, model answers and a timed simulator"; free card bullet "A free TCF topic: housing". Both shown only once the section launches.
8. **Paywall and sign-in wording:** heading "Unlock the full TCF preparation", summary "TCF preparation is included in full access, with every paid lesson, reading text and dialogue.", sign-in heading "Sign in with Google to continue your TCF preparation".
9. **Header:** Lessons, Reading, Conjugation, TCF ▾, Pricing, More ▾, account. Also link /tcf from the home page and the C1 level page. Not the footer.
10. **Independence line:** "French Properly is an independent site. It isn't affiliated with or endorsed by France Éducation international, which runs the TCF." Page titles name "TCF Canada and TCF tout public".
11. **CLAUDE.md:** TCF conventions added, with the exam-practice exception. C1 lesson links dropped (Prompt 183): the line would sit in the paid part, paying users have the header dropdown, and the C1 level page link covers free visitors.
12. **Privacy:** draft a privacy-page line about TCF progress saved in the browser, in batch 9, for the owner's approval.
13. **Launch:** the whole section stays hidden until it's complete, then launches all at once.
14. **Review:** a native speaker reviews the TCF French before launch, starting with the free housing topic. Launch waits for that review.

## 12. Design

Every TCF page uses the site's layout, fonts, colour tokens and components. Nothing from the source design: no Tailwind CDN, Google Fonts links, dark sidebar, bottom tab bar, dark-mode toggle, JSON backup or "Add custom phrase".

| Page | Reuses | New, and how it matches |
|---|---|---|
| /tcf | Lesson-page column and serif headings; pricing price components (getSharedOffer, so no typed price); card style from lists | Format table in the existing prose style |
| /tcf/tache-2, /tache-3 | Breadcrumb, header block, rounded-2xl bordered cards (as in the dialogue list), Free badge | A small tool-card list built from the same classes |
| Phrasebook | VocabTable look and ListenButton, SlowSwitch, fade, PaywallPanel, SignInPanel | Category filter using the existing pill buttons; a phrase row only if VocabTable can't show example and note |
| Templates | Card style, ListenButton, pills | tcf-template: the frame in font-serif, choices as pills with the accent colour when selected. Fixed choices only, no editable slots |
| Dialogue list | Dialogue list cards | none |
| Model dialogue | DialogueScript (Listen, play all), preview with fade, paywall | Two small options on DialogueScript: hide only the candidate's lines, and bold the key moves |
| Simulator | ListenButton, ExercisePlayer, pill buttons, primary and secondary button styles | tcf-simulator with a timer: large tabular figures in a bordered card on bg-card (no dark block), accent for the current phase, announced to screen readers at phase changes, a short optional beep |
| 20-day plan | Card list, lesson column, fade and paywall | Checkbox rows with the accent colour, saved locally |

PaywallPanel already takes a heading and summary; SignInPanel gains a TCF variant like its dialogue one.

## 13. Launch checklist

In this order. The section stays hidden (TCF_LAUNCHED is false) until step 2. Launched on 23 December 2026 (Prompt 191).

2. (done) Set TCF_LAUNCHED to true in lib/tcf-launch.ts.
3. (done) Run build:known-paths and build:tcf-ids.
4. (done) Change the privacy page's "Last updated" date to the launch date (23 December 2026).
5. (done) Run the full checks from step 2 of Prompt 184: check:repeats, validate:content, the tcf-offer test, the tcf-bundle test, the tcf CLI test files (lib/tcf-gate.test.ts, lib/tcf-timer.test.ts), test:checker, tsc, build, the full test:content (after build), test:tcf-gating and test:tcf-gating-2 (the hidden state against the previous commit: visible text in Chromium and RSC data, not raw HTML). Lint should still show the old 24 errors and 3 warnings.
6. (done) Commit.
7. (open) Push (ask first).
8. (open) After deploy: open each TCF URL on the live site, check that the sitemap lists them, and request indexing in Search Console.

Levels guide (/levels): planned in docs/plans/levels.md, to be built after the TCF launch (Prompt 186).
