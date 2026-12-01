// Words shown on reading pages (docs/plans/reading.md, section 4): the text types in French and the
// length line. No runtime imports, so client components may use it.
import type { TextType } from "./reading.ts";

export const TEXT_TYPE_LABELS: Record<TextType, string> = {
  story: "Récit",
  email: "Courriel",
  message: "Message",
  notice: "Affiche",
  advert: "Annonce",
  letter: "Lettre",
  article: "Article",
  opinion: "Point de vue",
  interview: "Entretien",
  blog: "Blog",
};

/** The id of a text's paragraph N, which the questions' "Voir le §N" links point to. */
export const paragraphAnchor = (n: number) => `paragraphe-${n}`;

/** About 150 words a minute for a learner, rounded up: "159 mots · environ 2 min". */
export function lengthLine(words: number): string {
  return `${words} mots · environ ${Math.max(1, Math.ceil(words / 150))} min`;
}
