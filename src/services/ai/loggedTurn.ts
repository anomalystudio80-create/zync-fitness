import { formatExerciseVolume } from "@/lib/exerciseLog";
import type { TrainerTurn } from "@/services/ai/types";
import type { LoggedSession } from "@/services/sessionLog";

/**
 * Hidden user turn so the next model call sees the actual log, not only the
 * proposal JSON from before Finish.
 */
export function loggedSessionTurn(result: LoggedSession): TrainerTurn {
  const { workout, streak } = result;
  const rest = workout.type === "Active Recovery";
  const lifts =
    workout.exercises.length === 0
      ? "  (no lifts)"
      : workout.exercises
          .map(
            (exercise) =>
              `  - ${exercise.exercise_name}: ${formatExerciseVolume(exercise)}`,
          )
          .join("\n");
  const feel = workout.user_feedback
    ? `Felt: ${workout.user_feedback}.`
    : "No session rating.";

  return {
    role: "user",
    content: [
      "[App state — the athlete did not type this. Today's session is now logged.]",
      rest ? "Type: Active Recovery (rest check-in)." : "Type: Workout.",
      `Date: ${workout.date}. Streak day ${streak.current_streak}${
        streak.incremented ? " (incremented)" : " (already counted today)"
      }.`,
      feel,
      "Logged lifts:",
      lifts,
      "Do not propose another session unless they explicitly ask to change the log. Talk about this work.",
    ].join("\n"),
  };
}

export function rememberLoggedSession(
  history: TrainerTurn[],
  result: LoggedSession,
  maxTurns = 24,
): TrainerTurn[] {
  return [...history, loggedSessionTurn(result)].slice(-maxTurns);
}
