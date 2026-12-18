# N21 — Candidate Weekly Plan

Status: **Implementation in progress; source changes pending review. Not deployed.**

## Goal
Give each authenticated Kingsmen candidate a weekly action plan with persistent completion tracking, using the existing candidate portal and Supabase backend.

## Candidate experience
- Candidate route: `/candidate/weekly-plan`.
- Generates a fallback seven-day readiness plan when no plan exists for the upcoming week.
- Persists plan and completion state in `public.candidate_weekly_plans`.
- Calculates visible progress from saved task IDs.
- Mobile-first layout and link from candidate dashboard.
- Does not infer personal goals or medical status that are not known.

## Security design
- Rows are owned by the authenticated Supabase Auth user ID.
- RLS permits only that user to select, insert, or update their plan.
- Browser uses only the public anon key and candidate access token; no service-role key.
- Preparation, candidate-reported completion, provider receipt and provider outcomes remain distinct.

## Delivery and verification
- GitHub issue: https://github.com/kingsmenportal-ctrl/kingsmen-platform/issues/370
- Planned migration: `db/migrations/0054_n21_candidate_weekly_plan.sql`.
- Required validation: `node scripts/validators/validate-n21-candidate-weekly-plan.mjs`, migration integrity gate, web build, Candidate A/B RLS isolation, save/reload/re-login and scheduled refresh verification.
- Supabase SQL access returned PostgreSQL authentication error `28P01`; migration has not been applied and runtime persistence is not verified.
- Initial implementation creates a plan lazily on the candidate's first visit each week. Proactive Sunday reminder/scheduled generation remains a separate release gate until the existing scheduler and notification route are verified.
