// Where the exercise player's scores go. With `record` false (common mistakes and dialogues) every
// method does nothing and the store is never touched: nothing is read, written or synced.
// Pure (the store is passed in), so lib/exercise-recorder.test.ts checks it under plain Node.
import type { AnswerStatus } from "./check-answer.ts";
import type { LessonProgress, progressStore } from "./progress.ts";

export type RecorderStore = Pick<typeof progressStore, "recordAttempt" | "recordRun" | "getLessonProgress" | "subscribe">;

export function exerciseRecorder(record: boolean, store: RecorderStore, lessonId: string) {
  return {
    attempt(exerciseId: string, status: AnswerStatus) {
      if (record) store.recordAttempt(exerciseId, status);
    },
    /** A finished full run; resolves to the new best score, or null when nothing is saved. */
    run(score: number, total: number): Promise<LessonProgress | null> {
      return record ? store.recordRun(lessonId, score, total) : Promise.resolve(null);
    },
    /** Calls `onBest` with the best score now and after every change; returns the unsubscribe. */
    watch(onBest: (progress: LessonProgress | null) => void): () => void {
      if (!record) return () => {};
      let active = true;
      const load = () =>
        store.getLessonProgress(lessonId).then((progress) => {
          if (active) onBest(progress);
        });
      void load();
      const unsubscribe = store.subscribe(() => void load());
      return () => {
        active = false;
        unsubscribe();
      };
    },
  };
}
