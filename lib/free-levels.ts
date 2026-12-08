// Which levels are free. Its own module, with no imports, so client code and the review server
// actions can use it without lib/lessons.ts (which reads the content folder from disk).

/**
 * Free levels are readable without signing in. Everything else, including any level added
 * later, needs a Google sign-in (default deny). Accepts "A1" or the URL slug "a1".
 */
const FREE_LEVELS: readonly string[] = ["a1", "a2"];
export function isFreeLevel(level: string): boolean {
  return FREE_LEVELS.includes(String(level).toLowerCase());
}

/**
 * Free sample lessons (Prompt 132): one full lesson at B1, B2, C1 and C2, readable without signing
 * in, exercises and vocab included. Lesson ids, which never change; they keep their course position.
 */
export const SAMPLE_LESSONS: readonly string[] = ["b1-expressing-opinions", "b2-nuancing-opinions", "c1-passe-simple", "c2-advanced-false-friends"];
export function isSampleLesson(lessonId: string): boolean {
  return SAMPLE_LESSONS.includes(lessonId);
}

/** A lesson anyone can read in full: every lesson of a free level, and the sample lessons. */
export function isFreeLesson(lesson: { id: string; level: string }): boolean {
  return isFreeLevel(lesson.level) || isSampleLesson(lesson.id);
}
