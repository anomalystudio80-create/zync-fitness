/**
 * Shared types for the Zync end-to-end exam.
 *
 * Checks describe *desired* product behavior. A throw is a FAIL on this
 * branch — the runner still prints the full scorecard.
 */

export type CheckDef = {
  id: string;
  name: string;
  run: () => Promise<void> | void;
  /** Shown on FAIL when a known open PR / in-flight fix already targets this. */
  knownIssue?: string;
};

export type ExamArea = {
  id: string;
  name: string;
  checks: CheckDef[];
};

export type CheckResult = {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
  knownIssue?: string;
};

export type AreaResult = {
  id: string;
  name: string;
  checks: CheckResult[];
  passed: number;
  failed: number;
  pass: boolean;
};

export function fail(message: string): never {
  throw new Error(message);
}

export function expect(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message);
}

export async function runArea(area: ExamArea): Promise<AreaResult> {
  const checks: CheckResult[] = [];
  for (const check of area.checks) {
    try {
      await check.run();
      checks.push({
        id: check.id,
        name: check.name,
        pass: true,
        detail: "",
        knownIssue: check.knownIssue,
      });
    } catch (error) {
      checks.push({
        id: check.id,
        name: check.name,
        pass: false,
        detail: error instanceof Error ? error.message : String(error),
        knownIssue: check.knownIssue,
      });
    }
  }
  const passed = checks.filter((row) => row.pass).length;
  const failed = checks.length - passed;
  return {
    id: area.id,
    name: area.name,
    checks,
    passed,
    failed,
    pass: failed === 0,
  };
}
