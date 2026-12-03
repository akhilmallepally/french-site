# Handoff: review of the C1 French tense app (AI Studio)

## Context
- App: "Référentiel Conjugaison C1", built in Google AI Studio, published at https://french-active-tenses.ai.studio
- Purpose: a C1 reference you READ, not drill. Pick one tense and see, side by side: the rule, C1 usage notes, an example sentence, three columns (-ER = parler, -IR = finir, 8 key irregular verbs) and clickable C1 verb cards with audio.
- It complements the practice-only trainer at frenchproperly.com/conjugation (100 verbs, 13 tenses, A1–B2, no explanations). Keep the conjugation tables: they are the reference content, not duplication.
- Files: App.tsx, types.ts, index.tsx, index.html, index.css (Tailwind v4, only `@import "tailwindcss";`), data/conjugationData.ts (all French content, 18 tenses), components/: TopNavbar, HeaderBanner, ConjugationColumnEr, ConjugationColumnIr, ConjugationColumnIrregular, VerbDetailModal, C1QuizModal, SearchModal, Footer.
- Out of scope: the footer. Leave it as it is.

## 1. French corrections (data/conjugationData.ts)
1. Imparfait, Pouvoir: vous "pouvez" → "pouviez".
2. Subjonctif Présent, -ER pronoun "que je / qu’j’" → "que je / que j’".
3. "Afin que nous privilégions" → "privilégiions" (subjunctive).
4. Impératif Présent, Savoir: "sache, sachons, sachez" (meaning field and vous form; currently "sachiez").
5. Impératif Présent, Devoir: mark it "quasi inusité à l’impératif", with a single (note) row like Pouvoir.
6. "rhétorique oratorielle" → "rhétorique oratoire".
7. "une alternative viables" → "viable".
8. "délai de résolution stricts" → "strict".
9. "une relevé inédit" → "un relevé inédit".
10. "Metaforique" → "Métaphorique".
11. Conditionnel Présent, réfléchir example uses a subjunctive ("Il conviendrait que nous réfléchissions"). Replace it with "Nous réfléchirions davantage si nous disposions de plus de temps."
12. Gérondif, savoir example → "Il a accepté le poste tout en sachant que la mission serait difficile."
13. Participe Présent, agir example: "nécessitent des dons" is an anglicism → "ont besoin de dons".
14. Futur Simple, -IR: the ending field should be ai/as/a/ons/ez/ont, not irai/iras… (the highlight currently teaches the wrong ending).
15. Passé Récent irregulars "viens de venir / savoir / devoir / pouvoir / aller": grammatical but unnatural. Label them "forme rare, peu naturelle".
16. Voix Passive needs a rewrite:
   - "je suis parlé(e)" is ungrammatical (parler is intransitive) → use Présenter (être présenté).
   - "je suis fini(e)" means "I'm done for" → use Choisir (être choisi).
   - The irregular column is invented ("suis su(e)", "suis dû", "dûs" (plural is "dus"), "Aller (Être accompli) → suis mené"). Avoir, être, aller, venir and pouvoir have no passive. Replace all 8 with Faire, Prendre, Mettre, Voir, Écrire, Dire, Résoudre, Conduire (être fait/pris/mis/vu/écrit/dit/résolu/conduit), six present-tense forms each, with agreement marks.
17. Elision: code writes "au ${tense.name}", producing "au Imparfait", "au Impératif" and "au Voix Passive". Add a helper: "à la" for Voix Passive, "à l’" before a vowel or h, "au" otherwise. Use it in VerbDetailModal ("Contexte au…") and C1QuizModal.

## 2. Quiz (C1QuizModal.tsx)
- In the hand-written questions the correct answer is always first (never shuffled). Shuffle every question with Fisher–Yates.
- Generated questions can show the same option twice (je/tu forms identical: parlais/parlais, parlerais, avais parlé, viens de parler). Guarantee 4 unique options.
- Gérondif question: "en sachant" and "en sachant que" are both arguably correct. Replace the second with "en saurant".
- Only 2–3 questions (the comment says it adds 2 extra, but it adds 1), yet the results screen claims "Excellente maîtrise du niveau C1". Make it about 8 questions, and soften the result text.
- Mixed English and French prompts: write them all in French. Use one clean pronoun in the questions ("je", not "je / j’").

## 3. Interface bugs
1. Light theme doesn't work: only the outer div changes, and every component hard-codes dark classes. Implement it with Tailwind's dark: variant, remember the choice, default to the device setting. Remove the unused "sepia".
2. With a category filter on, the ‹ › buttons and arrow keys still cycle through all 18 tenses (landing on hidden tabs), and the counter ignores the filter. Navigate within the filtered tenses; on category change, select that category's first tense.
3. The active tense tab is not scrolled into view (a problem on mobile). Add scrollIntoView.
4. ⌘K is shown but only closes search; it never opens it. Handle it in App.tsx.
5. Search drops the tense of the verb it finds, so the card shows the first tense's example under the current tense's label. Store the tense; switch to it, then open the verb.
6. Irregular column: "6 Pronoms" is hard-coded (wrong for impératif 3, gérondif 2, participe 1). Show the real count.
7. Audio reads labels literally ("je / j’ parle", "il / elle / on", "(tu)", "Gérondif Présent"). Speak a clean pronoun with elision, or only the form for non-pronoun rows.
8. VerbDetailModal and C1QuizModal don't close on Esc or a click on the background. Disable arrow-key tense navigation while any pop-up is open (it currently changes the tense behind it).
9. `no-scrollbar` and `animate-fadeIn` are used but never defined. Add to index.css:
   @utility no-scrollbar { scrollbar-width: none; &::-webkit-scrollbar { display: none; } }
   @theme { --animate-fadeIn: fadeIn 0.2s ease-out; @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } } }
10. index.html: lang="en" → "fr"; replace the title "My Google AI Studio App".
11. Typos: "Forme Conjugiquée" (ConjugationColumnEr) → "Conjuguée". Search footer says "Utilisez les fleches", but arrows don't navigate the results; change it to "Astuce : cliquez sur un résultat pour l’ouvrir".
12. The filter label "Tous (18)" is hard-coded in App.tsx and TopNavbar. Derive the count from ALL_TENSES.length.

## 4. Layout and readability
- Mobile: the three columns stack, so the irregular verbs come after a long scroll. Use tabs (-ER | -IR | Irréguliers) below lg.
- The sticky header has 3 rows and takes a lot of phone screen. On mobile, collapse it to the tense row when scrolling down.
- Lots of 10–11px text in slate-500 on near-black. Use at least 12px, and slate-400 for anything meant to be read.
- HeaderBanner shows the same "Aide-mémoire" (participle agreement) and "Registre" line on every tense, even the présent. Make them optional fields per tense.
- C1 verb chips are uneven: 8 per column in the présent, 1 in most tenses. Adding verbs is fine, but every new French sentence must be checked.

## Suggested order
French corrections → quiz → interface bugs → layout. Test after each step.