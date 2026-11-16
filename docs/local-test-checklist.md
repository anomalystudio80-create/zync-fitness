# Local device checklist (not performed in this pass)

None of the rows below were run on a physical iPhone, TestFlight, or App
Store account. They are for Pedro after store / RevenueCat setup.

## Not performed

- [ ] Apple sign-in on a real iPhone (including revoke-token review)
- [ ] Onboarding → first protocol → start workout → finish → return next day
- [ ] Language switch EN ↔ ES across Auth, onboarding, Today, Coach, Fuel, paywall
- [ ] Purchase, restore, cancel, expiry against a real App Store offering
- [ ] Account deletion + Apple token revocation
- [ ] Offline / airplane-mode paths on device
- [ ] Production / TestFlight build

## Suggested iPhone pass

1. Fresh install, Sign in with Apple, agree to Privacy/Terms.
2. Onboarding: sex, goal, level, equipment. Confirm a 3-day protocol appears
   without paying.
3. Today: one primary Start. Log a set, rest timer, Finish. Flex recap uses
   logged lifts only.
4. Return the next local morning: Resume vs Start, previous numbers on lifts.
5. Adjust: 20 minutes, missed yesterday, unavailable equipment — confirm
   preview. Missed yesterday must skip yesterday and move/keep the remaining
   pending session, never log rest as completed. History ids stay; today is
   not stacked onto an active or completed workout.
6. After Finish, Today shows a recap with a next step on the primary card
   (not only inside the share sheet). Progress shows this week's recap
   (Sunday–Saturday, local dates) with a next step or honest baseline.
7. Coach: 3 free messages, then paywall. ES replies if language is Spanish.
8. Fuel: `pollo, arroz` estimates; unknown foods show “kcal unknown”, not 0;
   save stays disabled until kcal is entered. `agua` is a known 0. `un poco
   de pollo` asks for kcal.
9. Paywall: no buy button until an offering loads. Restore. After purchase,
   Coach unlimited. After cancel, access until expiry.
10. Profile: delete account. Confirm Apple token revocation is still an
   outstanding App Review item if not already implemented in production.

## Ran locally in source (no device)

See the agent report: `npm test`, `npx tsc --noEmit`. Fixture-only. No
production build, no live migration, no `.env` edits.
