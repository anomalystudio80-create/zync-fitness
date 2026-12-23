import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import AsyncStorage from "@react-native-async-storage/async-storage";
import en from "../src/i18n/en.ts";
import es from "../src/i18n/es.ts";
import {
  attachReferralDeepLinks,
  captureReferralFromUrl,
  canPresentOfferCodeRedemption,
  clearStoredReferralCode,
  CREATOR_CODE_ATTRIBUTE,
  extractReferralCodeFromUrl,
  loadStoredReferralCode,
  normalizeReferralCode,
  presentOfferCodeRedemption,
  REFERRAL_CODE_KEY,
  saveReferralCode,
  syncCreatorCodeAttribute,
  syncStoredReferralAttribute,
} from "../src/lib/referrals.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

test("normalizeReferralCode trims, uppercases, strips whitespace, and rejects junk", () => {
  assert.equal(normalizeReferralCode("  fit-crew_1  "), "FIT-CREW_1");
  assert.equal(normalizeReferralCode("ab c"), "ABC");
  assert.equal(normalizeReferralCode("abc"), "ABC");
  assert.equal(normalizeReferralCode("a".repeat(24)), "A".repeat(24));
  assert.equal(normalizeReferralCode("ab"), null);
  assert.equal(normalizeReferralCode("a".repeat(25)), null);
  assert.equal(normalizeReferralCode(""), null);
  assert.equal(normalizeReferralCode("   "), null);
  assert.equal(normalizeReferralCode("bad code!"), null);
  assert.equal(normalizeReferralCode("has.dot"), null);
  assert.equal(normalizeReferralCode("pct%off"), null);
  assert.equal(normalizeReferralCode("x/y"), null);
});

test("extractReferralCodeFromUrl reads zync://ref/<CODE> and query params", () => {
  assert.equal(extractReferralCodeFromUrl("zync://ref/fit-crew"), "FIT-CREW");
  assert.equal(extractReferralCodeFromUrl("zync://ref/fit_crew_01?x=1"), "FIT_CREW_01");
  assert.equal(extractReferralCodeFromUrl("https://zyncprotocol.com/ref/fit-crew"), "FIT-CREW");
  assert.equal(extractReferralCodeFromUrl("https://zyncprotocol.com/?ref=fit-crew"), "FIT-CREW");
  assert.equal(extractReferralCodeFromUrl("zync://paywall?code=fit-crew"), "FIT-CREW");
  assert.equal(extractReferralCodeFromUrl("zync://open?ref=fit-crew"), "FIT-CREW");
  assert.equal(extractReferralCodeFromUrl("https://zyncprotocol.com/app?code=abc"), "ABC");
  assert.equal(extractReferralCodeFromUrl(""), null);
  assert.equal(extractReferralCodeFromUrl("zync://today"), null);
  assert.equal(extractReferralCodeFromUrl("zync://ref/ab"), null);
  assert.equal(extractReferralCodeFromUrl("https://example.com/?ref=nope!"), null);
});

test("local persistence survives until purchase (AsyncStorage)", async () => {
  await AsyncStorage.clear();
  assert.equal(await loadStoredReferralCode(), null);
  assert.equal(await saveReferralCode("  fit-crew  "), "FIT-CREW");
  assert.equal(await AsyncStorage.getItem(REFERRAL_CODE_KEY), "FIT-CREW");
  assert.equal(await loadStoredReferralCode(), "FIT-CREW");
  assert.equal(await saveReferralCode("nope!"), null);
  assert.equal(await loadStoredReferralCode(), "FIT-CREW");
  assert.equal(await captureReferralFromUrl("zync://ref/new-code"), "NEW-CODE");
  assert.equal(await loadStoredReferralCode(), "NEW-CODE");
  await clearStoredReferralCode();
  assert.equal(await loadStoredReferralCode(), null);
});

test("deep-link listener captures without routing", async () => {
  await AsyncStorage.clear();
  const captured: string[] = [];
  let initial: string | null = "zync://ref/cold-start";
  const handlers: Array<(event: { url: string }) => void> = [];
  const stop = attachReferralDeepLinks(
    {
      getInitialURL: async () => initial,
      addEventListener: (_event, handler) => {
        handlers.push(handler);
        return { remove: () => undefined };
      },
    },
    (code) => captured.push(code),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await loadStoredReferralCode(), "COLD-START");
  assert.deepEqual(captured, ["COLD-START"]);
  handlers[0]!({ url: "https://zyncprotocol.com/?ref=warm-link" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await loadStoredReferralCode(), "WARM-LINK");
  assert.deepEqual(captured, ["COLD-START", "WARM-LINK"]);
  stop();
});

test("RevenueCat subscriber attribute sync uses creator_code", async () => {
  const calls: Record<string, string>[] = [];
  await syncCreatorCodeAttribute("  fit-crew  ", {
    setAttributes: async (attrs) => {
      calls.push(attrs);
    },
  });
  assert.deepEqual(calls, [{ [CREATOR_CODE_ATTRIBUTE]: "FIT-CREW" }]);
  await AsyncStorage.clear();
  await saveReferralCode("stored-one");
  const stored = await syncStoredReferralAttribute({
    setAttributes: async (attrs) => {
      calls.push(attrs);
    },
  });
  assert.equal(stored, "STORED-ONE");
  assert.deepEqual(calls[1], { creator_code: "STORED-ONE" });
  const skipped: Record<string, string>[] = [];
  await syncCreatorCodeAttribute("!!", { setAttributes: async (attrs) => skipped.push(attrs) });
  assert.equal(skipped.length, 0);
});

test("presentOfferCodeRedemption is guarded on Expo Go, mock, and non-iOS", async () => {
  assert.equal(canPresentOfferCodeRedemption({ platform: "ios" }), true);
  assert.equal(canPresentOfferCodeRedemption({ platform: "ios", isExpoGo: true }), false);
  assert.equal(canPresentOfferCodeRedemption({ platform: "ios", isMock: true }), false);
  assert.equal(canPresentOfferCodeRedemption({ platform: "android" }), false);
  assert.equal(canPresentOfferCodeRedemption({ platform: "web" }), false);

  let opened = 0;
  await presentOfferCodeRedemption({
    platform: "ios",
    present: async () => {
      opened += 1;
    },
  });
  assert.equal(opened, 1);

  await assert.rejects(
    () =>
      presentOfferCodeRedemption({
        platform: "ios",
        isExpoGo: true,
        present: async () => {
          opened += 1;
        },
      }),
    /OFFER_REDEMPTION_UNAVAILABLE/,
  );
  await assert.rejects(
    () =>
      presentOfferCodeRedemption({
        platform: "android",
        present: async () => {
          opened += 1;
        },
      }),
    /OFFER_REDEMPTION_UNAVAILABLE/,
  );
  assert.equal(opened, 1);
});

test("storage key matches app convention and module is code-agnostic", () => {
  assert.equal(REFERRAL_CODE_KEY, "zync.referral.code");
  const src = read("src/lib/referrals.ts");
  assert.match(src, /zync\.referral\.code/);
  assert.match(src, /creator_code/);
  assert.doesNotMatch(src, /JULIAN|PEDRO|ANOMALY/i);
  assert.doesNotMatch(read("src/components/referrals/CreatorCodeSheet.tsx"), /JULIAN|PEDRO/i);
});

test("LatAm Spanish creator copy is the in-app source of truth", () => {
  const esCreator = (es as { creator: Record<string, string> }).creator;
  const enCreator = (en as { creator: Record<string, string> }).creator;
  assert.equal(esCreator.prompt, "¿Tienes código de creador?");
  assert.equal(esCreator.redeemStore, "Canjear código de oferta en App Store");
  assert.match(esCreator.applied, /Código aplicado: \{\{code\}\}/);
  assert.notEqual(esCreator.prompt, enCreator.prompt);
  assert.notEqual(esCreator.hint, enCreator.hint);
});
