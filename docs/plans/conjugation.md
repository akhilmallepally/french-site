# Conjugation trainer

Step 1 (Prompt 98) built the verb data. The decisions on verbs, tenses, the free list and the answer rules are recorded in docs/progress-log.md under Prompt 98, and the verb list is in docs/review-needed.md.

## Data is public; the lock is in the page (owner's decision, Prompt 99)

- **Decision.** The conjugation tables are static files in public/conjugation (index.json and verbs/<slug>.json), served from the CDN to anyone. Premium verbs and tenses are locked in the page only. This is Option A from Prompt 98.
- **Why.** Conjugation tables are reference data that's freely available everywhere. Static files cost no server work and load quickly. The value we charge for is the trainer, not the tables.
- **Effect on the paid-text scans.** test:review (scripts/review-bundle.test.ts) and test:reading (scripts/reading-bundle.test.ts) check that paid text never reaches a public file. Common verb forms match paid vocab cards (*envoyer* "to send", *j'irais*), so the scans now skip public/conjugation.
- **How narrow the exception is.**
  - SCAN_EXEMPT_DIRS in scripts/leak-scan.ts lists one folder, public/conjugation.
  - Every other public file, client bundle and prerendered page is still scanned.
  - Both scan tests fail if that list changes.
- **Guard.** scripts/conjugation-format.ts checks that the folder holds only the conjugation format:
  - files: index.json and verbs/<slug>.json only
  - fields: exactly the known ones (slug, infinitive, a short "to …" meaning, auxiliary, participle, flags, the 13 tenses)
  - verb forms: a subject or *que* followed by at most 6 words, using only letters, apostrophes, spaces and hyphens
  - so no example sentence, card note or other content can pass
- **Where the guard runs.** test:conjugation (part of the content checks), test:review and test:reading. test:conjugation also plants a note, an example sentence, a long meaning, an extra tense and an extra file, and checks that each one is caught.

## Step 2: the page (Prompt 99)

- **/conjugation** (static): a searchable list of the 100 verbs with their English and the best scores, then "One verb, one tense" (type all six forms, or the impératif's three) and a "Mixed drill" (10 questions, an optional level filter, only from what the learner can open).
- **Data:** fetched in the browser from public/conjugation, never put in a page or bundle (the leak scans would find paid vocab such as *envoyer* "to send"). Free verb pages hold only the free tenses of free verbs; the scans pass.
- **Answer rules:** lib/conjugation-check.ts on top of `answerKey`. The subject (and *que*) may be left out; the reflexive pronoun may not. Capitals, spacing, final punctuation, apostrophe style and hyphens don't count; accents do (marked wrong with a note); *je ai* is wrong with an elision note.
- **Access:** components/conjugation-access.tsx: signed out is "no" at once; signed in, the remembered answer then getAccessAction(). "unknown" shows the neutral "Couldn't check your access" with Retry.
- **Results:** localStorage `parlons-conjugation-v1` (lib/conjugation-store.ts), best score per verb and tense. Nothing is sent to the server.
- **Verb pages:** /conjugation/<slug> for all 100. Free verbs: the présent and passé composé tables and a Practise button, indexable and in the sitemap. Premium verbs: the lock (or Practise with access), noindex, not in the sitemap.
- **Links:** desktop header after Reading (owner's request in Prompt 99), mobile menu after Practice, a block on /practice, one llms.txt line.
