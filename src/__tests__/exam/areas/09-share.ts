import { CLASSIFICATION_VERSION } from "@/lib/muscleIntelligence/versions";
import {
  buildWorkoutShareCard,
  SHARE_BRAND,
  STORY_SIZE,
} from "@/lib/shareCard";
import { expect, type ExamArea } from "../harness.ts";
import { expectSrcMatch, expectSrcNoMatch, readSrc } from "../source.ts";
import { lift, workout } from "../../../../tests/fixtures.ts";

export const shareArea: ExamArea = {
  id: "9",
  name: "Shareable Body Map Story Card",
  checks: [
    {
      id: "9.1",
      name: "Data builder produces volume, activations, PRs, and branding without duplicating classification",
      run() {
        const prior = workout({
          id: "w-old",
          status: "Completed",
          date: "2026-12-10",
          exercises: [
            lift({
              id: "ex-old",
              exercise_name: "Barbell Bench Press",
              sets: 3,
              reps: 8,
              weight_used: 80,
            }),
          ],
        });
        const current = workout({
          id: "w-now",
          status: "Completed",
          date: "2026-12-22",
          exercises: [
            lift({
              id: "ex-bench",
              exercise_name: "Barbell Bench Press",
              sets: 3,
              reps: 8,
              weight_used: 90,
            }),
            lift({
              id: "ex-custom",
              exercise_name: "Landmine Twist Press",
              sets: 4,
              reps: 10,
              weight_used: 20,
              primaryMuscle: "chest",
            }),
          ],
        });
        const card = buildWorkoutShareCard({
          workout: current,
          title: "Push",
          priorWorkouts: [prior],
        });
        expect(card.title === "Push", `title is ${card.title}`);
        expect(card.volumeKg === 3 * 8 * 90 + 4 * 10 * 20, `volume ${card.volumeKg}`);
        expect(card.targeted.includes("chest"), "custom primaryMuscle did not light chest");
        expect(card.prs.length === 1, `expected one PR, got ${card.prs.length}`);
        expect(card.brand.domain === "zyncprotocol.com", "brand domain missing");
        expect(card.brand.tagline === SHARE_BRAND.tagline, "brand tagline missing");
        expect(STORY_SIZE.width === 1080 && STORY_SIZE.height === 1920, "story size is not 1080×1920");

        const src = readSrc("src/lib/shareCard.ts");
        expect(/resolveIdentity/.test(src), "builder dropped resolveIdentity");
        expect(/FACE_DRAWN/.test(src), "builder dropped bodyMap FACE_DRAWN");
        expect(!/CLASSIFICATION_REGISTRY/.test(src), "builder reimplemented classification");
        expect(
          CLASSIFICATION_VERSION === "muscle-class-1.0.0",
          `classification bumped to ${CLASSIFICATION_VERSION}`,
        );
      },
    },
    {
      id: "9.2",
      name: "9:16 card + Compartir en Stories sheet stay wired to capture/share packages",
      run() {
        expectSrcMatch(
          "src/components/share/WorkoutShareCard.tsx",
          /aspectRatio:\s*STORY_SIZE\.ratio/,
          "WorkoutShareCard must be a 9:16 story card",
        );
        expectSrcMatch(
          "src/components/share/WorkoutShareCard.tsx",
          /ShareBodyMap/,
          "WorkoutShareCard must reuse the Body Map compositor",
        );
        expectSrcMatch(
          "src/components/share/WorkoutShareSheet.tsx",
          /shareStory\.shareStories/,
          "sheet is missing Compartir en Stories",
        );
        expectSrcMatch(
          "src/components/share/WorkoutShareSheet.tsx",
          /shareStory\.showWeights/,
          "sheet is missing Mostrar pesos",
        );
        expectSrcMatch(
          "src/components/share/WorkoutShareSheet.tsx",
          /shareStoryImage/,
          "sheet must export a PNG through shareStoryImage",
        );
        const pkg = readSrc("package.json");
        expect(/react-native-view-shot/.test(pkg), "react-native-view-shot missing from package.json");
        expect(/expo-sharing/.test(pkg), "expo-sharing missing from package.json");
        expectSrcMatch(
          "src/services/shareCard.ts",
          /export async function shareStoryImage/,
          "shareStoryImage helper missing",
        );
      },
    },
    {
      id: "9.3",
      name: "Compartir is wired on post-workout complete and Progress history",
      run() {
        expectSrcMatch(
          "src/components/session/WorkoutCompleteModal.tsx",
          /WorkoutShareSheet/,
          "WorkoutCompleteModal dropped the story sheet",
        );
        expectSrcMatch(
          "src/components/session/WorkoutCompleteModal.tsx",
          /complete\.share/,
          "post-workout Compartir button missing",
        );
        expectSrcMatch(
          "app/(tabs)/index.tsx",
          /workout=\{todaySession\}/,
          "Today must pass the finished session into WorkoutCompleteModal",
        );
        expectSrcMatch(
          "app/(tabs)/progress.tsx",
          /shareStory\.share/,
          "Progress history is missing Compartir",
        );
        expectSrcMatch(
          "app/(tabs)/progress.tsx",
          /WorkoutShareSheet/,
          "Progress history dropped WorkoutShareSheet",
        );
        expectSrcNoMatch(
          "src/lib/muscleIntelligence/versions.ts",
          /muscle-class-1\.[1-9]/,
          "do not bump muscle-class-1.0.0 on this track",
        );
      },
    },
  ],
};
