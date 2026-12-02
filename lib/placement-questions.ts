// The placement test's questions (/placement, Prompt 97). Original, A1 to C1, four per level, in the
// order they're asked (easiest first). Instructions in English, questions in French.
// Ids are permanent: placement-<level>-q001… (scripts/placement-published-ids.json lists every
// published id, and validate:content checks both). Answers follow the lesson rules in CLAUDE.md:
// a multiple-choice question has one answer, which is one of its options, and every distractor is
// wrong in its sentence; a fill-in lists every valid answer (accents, capitals and punctuation are
// normalized by lib/check-answer.ts, so they aren't listed). No imports, so client code can use it.

export const PLACEMENT_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type PlacementLevel = (typeof PLACEMENT_LEVELS)[number];

export type PlacementQuestion = {
  id: string;
  level: PlacementLevel;
  type: "multiple-choice" | "fill-in";
  /** In English. */
  instruction: string;
  /** In French; the gap is ___. */
  prompt: string;
  options?: string[];
  answers: string[];
};

const CHOOSE = "Choose the word that fits.";
const CHOOSE_WORDS = "Choose the words that fit.";
const TYPE_VERB = "Type the verb in brackets in the right form.";

export const PLACEMENT_QUESTIONS: readonly PlacementQuestion[] = [
  // A1
  { id: "placement-a1-q001", level: "A1", type: "multiple-choice", instruction: CHOOSE, prompt: "Je ___ étudiante.", options: ["es", "suis", "est", "sommes"], answers: ["suis"] },
  { id: "placement-a1-q002", level: "A1", type: "multiple-choice", instruction: CHOOSE, prompt: "___ pomme est rouge.", options: ["Le", "Les", "La", "Un"], answers: ["La"] },
  { id: "placement-a1-q003", level: "A1", type: "fill-in", instruction: TYPE_VERB, prompt: "Nous ___ (habiter) dans une petite maison.", answers: ["habitons"] },
  { id: "placement-a1-q004", level: "A1", type: "multiple-choice", instruction: CHOOSE, prompt: "Quel âge ___-tu ?", options: ["as", "es", "fais", "vas"], answers: ["as"] },
  // A2
  { id: "placement-a2-q001", level: "A2", type: "multiple-choice", instruction: CHOOSE, prompt: "Hier, elle ___ partie à huit heures.", options: ["a", "ai", "est", "as"], answers: ["est"] },
  { id: "placement-a2-q002", level: "A2", type: "fill-in", instruction: TYPE_VERB, prompt: "Quand j'étais petit, je ___ (jouer) dans le jardin tous les jours.", answers: ["jouais"] },
  { id: "placement-a2-q003", level: "A2", type: "multiple-choice", instruction: CHOOSE, prompt: "Tu connais Léa ? Oui, je ___ connais bien.", options: ["lui", "leur", "le", "la"], answers: ["la"] },
  { id: "placement-a2-q004", level: "A2", type: "multiple-choice", instruction: CHOOSE, prompt: "Ce livre est ___ que l'autre.", options: ["meilleur", "mieux", "bon", "le meilleur"], answers: ["meilleur"] },
  // B1
  { id: "placement-b1-q001", level: "B1", type: "multiple-choice", instruction: CHOOSE, prompt: "Il faut que tu ___ tes devoirs ce soir.", options: ["fais", "feras", "fasses", "ferais"], answers: ["fasses"] },
  { id: "placement-b1-q002", level: "B1", type: "multiple-choice", instruction: CHOOSE, prompt: "Si j'avais plus de temps, j'___ le piano.", options: ["apprendrai", "apprends", "apprenne", "apprendrais"], answers: ["apprendrais"] },
  { id: "placement-b1-q003", level: "B1", type: "fill-in", instruction: "Type the missing word.", prompt: "C'est le film ___ je t'ai parlé.", answers: ["dont", "duquel"] },
  { id: "placement-b1-q004", level: "B1", type: "multiple-choice", instruction: CHOOSE, prompt: "Tu as des frères ? Oui, j'___ ai deux.", options: ["y", "en", "les", "leur"], answers: ["en"] },
  // B2
  { id: "placement-b2-q001", level: "B2", type: "multiple-choice", instruction: CHOOSE, prompt: "Bien qu'il ___ tard, nous avons continué à travailler.", options: ["est", "sera", "soit", "a"], answers: ["soit"] },
  { id: "placement-b2-q002", level: "B2", type: "multiple-choice", instruction: CHOOSE, prompt: "Il pleuvait très fort ; ___, le match a continué.", options: ["donc", "alors", "pourtant", "ainsi"], answers: ["pourtant"] },
  { id: "placement-b2-q003", level: "B2", type: "fill-in", instruction: "Type the missing words, using the verb in brackets.", prompt: "Après ___ (finir) son travail, il est sorti.", answers: ["avoir fini", "qu'il a fini", "qu'il eut fini"] },
  { id: "placement-b2-q004", level: "B2", type: "multiple-choice", instruction: CHOOSE, prompt: "Le projet ___ je pense depuis des mois est enfin prêt.", options: ["dont", "que", "duquel", "auquel"], answers: ["auquel"] },
  // C1
  { id: "placement-c1-q001", level: "C1", type: "multiple-choice", instruction: CHOOSE_WORDS, prompt: "___ soit la difficulté, nous trouverons une solution.", options: ["Quelque", "Quelle que", "Quel que", "Quoique"], answers: ["Quelle que"] },
  { id: "placement-c1-q002", level: "C1", type: "fill-in", instruction: TYPE_VERB, prompt: "Quoi qu'il ___ (dire), personne ne le croira.", answers: ["dise", "ait dit"] },
  { id: "placement-c1-q003", level: "C1", type: "multiple-choice", instruction: CHOOSE, prompt: "Après des mois d'efforts, le projet a enfin ___ le jour.", options: ["fait", "pris", "mis", "vu"], answers: ["vu"] },
  { id: "placement-c1-q004", level: "C1", type: "multiple-choice", instruction: CHOOSE, prompt: "La réunion a été ___ à la semaine prochaine.", options: ["rapportée", "reportée", "supportée", "emportée"], answers: ["reportée"] },
];
