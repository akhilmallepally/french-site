# Levels guide (/levels)

**Build after the TCF launch.** Plan only (Prompt 186): no code yet.

## What it is
One free page, /levels, covering A1 to C2. It explains what each level means and how to use this site at that level. It is indexable, has no paywall and needs no account.

## Each level has five parts
1. **What you can do.** Plain "can" sentences in our own words. Never copied or closely paraphrased from the official CEFR descriptors.
2. **Typical topics and situations.**
3. **What it covers on this site.** The unit names and a count of lessons, with links to the level page and to the first lesson of each unit. Counts and unit names are read from lib/lessons.ts at build time, never typed by hand.
4. **What to do at this level.** The order to follow: lessons in unit order, then reading texts, dialogues and the review lessons. Written once per level, in plain steps.
5. **Exams at this level.** DELF A1 to B2 and DALF C1 to C2, named as exams that exist, with no format, timing, price or scoring details. The TCF is described as a test that gives a level, not a pass or fail, with no score promises and no "14/20 = C1" style claims. The wording follows the TCF rules in CLAUDE.md. Any statement about an exam goes in docs/review-needed.md.

## Rules
- No study-hour figures anywhere (no "about 150 hours to reach B1").
- No claim that a level here equals an official level on any exam.
- British spelling with -ize, no em dashes, second person, short plain sentences (the lesson style in CLAUDE.md).
- Claims about the site (unit names, counts, which levels are free) come from code, not from copy that can go stale.

## What each level page says now (Step 1 report, read only)
Source: LEVEL_INFO in lib/lessons.ts, shown by app/lessons/[level]/page.tsx. Each page has a badge "CEFR {level} · {n} lessons · {n} units", the title "{level} {name}", the one-line summary below, "Google sign-in required" on paid levels, a sample-lesson link on paid levels, then the units and their lessons. C1 also gets the TCF line once the section launches. Nothing says what the level means beyond the one line, and nothing mentions exams except the C1 unit name "Towards DALF C1".

| Level | Name | Lessons | Units | Summary line now |
|---|---|---|---|---|
| A1 | Beginner | 49 | 6 | Greet people, introduce yourself, and handle simple everyday situations. |
| A2 | Elementary | 56 | 8 | Talk about the past, your plans, and routine tasks in familiar settings. |
| B1 | Intermediate | 59 | 9 | Give opinions, tell stories, and cope with most situations while travelling. |
| B2 | Upper intermediate | 59 | 8 | Argue a point, follow the news, and speak with nuance and fluency. |
| C1 | Advanced | 57 | 8 | Write and speak with precision, style, and control of register. |
| C2 | Mastery | 46 | 8 | Near-native command of the language in any context. |

Units now: A1 Getting started, People and things, Everyday life, Free time, Food and shopping, Getting around. A2 Talking about the past, Health and the body, Memories and childhood, Work and studies, Pronouns in action, Travel and plans, Comparing and describing, Everyday interactions. B1 Opinions and feelings, Hypotheses and wishes, Telling stories, The subjunctive, Work and careers, Media and technology, Society and environment, Home, money and problems, Food, culture and wrap-up. B2 Nuance and society, What might have been, News and reporting, Precision with pronouns, Work and the economy, Science and health, Culture and the arts, Registers and debate. C1 Literary French, Style and emphasis, Academic writing, Debate and rhetoric, Professional mastery, Ideas and society, Living the language, Towards DALF C1. C2 Precision in form, Words with precision, Specialized French, Reading between the lines, Writing at length and translating, Mediation and negotiation, The language and its literatures, Range and mastery.

Gap the page fills: the one-line summaries stay as they are; /levels adds the five parts, and each level page gets a link to its part.

## Links to it
- The top of /lessons.
- A "What A1 means →" line on each level page (the level's own name), under the summary.
- The placement test result.
- The More ▾ menu in the header.
- **No footer link.**

## Build in two steps
1. Report (this file): what each level page says now. Done.
2. The page: copy for the five parts of six levels (drafted in docs, reviewed by the owner before code), the /levels route, the four links, SEO metadata and JSON-LD like the other free pages, sitemap and known-paths entries, and tests (links exist, no study-hour figures, no copied CEFR wording, no TCF score claims). Native-speaker review of the French words used.

## Open questions for the owner
- Wording of the exam lines for each level (which of DELF A1, A2, B1, B2 and DALF C1, C2 to name by level).
- Whether the TCF line appears at every level or from A2 up.
