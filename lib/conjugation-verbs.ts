// The conjugation trainer's 100 verbs, in order of frequency (rank 1 = most common; the ranks
// follow general frequency lists and are approximate, see docs/review-needed.md). Impersonal
// verbs (falloir, pleuvoir) are left out, because the trainer asks for every person.
// Regular verbs give only their group and spelling class; irregular ones give their présent,
// participle and irregular stems. lib/conjugate.ts builds the rest. The slug made from the
// infinitive is a permanent id (scripts/conjugation-published-ids.json).
import type { VerbDef } from "./conjugate.ts";

type Parts = Omit<VerbDef, "en" | "rank">;

const VENIR: Parts = { inf: "venir", group: "irr", aux: "être", present: ["viens", "viens", "vient", "venons", "venez", "viennent"], pp: "venu", futur: "viendr" };
const PRENDRE: Parts = { inf: "prendre", group: "irr", present: ["prends", "prends", "prend", "prenons", "prenez", "prennent"], pp: "pris" };
const METTRE: Parts = { inf: "mettre", group: "irr", present: ["mets", "mets", "met", "mettons", "mettez", "mettent"], pp: "mis" };

/** A verb built on another one: comprendre from prendre, revenir from venir. */
function prefixed(prefix: string, base: Parts): Parts {
  const p = (s: string) => prefix + s;
  return {
    ...base,
    inf: p(base.inf),
    present: base.present?.map(p),
    pp: base.pp && p(base.pp),
    futur: base.futur && p(base.futur),
  };
}

const v = (en: string, rank: number, parts: Parts): VerbDef => ({ ...parts, en, rank });
const er = (inf: string, en: string, rank: number, extra: Partial<Parts> = {}): VerbDef => ({ inf, group: "er", ...extra, en, rank });

export const VERBS: VerbDef[] = [
  v("to be", 1, {
    inf: "être", group: "irr", present: ["suis", "es", "est", "sommes", "êtes", "sont"], pp: "été", futur: "ser", imparfait: "ét",
    subj: ["sois", "sois", "soit", "soyons", "soyez", "soient"], imper: ["sois", "soyons", "soyez"],
  }),
  v("to have", 2, {
    inf: "avoir", group: "irr", present: ["ai", "as", "a", "avons", "avez", "ont"], pp: "eu", futur: "aur",
    subj: ["aie", "aies", "ait", "ayons", "ayez", "aient"], imper: ["aie", "ayons", "ayez"],
  }),
  v("to do, to make", 3, {
    inf: "faire", group: "irr", present: ["fais", "fais", "fait", "faisons", "faites", "font"], pp: "fait", futur: "fer",
    subj: ["fasse", "fasses", "fasse", "fassions", "fassiez", "fassent"],
  }),
  v("to say, to tell", 4, { inf: "dire", group: "irr", present: ["dis", "dis", "dit", "disons", "dites", "disent"], pp: "dit" }),
  v("to be able to, can", 5, {
    inf: "pouvoir", group: "irr", present: ["peux", "peux", "peut", "pouvons", "pouvez", "peuvent"], pp: "pu", futur: "pourr",
    subj: ["puisse", "puisses", "puisse", "puissions", "puissiez", "puissent"], imper: null,
  }),
  v("to go", 6, {
    inf: "aller", group: "irr", aux: "être", present: ["vais", "vas", "va", "allons", "allez", "vont"], pp: "allé", futur: "ir",
    subj: ["aille", "ailles", "aille", "allions", "alliez", "aillent"], imper: ["va", "allons", "allez"],
  }),
  v("to see", 7, { inf: "voir", group: "irr", present: ["vois", "vois", "voit", "voyons", "voyez", "voient"], pp: "vu", futur: "verr" }),
  v("to know (a fact), to know how to", 8, {
    inf: "savoir", group: "irr", present: ["sais", "sais", "sait", "savons", "savez", "savent"], pp: "su", futur: "saur",
    subj: ["sache", "saches", "sache", "sachions", "sachiez", "sachent"], imper: ["sache", "sachons", "sachez"],
  }),
  v("to want", 9, {
    inf: "vouloir", group: "irr", present: ["veux", "veux", "veut", "voulons", "voulez", "veulent"], pp: "voulu", futur: "voudr",
    subj: ["veuille", "veuilles", "veuille", "voulions", "vouliez", "veuillent"], imper: ["veuille", "veuillons", "veuillez"],
    alts: [{ imper: ["veux", "voulons", "voulez"] }],
  }),
  v("to come", 10, VENIR),
  v("to have to, must; to owe", 11, { inf: "devoir", group: "irr", present: ["dois", "dois", "doit", "devons", "devez", "doivent"], pp: "dû", futur: "devr" }),
  v("to take", 12, PRENDRE),
  er("trouver", "to find", 13),
  er("donner", "to give", 14),
  er("parler", "to speak, to talk", 15),
  v("to put", 16, METTRE),
  v("to believe, to think", 17, { inf: "croire", group: "irr", present: ["crois", "crois", "croit", "croyons", "croyez", "croient"], pp: "cru" }),
  er("passer", "to pass, to spend (time); to go past, to drop in", 18, { auxAlso: "être" }),
  er("aimer", "to like, to love", 19),
  er("penser", "to think", 20),
  er("demander", "to ask (for)", 21),
  v("to wait (for)", 22, { inf: "attendre", group: "re" }),
  er("laisser", "to leave, to let", 23),
  v("to hold", 24, { inf: "tenir", group: "irr", present: ["tiens", "tiens", "tient", "tenons", "tenez", "tiennent"], pp: "tenu", futur: "tiendr" }),
  er("rester", "to stay", 25, { aux: "être" }),
  v("to understand", 26, prefixed("com", PRENDRE)),
  v("to hear", 27, { inf: "entendre", group: "re" }),
  er("regarder", "to look at, to watch", 28),
  v("to know (a person, a place)", 29, {
    inf: "connaître", group: "irr", present: ["connais", "connais", "connaît", "connaissons", "connaissez", "connaissent"], pp: "connu",
    alts: [{ inf: "connaitre", present: ["connais", "connais", "connait", "connaissons", "connaissez", "connaissent"], futur: "connaitr" }],
  }),
  v("to go out", 30, { inf: "sortir", group: "irr", aux: "être", auxAlso: "avoir", present: ["sors", "sors", "sort", "sortons", "sortez", "sortent"], pp: "sorti" }),
  er("arriver", "to arrive; to happen", 31, { aux: "être" }),
  v("to leave", 32, { inf: "partir", group: "irr", aux: "être", present: ["pars", "pars", "part", "partons", "partez", "partent"], pp: "parti" }),
  er("chercher", "to look for", 33),
  v("to feel; to smell", 34, { inf: "sentir", group: "irr", present: ["sens", "sens", "sent", "sentons", "sentez", "sentent"], pp: "senti" }),
  v("to live", 35, { inf: "vivre", group: "irr", present: ["vis", "vis", "vit", "vivons", "vivez", "vivent"], pp: "vécu" }),
  v("to give back", 36, { inf: "rendre", group: "re" }),
  v("to answer", 37, { inf: "répondre", group: "re" }),
  er("appeler", "to call", 38, { spelling: "double" }),
  v("to come back", 39, prefixed("re", VENIR)),
  er("entrer", "to go in, to come in", 40, { aux: "être" }),
  v("to become", 41, prefixed("de", VENIR)),
  er("sembler", "to seem", 42),
  er("jouer", "to play", 43),
  er("tomber", "to fall", 44, { aux: "être" }),
  v("to write", 45, { inf: "écrire", group: "irr", present: ["écris", "écris", "écrit", "écrivons", "écrivez", "écrivent"], pp: "écrit" }),
  er("commencer", "to begin, to start", 46, { spelling: "cer" }),
  v("to follow", 47, { inf: "suivre", group: "irr", present: ["suis", "suis", "suit", "suivons", "suivez", "suivent"], pp: "suivi" }),
  er("montrer", "to show", 48),
  v("to lose", 49, { inf: "perdre", group: "re" }),
  v("to die", 50, { inf: "mourir", group: "irr", aux: "être", present: ["meurs", "meurs", "meurt", "mourons", "mourez", "meurent"], pp: "mort", futur: "mourr" }),
  v("to read", 51, { inf: "lire", group: "irr", present: ["lis", "lis", "lit", "lisons", "lisez", "lisent"], pp: "lu" }),
  v("to open", 52, { inf: "ouvrir", group: "irr", present: ["ouvre", "ouvres", "ouvre", "ouvrons", "ouvrez", "ouvrent"], pp: "ouvert" }),
  er("porter", "to carry; to wear", 53),
  er("écouter", "to listen (to)", 54),
  er("manger", "to eat", 55, { spelling: "ger" }),
  er("travailler", "to work", 56),
  v("to finish", 57, { inf: "finir", group: "ir" }),
  v("to learn", 58, prefixed("ap", PRENDRE)),
  v("to receive", 59, { inf: "recevoir", group: "irr", present: ["reçois", "reçois", "reçoit", "recevons", "recevez", "reçoivent"], pp: "reçu", futur: "recevr" }),
  er("payer", "to pay (for)", 60, { spelling: "y-i", alts: [{ spelling: undefined }] }),
  er("acheter", "to buy", 61, { spelling: "e-grave" }),
  er("changer", "to change", 62, { spelling: "ger" }),
  er("garder", "to keep", 63),
  er("monter", "to go up, to get on", 64, { aux: "être", auxAlso: "avoir" }),
  v("to go down, to get off", 65, { inf: "descendre", group: "re", aux: "être", auxAlso: "avoir" }),
  er("retrouver", "to find again; to meet (up with)", 66),
  er("oublier", "to forget", 67),
  er("essayer", "to try", 68, { spelling: "y-i", alts: [{ spelling: undefined }] }),
  v("to serve", 69, { inf: "servir", group: "irr", present: ["sers", "sers", "sert", "servons", "servez", "servent"], pp: "servi" }),
  v("to drink", 70, { inf: "boire", group: "irr", present: ["bois", "bois", "boit", "buvons", "buvez", "boivent"], pp: "bu" }),
  v("to sleep", 71, { inf: "dormir", group: "irr", present: ["dors", "dors", "dort", "dormons", "dormez", "dorment"], pp: "dormi" }),
  v("to run", 72, { inf: "courir", group: "irr", present: ["cours", "cours", "court", "courons", "courez", "courent"], pp: "couru", futur: "courr" }),
  er("continuer", "to continue", 73),
  v("to allow", 74, prefixed("per", METTRE)),
  er("tourner", "to turn", 75),
  er("habiter", "to live (in a place)", 76),
  er("envoyer", "to send", 77, { spelling: "y-i", futur: "enverr" }),
  er("marcher", "to walk; to work (a machine)", 78),
  er("rentrer", "to go home, to come back", 79, { aux: "être", auxAlso: "avoir" }),
  v("to drive", 80, { inf: "conduire", group: "irr", present: ["conduis", "conduis", "conduit", "conduisons", "conduisez", "conduisent"], pp: "conduit" }),
  v("to offer, to give (a present)", 81, { inf: "offrir", group: "irr", present: ["offre", "offres", "offre", "offrons", "offrez", "offrent"], pp: "offert" }),
  v("to choose", 82, { inf: "choisir", group: "ir" }),
  er("aider", "to help", 83),
  er("expliquer", "to explain", 84),
  er("préférer", "to prefer", 85, { spelling: "e-acute", alts: [{ futur: "préfèrer" }] }),
  er("lever", "to get up", 86, { pronominal: true, spelling: "e-grave" }),
  v("to sit down", 87, {
    inf: "asseoir", group: "irr", pronominal: true, present: ["assieds", "assieds", "assied", "asseyons", "asseyez", "asseyent"], pp: "assis", futur: "assiér",
    alts: [{ present: ["assois", "assois", "assoit", "assoyons", "assoyez", "assoient"], futur: "assoir" }, { inf: "assoir" }],
  }),
  v("to remember", 88, { ...prefixed("sou", VENIR), pronominal: true }),
  er("appeler", "to be called", 89, { pronominal: true, spelling: "double" }),
  er("coucher", "to go to bed", 90, { pronominal: true }),
  er("décider", "to decide", 91),
  v("to please", 92, {
    inf: "plaire", group: "irr", present: ["plais", "plais", "plaît", "plaisons", "plaisez", "plaisent"], pp: "plu",
    alts: [{ present: ["plais", "plais", "plait", "plaisons", "plaisez", "plaisent"] }],
  }),
  er("arrêter", "to stop", 93),
  er("jeter", "to throw (away)", 94, { spelling: "double" }),
  er("employer", "to use, to employ", 95, { spelling: "y-i" }),
  v("to sell", 96, { inf: "vendre", group: "re" }),
  v("to fear", 97, { inf: "craindre", group: "irr", present: ["crains", "crains", "craint", "craignons", "craignez", "craignent"], pp: "craint" }),
  v("to laugh", 98, { inf: "rire", group: "irr", present: ["ris", "ris", "rit", "rions", "riez", "rient"], pp: "ri" }),
  v("to be born", 99, {
    inf: "naître", group: "irr", aux: "être", present: ["nais", "nais", "naît", "naissons", "naissez", "naissent"], pp: "né",
    alts: [{ inf: "naitre", present: ["nais", "nais", "nait", "naissons", "naissez", "naissent"], futur: "naitr" }],
  }),
  er("rencontrer", "to meet", 100),
];

/** The infinitive as shown: "se lever", "s'asseoir". */
export function displayInfinitive(d: VerbDef): string {
  if (!d.pronominal) return d.inf;
  return /^[aeiouyhàâéèêîô]/i.test(d.inf) ? `s'${d.inf}` : `se ${d.inf}`;
}

/** The permanent id: the infinitive without accents, spaces or apostrophes ("s-asseoir"). */
export function verbSlug(d: VerbDef): string {
  return displayInfinitive(d)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[' ]/g, "-")
    .toLowerCase();
}
