/**
 * Free Coach remaining banner vs exhausted chat notice.
 *
 * Dec 19 gym bug: "Te quedan 1 mensajes gratis" showed at the same time as
 * "Ya usaste tus mensajes gratis" because the remaining banner ignored the
 * 0/exhausted threshold and the client count could lag a server 402.
 */

export type CoachQuotaBanner =
  | { kind: "remaining"; count: number }
  | { kind: "hidden" };

export function coachQuotaBannerState(input: {
  isPremium: boolean;
  remaining: number;
  exhaustedNotice?: boolean;
}): CoachQuotaBanner {
  if (input.isPremium) return { kind: "hidden" };
  if (input.exhaustedNotice) return { kind: "hidden" };
  if (!Number.isFinite(input.remaining) || input.remaining <= 0) {
    return { kind: "hidden" };
  }
  return { kind: "remaining", count: Math.floor(input.remaining) };
}

export function coachRemainingCopy(count: number, language: "en" | "es"): string {
  if (language === "es") {
    return count === 1
      ? "Te queda 1 mensaje gratis con el Coach"
      : `Te quedan ${count} mensajes gratis con el Coach`;
  }
  return count === 1
    ? "1 free Coach message left"
    : `${count} free Coach messages left`;
}

export function isCoachExhaustedNotice(text: string, exhaustedCopy: string): boolean {
  return text.trim() === exhaustedCopy.trim();
}
