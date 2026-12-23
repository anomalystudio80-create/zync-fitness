import { expect, type ExamArea } from "../harness.ts";
import { expectSrcMatch, expectSrcNoMatch, readSrc } from "../source.ts";

export const referralsArea: ExamArea = {
  id: "10",
  name: "Creator Referral / Attribution",
  checks: [
    {
      id: "10.1",
      name: "Referral module normalizes codes, parses deep links, and persists locally",
      run() {
        const src = readSrc("src/lib/referrals.ts");
        expect(/export function normalizeReferralCode\(/.test(src), "normalizeReferralCode is missing");
        expect(/export function extractReferralCodeFromUrl\(/.test(src), "extractReferralCodeFromUrl is missing");
        expect(/zync:\/\/ref\//.test(src) && /\?ref=/.test(src) && /\?code=/.test(src), "deep-link parsers dropped ref path or query");
        expect(/REFERRAL_CODE_KEY = "zync\.referral\.code"/.test(src), "storage key drifted from app convention");
        expect(/AsyncStorage\.setItem\(REFERRAL_CODE_KEY/.test(src), "codes are not persisted in AsyncStorage");
        expect(/export function attachReferralDeepLinks\(/.test(src), "deep-link listener helper missing");
        expect(!/JULIAN|PEDRO/.test(src), "referral module hardcoded a specific creator code");
      },
    },
    {
      id: "10.2",
      name: "RevenueCat creator_code attribute sync + guarded App Store redemption",
      run() {
        const src = readSrc("src/lib/referrals.ts");
        expect(/CREATOR_CODE_ATTRIBUTE = "creator_code"/.test(src), "creator_code attribute name drifted");
        expect(/setAttributes\(\{ \[CREATOR_CODE_ATTRIBUTE\]:/.test(src), "setAttributes does not sync creator_code");
        expect(/export async function presentOfferCodeRedemption\(/.test(src), "presentOfferCodeRedemption missing");
        expect(/isExpoGo/.test(src) && /isMock/.test(src) && /platform !== "ios"/.test(src) || /platform === "ios"/.test(src), "redemption guard dropped Expo Go / mock / non-iOS");

        const provider = readSrc("src/lib/subscription/index.tsx");
        expect(/presentOfferCodeRedemption/.test(provider), "subscription provider does not expose presentOfferCodeRedemption");
        expect(/Purchases\.setAttributes/.test(provider) || /syncCreatorCodeAttribute\(code, Purchases\)/.test(provider), "provider does not push creator_code to RevenueCat");
        expect(/attachReferralDeepLinks\(Linking/.test(provider), "provider dropped deep-link capture");
        expect(/getInitialURL/.test(provider) || /attachReferralDeepLinks/.test(provider), "cold-start URL capture missing");
        expect(/applyCreatorCode/.test(provider) && /appliedCreatorCode/.test(provider), "provider dropped apply/applied creator code");
      },
    },
    {
      id: "10.3",
      name: "Paywall, custom-routine paywall, and Profile open CreatorCodeSheet in LatAm Spanish",
      run() {
        expectSrcMatch(
          "src/screens/PaywallScreen.tsx",
          /CreatorCodeSheet/,
          "PaywallScreen dropped CreatorCodeSheet",
        );
        expectSrcMatch(
          "src/screens/CustomRoutinePaywallScreen.tsx",
          /CreatorCodeSheet/,
          "CustomRoutinePaywallScreen dropped CreatorCodeSheet",
        );
        expectSrcMatch(
          "app/(tabs)/profile.tsx",
          /CreatorCodeSheet/,
          "Profile dropped CreatorCodeSheet",
        );
        expectSrcMatch(
          "src/screens/PaywallScreen.tsx",
          /CreatorCodeLink/,
          "PaywallScreen dropped the creator-code entry",
        );
        expectSrcMatch(
          "src/screens/CustomRoutinePaywallScreen.tsx",
          /CreatorCodeLink/,
          "custom-routine paywall dropped the creator-code entry",
        );
        expectSrcMatch(
          "app/(tabs)/profile.tsx",
          /creator\.prompt/,
          "Profile dropped ¿Tienes código de creador?",
        );
        const es = readSrc("src/i18n/es.ts");
        expect(/prompt: "¿Tienes código de creador\?"/.test(es), "ES prompt drifted");
        expect(/redeemStore: "Canjear código de oferta en App Store"/.test(es), "ES App Store redemption copy drifted");
        expect(/applied: "Código aplicado: \{\{code\}\}"/.test(es), "ES applied badge drifted");
        const sheet = readSrc("src/components/referrals/CreatorCodeSheet.tsx");
        expect(/creator\.redeemStore/.test(sheet), "sheet dropped App Store redemption");
        expect(/presentOfferCodeRedemption/.test(sheet), "sheet does not call presentOfferCodeRedemption");
        expect(/creator\.applied/.test(sheet), "sheet dropped the applied badge");
        expectSrcNoMatch(
          "src/components/referrals/CreatorCodeSheet.tsx",
          /JULIAN|PEDRO/,
          "CreatorCodeSheet hardcoded a specific creator code",
        );
      },
    },
    {
      id: "10.4",
      name: "Webhook falls back to subscriber_attributes.creator_code; registry SQL is local-only",
      run() {
        const parser = readSrc("src/lib/subscription/revenuecatWebhook.ts");
        expect(/creatorCodeFromAttributes/.test(parser), "parser dropped subscriber_attributes.creator_code");
        expect(/code_source: event\.offerCode \? "event" : event\.creatorCode \? "attribute"/.test(parser), "attribute code_source missing");
        const webhook = readSrc("supabase/functions/revenuecat-webhook/index.ts");
        expect(/subscriber_attributes\.creator_code/.test(webhook) || /"attribute"/.test(webhook), "live webhook does not mention attribute fallback");
        expect(/\.in\("code_source", \["event", "attribute"\]\)/.test(webhook), "inheritance lookup ignores attribute-sourced rows");

        const sql = readSrc("supabase/migrations/20261222001000_creator_referral_registry.sql");
        expect(/NOT APPLIED LIVE/.test(sql), "creator registry migration is not marked local-only");
        expect(/create table if not exists public\.creators/.test(sql), "creators table missing");
        expect(/create or replace view public\.creator_payout_summary/.test(sql), "creator_payout_summary missing");
        expect(/left join public\.referral_code_stats/.test(sql), "payout view must join existing referral_code_stats");
        expect(/enable row level security/.test(sql), "creators RLS missing");
        expect(!/insert into public\.creators/i.test(sql), "registry SQL seeds a specific creator — keep it empty");
        expect(/revoke all on table public\.creators from public, anon, authenticated/.test(sql), "creators is not service-role only");
      },
    },
  ],
};
