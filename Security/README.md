# Security

This folder stores security-related documentation and operational notes for LifeCycle.

## Contents

- `hardening-checklist.md`
- `incident-response.md`
- `supabase-rules-deploy.md`
- `auth-rate-limit-notes.md`
- `input-validation-notes.md`

## Code References

- supabase rules: `config/supabase/supabase.rules`
- Mobile rate limit core: `src/utils/rateLimiter.ts`
- Mobile login attempt guard: `src/utils/authAttemptGuard.ts`
- Web login attempt guard: `LIFECYCLE_WEB/src/utils/authAttemptGuard.ts`
- Mobile input safety helpers: `src/utils/inputSecurity.ts`
- Web input safety helpers: `LIFECYCLE_WEB/src/utils/inputSecurity.ts`

## Current Security Controls (Summary)

- supabase rules hardened for requests/chat/abuse reports.
- Client-side and rule-side input validation for risky payloads.
- Login attempt guards (mobile + web) for brute-force mitigation.
- Rate limiting for chat, support messages, abuse reports, and request creation.

## Deployment Reminder

After rule changes, deploy with:

```bash
supabase deploy --only supabase:rules
```

## Admin security activity

The Security Activity page reads the past 24 hours of project firewall action groups through the `admin-security-activity` Supabase Edge Function. The function checks the current super admin role before requesting firewall data.

Deploy the function and configure these secrets in the Supabase project before using the feed.

- `VERCEL_FIREWALL_READ_TOKEN` — a Vercel access token with permission to read firewall activity for the project.
- `VERCEL_FIREWALL_PROJECT_ID` — the LifeCycle web project ID.
- `VERCEL_FIREWALL_TEAM_ID` — the owning team ID for a team project.

DDoS rows come from Vercel mitigation events. SQL injection rows depend on an enabled rule that reports SQL injection matches. Vercel's managed OWASP ruleset is available on Enterprise. Traffic sent directly to Supabase is outside this feed.
