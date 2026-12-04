# Zync security hardening — prepared 2026-11-20 (NOT deployed)

Everything below is local only. Nothing has been deployed, pushed, or committed.

## 1. Deploy commands (run only after Pedro approves)

Run from `~/Desktop/FitnessApp`:

```bash
supabase functions deploy trainer --project-ref angzflgdzakdhjmvhqoo
supabase functions deploy zync-ai --project-ref angzflgdzakdhjmvhqoo
supabase functions deploy delete-account --project-ref angzflgdzakdhjmvhqoo
# revenuecat-webhook: only once the premium migration + RevenueCat setup are approved
supabase functions deploy revenuecat-webhook --no-verify-jwt --project-ref angzflgdzakdhjmvhqoo
```

Website headers (Cloudflare Worker `zync-website`, assets = ../FitnessApp/web):

```bash
cd ~/Desktop/zync-site && npx wrangler deploy
```

App-side changes (rest-day guard in the Coach UI, optional Apple revoke prompt)
ship only with a new EAS build + App Store review.

## 2. Secrets (names only)

No new secret is required for the hardening itself.

Optional, Apple token revocation on account deletion (feature flag = all three present):

| Name | What it is |
| --- | --- |
| `APPLE_TEAM_ID` | Apple Developer Team ID (10 chars) |
| `APPLE_KEY_ID` | Key ID of a .p8 key that has **Sign in with Apple** enabled |
| `APPLE_SIGNIN_PRIVATE_KEY` | Full contents of that .p8 file |
| `APPLE_CLIENT_ID` (optional) | Defaults to `com.zyncprotocol.app` |

Set them with `supabase secrets set --env-file <file> --project-ref angzflgdzakdhjmvhqoo`
from a temp file (never paste on the command line). Then build the app with the
non-secret env var `EXPO_PUBLIC_APPLE_REVOKE=1` (EAS environment variable).

Optional non-secret: `CORS_EXTRA_ORIGINS` (comma-separated https origins) if a
staging site ever needs to call the functions from a browser.

## 3. Supabase Auth — recommended dashboard settings (do NOT change yet)

Dashboard → Authentication.

1. **Minimum password length: 8** (Sign In / Providers → Email). Existing
   users keep their current passwords; it applies to new sign-ups and password changes.
   Also consider "Password requirements: letters and digits".
2. **Leaked password protection (HaveIBeenPwned)**: only on the **Pro plan**.
   The project is on Free, so this toggle is unavailable until an upgrade.
3. **Confirm email: ON** — recommended, but read the App Review warning below first.
   - The app already handles it (`signUp` shows "Account created. Confirm your
     email address, then sign in.").
   - Set Site URL / Redirect URLs (URL Configuration) to `https://zyncprotocol.com`
     so the confirmation link lands somewhere real, and customise the email template.
   - Free plan uses Supabase's built-in mailer (very low hourly limit). Add custom
     SMTP (e.g. Resend) before turning this on, or sign-ups will stall.
4. **CAPTCHA (hCaptcha / Turnstile): NOT yet.** Turning it on makes every email
   sign-up / sign-in require a captcha token. The iOS app does not send one today,
   so email sign-in would break for everyone. It needs an app update first.
5. Keep **Rate limits** at defaults or lower; turn on **Secure password change**.

### App Review demo account warning

The App Review demo account already exists and is already confirmed, so
"Confirm email" does not lock it out. But:
- Never delete/recreate it after confirmations are on without confirming it by hand
  (Dashboard → Users → … → Confirm).
- If its password is shorter than 8 characters, it still works for sign-in, but
  if you ever reset it you must pick 8+.
- Do not enable CAPTCHA before an app build that supports it, or App Review
  will fail to sign in.

## 4. What changed in the functions

- All functions: CORS limited to https://zyncprotocol.com and https://www;
  requests without an Origin header (the iOS app, RevenueCat) keep working;
  other browser origins get 403. Generic error messages; details only in logs.
- Body caps: trainer 96 KB, zync-ai 16 KB, delete-account 8 KB, webhook 64 KB.
- trainer: history capped (30 turns, 1500 chars each, 24k total), context fields
  rebuilt from known keys with length caps, max_completion_tokens 800.
- zync-ai: max_completion_tokens 2000 (protocol) / 120 (insight), inputs clipped.
- revenuecat-webhook: non-UUID app_user_id is acknowledged (200) with no DB read or write.
- delete-account: optional Apple token revocation behind the flag above.
- Coach rest-day fix: explicit rest requests (EN/ES) always get an Active Recovery reply.
