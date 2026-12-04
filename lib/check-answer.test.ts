// Run: npm run test:checker
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkAnswer, checkChoice, normalizeAnswer, sameWords, stripAccents } from "./check-answer.ts";
import { readLessonSources } from "./lessons.ts";

const status = (input: string, answers: string[]) => checkAnswer(input, answers).status;

describe("checkAnswer", () => {
  test("ignores capitals", () => {
    assert.equal(status("JE SUIS ÉTUDIANT", ["Je suis étudiant"]), "correct");
  });

  test("ignores trailing punctuation", () => {
    for (const input of ["Merci.", "Merci!", "Merci?", "Merci !?"]) assert.equal(status(input, ["Merci"]), "correct");
    assert.equal(status("Merci", ["Merci !"]), "correct");
  });

  test("ignores the French space before ? and !, including non-breaking spaces", () => {
    for (const input of ["Tu habites où ?", "Tu habites où?", "Tu habites où ?", "Tu habites où ?"]) {
      assert.equal(status(input, ["Tu habites où ?"]), "correct");
    }
    assert.equal(status("Salut !", ["Salut"]), "correct");
  });

  test("ignores apostrophe style", () => {
    assert.equal(status("C’est Paul", ["C'est Paul"]), "correct");
    assert.equal(status("C'est Paul", ["C’est Paul"]), "correct");
  });

  test("ignores surrounding and repeated spaces", () => {
    assert.equal(status("  Je   suis  étudiant ", ["Je suis étudiant"]), "correct");
  });

  test("ignores inner commas and treats hyphens as spaces", () => {
    assert.equal(status("Moi c'est Paul", ["Moi, c'est Paul"]), "correct");
    assert.equal(status("dix sept", ["dix-sept"]), "correct");
  });

  test("a trailing apostrophe doesn't matter in a gap", () => {
    assert.equal(status("j'", ["J"]), "correct");
    assert.equal(status("l", ["l'"]), "correct");
  });

  test("treats œ as oe and æ as ae", () => {
    assert.equal(status("soeur", ["sœur"]), "correct");
    assert.equal(status("sœur", ["soeur"]), "correct");
    assert.equal(status("ex aequo", ["ex æquo"]), "correct");
    assert.equal(status("un chef-d'oeuvre", ["un chef-d'œuvre"]), "correct");
    assert.equal(status("Ce tableau est un vrai chef-d’oeuvre", ["Ce tableau est un vrai chef-d'œuvre"]), "correct");
  });

  test("accent-less input is correct-accents, never an exact match", () => {
    assert.deepEqual(checkAnswer("etes", ["êtes"]), { status: "correct-accents", expected: "êtes" });
  });

  test("wrong accents are also correct-accents", () => {
    assert.equal(status("ètes", ["êtes"]), "correct-accents");
  });

  test("returns the accented accepted answer that matched, not the first", () => {
    const result = checkAnswer("je te presente lea", ["Voici Léa", "Je te présente Léa"]);
    assert.deepEqual(result, { status: "correct-accents", expected: "Je te présente Léa" });
  });

  test("prefers an exact match over an accent-less one", () => {
    assert.deepEqual(checkAnswer("ou", ["où", "ou"]), { status: "correct", expected: "ou" });
  });

  test("accepts any listed phrasing", () => {
    assert.equal(status("Moi, c'est Paul", ["Je m'appelle Paul", "Moi, c'est Paul"]), "correct");
  });

  test("a wrong answer is incorrect and returns the first accepted answer", () => {
    assert.deepEqual(checkAnswer("Je suis Paul", ["Je m'appelle Paul", "Moi, c'est Paul"]), {
      status: "incorrect",
      expected: "Je m'appelle Paul",
    });
  });

  test("blank or punctuation-only input is incorrect", () => {
    assert.equal(status("   ", ["Merci"]), "incorrect");
    assert.equal(status("?!", ["Merci"]), "incorrect");
  });
});

describe("checkAnswer with strictAccents", () => {
  test("an answer that only matches without accents is incorrect and keeps the accented answer", () => {
    assert.deepEqual(checkAnswer("mange", ["mangé"], true), { status: "incorrect", expected: "mangé", accentMismatch: true });
  });

  test("wrong accents are incorrect too", () => {
    assert.deepEqual(checkAnswer("ôu", ["où"], true), { status: "incorrect", expected: "où", accentMismatch: true });
  });

  test("reports the accepted answer that nearly matched, not the first one", () => {
    const result = checkAnswer("Ou tu habites", ["Tu habites où", "Où tu habites"], true);
    assert.equal(result.expected, "Où tu habites");
  });

  test("the correct accented answer is still correct", () => {
    assert.deepEqual(checkAnswer("dû", ["dû"], true), { status: "correct", expected: "dû" });
  });

  test("a truly wrong answer has no accent mismatch", () => {
    assert.deepEqual(checkAnswer("chat", ["mangé"], true), { status: "incorrect", expected: "mangé" });
  });

  test("capitals and punctuation are still ignored", () => {
    assert.equal(checkAnswer("MANGÉ !", ["mangé"], true).status, "correct");
  });

  test("without strictAccents the same input is correct-accents", () => {
    assert.equal(checkAnswer("mange", ["mangé"]).status, "correct-accents");
  });
});

describe("checkChoice", () => {
  test("an exact option matches", () => {
    assert.deepEqual(checkChoice("Je suis français.", ["Je suis français."]), {
      status: "correct",
      expected: "Je suis français.",
    });
  });

  test("any listed answer matches", () => {
    assert.equal(checkChoice("b", ["a", "b"]).status, "correct");
  });

  test("capitals matter, because some questions test them", () => {
    assert.deepEqual(checkChoice("Je suis Français.", ["Je suis français."]), {
      status: "incorrect",
      expected: "Je suis français.",
    });
  });
});

describe("sameWords", () => {
  const words = ["Nous", "sommes", "en", "retard"];

  test("matches the same words, ignoring capitals and punctuation", () => {
    assert.equal(sameWords(words, "nous sommes en retard !"), true);
  });

  test("ignores punctuation chips", () => {
    assert.equal(sameWords(["Tu", "es", "où", "?"], "Tu es où"), true);
  });

  test("counts repeated words", () => {
    assert.equal(sameWords(["vous", "vous", "appelez"], "vous appelez"), false);
  });

  test("rejects missing or extra words", () => {
    assert.equal(sameWords(words, "Nous sommes en"), false);
    assert.equal(sameWords(words, "Nous sommes très en retard"), false);
  });
});

test("writing tasks are never graded; every other type is", async () => {
  const { isGradedType } = await import("./check-answer.ts");
  assert.equal(isGradedType("writing-task"), false);
  for (const t of ["multiple-choice", "fill-in", "translate", "reorder", "reformulation", "register-shift", "connector-choice", "error-correction"] as const) {
    assert.equal(isGradedType(t), true);
  }
});

describe("checkAnswer with English answers (answerLanguage: en)", () => {
  const en = (input: string, answers: string[]) => checkAnswer(input, answers, false, "en").status;

  test("contractions equal their full forms, both ways", () => {
    assert.equal(en("I'm pleased to write to you", ["I am pleased to write to you"]), "correct");
    assert.equal(en("I am pleased to write to you", ["I'm pleased to write to you"]), "correct");
    assert.equal(en("She could not help laughing", ["She couldn't help laughing"]), "correct");
    assert.equal(en("It isn't late", ["It is not late"]), "correct");
    assert.equal(en("They're here and we've won", ["They are here and we have won"]), "correct");
    assert.equal(en("She'll go", ["She will go"]), "correct");
    assert.equal(en("He won't come", ["He will not come"]), "correct");
    assert.equal(en("I can't go", ["I cannot go"]), "correct");
    assert.equal(en("I can not go", ["I can't go"]), "correct");
    assert.equal(en("Let's go", ["Let us go"]), "correct");
  });

  test("curly apostrophes and capitals still don't matter", () => {
    assert.equal(en("SHE COULDN’T HELP LAUGHING.", ["She could not help laughing"]), "correct");
  });

  test("'d can be would or had, but the full forms stay different", () => {
    assert.equal(en("She'd come back", ["She would come back"]), "correct");
    assert.equal(en("She'd left", ["She had left"]), "correct");
    assert.equal(en("She had come back", ["She would come back"]), "incorrect");
  });

  test("'s after a noun or pronoun is is or has, and a possessive stays a possessive", () => {
    assert.equal(en("The bakery's closed on Mondays", ["The bakery is closed on Mondays"]), "correct");
    assert.equal(en("It's been a year", ["It has been a year"]), "correct");
    assert.equal(en("The school's pupils", ["The school's pupils"]), "correct");
    assert.equal(en("The school is pupils", ["The school's pupils"]), "correct"); // 's is ambiguous by design
    assert.equal(en("The school pupils", ["The school's pupils"]), "incorrect");
  });

  test("several contractions in one answer", () => {
    assert.equal(en("She's sure it's what he'd want and she'd agreed", ["She is sure it is what he would want and she had agreed"]), "correct");
  });

  test("returns the listed answer that matched", () => {
    assert.deepEqual(checkAnswer("She'd come back, maybe for good", ["She would come back, possibly for good", "She would come back, maybe for good"], false, "en"), {
      status: "correct",
      expected: "She would come back, maybe for good",
    });
  });

  test("without answerLanguage, contractions are not expanded", () => {
    assert.equal(status("I'm pleased", ["I am pleased"]), "incorrect");
    assert.equal(checkAnswer("I'm pleased", ["I am pleased"], false, "fr").status, "incorrect");
  });
});

// The checker before answerLanguage existed, kept here to prove French checking hasn't changed.
function oldCheckAnswer(input: string, answers: string[], strictAccents = false) {
  const given = normalizeAnswer(input);
  if (given) {
    const exact = answers.find((a) => normalizeAnswer(a) === given);
    if (exact !== undefined) return { status: "correct", expected: exact };
    const bare = stripAccents(given);
    const nearly = answers.find((a) => stripAccents(normalizeAnswer(a)) === bare);
    if (nearly !== undefined) {
      return strictAccents ? { status: "incorrect", expected: nearly, accentMismatch: true } : { status: "correct-accents", expected: nearly };
    }
  }
  return { status: "incorrect", expected: answers[0] };
}

describe("French answer checking is unchanged", () => {
  const all = readLessonSources().flatMap((src) => ((src.data.exercises ?? []) as Record<string, unknown>[]));
  const french = all.filter((e) => Array.isArray(e.answers) && e.answerLanguage === undefined) as { answers: string[]; strictAccents?: boolean }[];

  test("every lesson exercise without answerLanguage gets the same result as the old checker", () => {
    assert.ok(french.length > 1000);
    const probes = (a: string) => [a, stripAccents(a), a.replace(/'/g, "’"), a.toUpperCase(), `${a} !`, a.replace(/ /g, "  "), "", "Je ne sais pas", "I'm here", "she'd", "it's", "can't"];
    let compared = 0;
    for (const e of french) {
      const strict = e.strictAccents === true;
      for (const a of e.answers) for (const input of probes(a)) {
        assert.deepEqual(checkAnswer(input, e.answers, strict), oldCheckAnswer(input, e.answers, strict), `${input} vs ${e.answers.join(" | ")}`);
        assert.deepEqual(checkAnswer(input, e.answers, strict, "fr"), oldCheckAnswer(input, e.answers, strict));
        compared++;
      }
    }
    assert.ok(compared > 10000);
  });

  test("French elisions that look like English contractions are compared as before", () => {
    for (const [input, answers] of [["qu'il s'en va", ["qu il s en va"]], ["l'homme d'affaires", ["l'homme d'affaires"]], ["c'est jusqu'à demain", ["c'est jusqu'a demain"]]] as [string, string[]][]) {
      assert.deepEqual(checkAnswer(input, answers), oldCheckAnswer(input, answers));
    }
  });

  test("only English answer sets carry answerLanguage", () => {
    const english = all.filter((e) => e.answerLanguage === "en").map((e) => e.id).sort();
    assert.deepEqual(english, ["c2-review-writing-ex003", ...["008", "009", "010", "011", "012", "013"].map((n) => `c2-version-ex${n}`)]);
  });
});

describe("C2 English keys (translation audit, Prompt 110)", () => {
  const byId = new Map(readLessonSources().flatMap((src) => ((src.data.exercises ?? []) as { id: string; answers: string[]; answerLanguage?: "en" }[])).map((e) => [e.id, e]));
  const passes = (id: string, input: string) => {
    const e = byId.get(id)!;
    return checkAnswer(input, e.answers, false, e.answerLanguage).status;
  };

  test("the audit's 'also accept' answers pass", () => {
    const accepted: [string, string][] = [
      ["c2-version-ex009", "She'd come back, maybe for good"],
      ["c2-version-ex009", "She'd come back, possibly for good"],
      ["c2-version-ex010", "I'm happy to write to you"],
      ["c2-version-ex010", "I am happy to write to you"],
      ["c2-version-ex010", "I'm delighted to write to you"],
      ["c2-version-ex011", "She couldn't stop herself laughing"],
      ["c2-version-ex011", "She couldn't stop herself from laughing"],
      ["c2-version-ex011", "She couldn't keep from laughing"],
      ["c2-version-ex011", "She could not help but laugh"],
      ["c2-version-ex012", "The bakery's closed on Mondays"],
      ["c2-version-ex012", "The bakery is closed every Monday"],
      ["c2-version-ex012", "The bakery is shut every Monday"],
      ["c2-version-ex013", "The school will shut for lack of pupils"],
      ["c2-version-ex013", "The school will shut for lack of students"],
    ];
    for (const [id, input] of accepted) assert.equal(passes(id, input), "correct", `${id}: ${input}`);
  });

  test("the wrong translations are still wrong", () => {
    assert.equal(passes("c2-version-ex009", "She'd come back, eventually for good"), "incorrect");
    assert.equal(passes("c2-version-ex008", "He's arrived yesterday"), "incorrect");
    assert.equal(passes("c2-version-ex010", "It's with pleasure that I write to you"), "incorrect");
  });

  test("c2-review-writing ex003 still passes, contracted or not", () => {
    for (const a of byId.get("c2-review-writing-ex003")!.answers) assert.equal(passes("c2-review-writing-ex003", a), "correct");
    assert.equal(passes("c2-review-writing-ex003", "The garden's celebrating its first birthday"), "correct");
    assert.equal(passes("c2-review-writing-ex003", "The garden celebrated its first birthday"), "incorrect");
  });
});
