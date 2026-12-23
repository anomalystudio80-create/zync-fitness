/**
 * Zync full-app exam entry.
 *
 *   npm run exam
 *
 * Prints a per-area PASS/FAIL scorecard against the current checkout.
 * Exit 1 if any check fails. Does not run as part of `npm test`.
 */

import { runArea, type AreaResult } from "./harness.ts";
import { routinesArea } from "./areas/01-routines.ts";
import { workoutArea } from "./areas/02-workout.ts";
import { muscleArea } from "./areas/03-muscle.ts";
import { fuelArea } from "./areas/04-fuel.ts";
import { authArea } from "./areas/05-auth.ts";
import { deletionArea } from "./areas/06-deletion.ts";
import { subscriptionArea } from "./areas/07-subscription.ts";
import { coachArea } from "./areas/08-coach.ts";
import { shareArea } from "./areas/09-share.ts";
import { referralsArea } from "./areas/10-referrals.ts";

const AREAS = [
  routinesArea,
  workoutArea,
  muscleArea,
  fuelArea,
  authArea,
  deletionArea,
  subscriptionArea,
  coachArea,
  shareArea,
  referralsArea,
];

const bold = (text: string) => `\x1b[1m${text}\x1b[0m`;
const green = (text: string) => `\x1b[32m${text}\x1b[0m`;
const red = (text: string) => `\x1b[31m${text}\x1b[0m`;
const dim = (text: string) => `\x1b[2m${text}\x1b[0m`;
const yellow = (text: string) => `\x1b[33m${text}\x1b[0m`;

function mark(pass: boolean): string {
  return pass ? green("PASS") : red("FAIL");
}

function printArea(result: AreaResult): void {
  const tally = `${result.passed}/${result.passed + result.failed}`;
  console.log("");
  console.log(
    ` ${mark(result.pass)}  ${bold(`${result.id}. ${result.name}`)}  ${dim(tally)}`,
  );
  for (const check of result.checks) {
    const icon = check.pass ? green("  ✓") : red("  ✗");
    console.log(`${icon}  ${check.name}`);
    if (!check.pass && check.detail) {
      for (const line of check.detail.split("\n")) {
        console.log(dim(`       ${line}`));
      }
    }
    if (!check.pass && check.knownIssue) {
      console.log(yellow(`       known: ${check.knownIssue}`));
    }
  }
}

function printScorecard(results: AreaResult[]): void {
  const areaPass = results.filter((row) => row.pass).length;
  const areaFail = results.length - areaPass;
  const checkPass = results.reduce((sum, row) => sum + row.passed, 0);
  const checkFail = results.reduce((sum, row) => sum + row.failed, 0);

  console.log("");
  console.log(bold("────────────────────────────────────────────────────────"));
  console.log(bold(" SCORECARD"));
  console.log(bold("────────────────────────────────────────────────────────"));
  const nameWidth = Math.max(...results.map((row) => `${row.id}. ${row.name}`.length));
  for (const row of results) {
    const label = `${row.id}. ${row.name}`.padEnd(nameWidth);
    const tally = `${String(row.passed).padStart(2)}/${row.passed + row.failed}`;
    console.log(`  ${mark(row.pass)}  ${label}  ${tally}`);
  }
  console.log("");
  console.log(
    `  Areas   ${areaPass} PASS / ${areaFail} FAIL`,
  );
  console.log(
    `  Checks  ${checkPass} PASS / ${checkFail} FAIL`,
  );
  console.log(bold("────────────────────────────────────────────────────────"));
  if (checkFail > 0) {
    console.log(
      dim(
        " Exam asserts desired product behavior. FAIL means this checkout does not meet it.",
      ),
    );
  }
}

async function main(): Promise<number> {
  console.log(bold("ZYNC END-TO-END EXAM"));
  console.log(dim(" Target: cursor/body-map-redesign-6ae2  ·  npm run exam"));
  console.log(dim(" Production app code is not modified. Failures are honest."));

  const results: AreaResult[] = [];
  for (const area of AREAS) {
    const result = await runArea(area);
    results.push(result);
    printArea(result);
  }
  printScorecard(results);

  return results.some((row) => !row.pass) ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
