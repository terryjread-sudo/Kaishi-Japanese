# Kaishi Japanese cloud setup

The application is already configured with the project's public Supabase URL
and publishable key. Never commit the GitHub OAuth client secret, database
password, or a Supabase secret/service-role key.

## One-time Supabase setup

1. In **Authentication → URL Configuration**, set the Site URL to:
   `https://www.kaishi.uk/`
2. Add these Redirect URLs:
   - `https://www.kaishi.uk/`
   - `https://kaishi.uk/` (only while it redirects to the canonical `www` address)
   - `https://terryjread-sudo.github.io/Kaishi-Japanese/` (legacy GitHub Pages address)
   - `http://localhost:8000/`
   - `http://127.0.0.1:8000/`
3. In **Authentication → Providers → GitHub**, enable GitHub and save the
   OAuth client ID and secret in Supabase only. The GitHub OAuth app callback URL
   remains `https://wcnsvwbhfstgadqnaarr.supabase.co/auth/v1/callback`; do not
   replace it with the Kaishi domain.
4. Open **SQL Editor**, paste the complete contents of
   `migrations/20260731_cloud_progress.sql`, and run it once.
5. Then run `migrations/20260731_profile_streak_rescue.sql` to add profile
   character choices and streak display. If this is a fresh installation, it is
   still safe to run the second migration after the first.
6. Run `migrations/20260817_progression_avatars.sql` to allow the Harajuku Girl,
   Harajuku Guy, and Izakaya Cook keys in saved cloud and community profiles.
7. Run `migrations/20260909_safer_cloud_sync.sql` to add revisioned progress
   writes and reset protection for multi-device sync.
8. Run `migrations/20260930_runtime_configuration.sql` to enable the Admin
   area’s live announcements, feature controls, editable game copy and
   revision rollback. The public RPC exposes only the published configuration;
   publishing and history remain protected by `is_app_admin()`.

The migration creates private progress storage, public opt-in leaderboard
entries, Row Level Security policies, and the learner-controlled cloud-account
deletion function.

## Email setup

Email is sent only from Supabase Edge Functions. Do not commit a Resend API key
or add it to browser configuration.

1. Revoke any Resend key that was shared outside the Resend dashboard, then
   create a replacement there.
2. Run `migrations/20260905_email_campaigns.sql`, then
   `migrations/20260905_email_programs.sql`, then
   `migrations/20260906_milestone_email_programs.sql`, then
   `migrations/20261024_daily_word_email.sql`, in the Supabase SQL Editor.
   Run `migrations/20261213_romaji_challenge_share_limits.sql` to enable the
   atomic challenge-email quota.
   Run `migrations/20260907_admin_operational_logs.sql` to enable the Admin
   email-delivery and Supabase-issue logs.
3. Deploy the owner-mail function with `supabase functions deploy admin-email`.
   Deploy the scheduler with
   `supabase functions deploy email-program-scheduler --no-verify-jwt`; its
   separate cron secret is checked by the function before any work is done.
   Deploy learner milestone delivery with
   `supabase functions deploy milestone-email`.
4. Set these Supabase Edge Function secrets directly in the Supabase dashboard
   or with the Supabase CLI:
   - `RESEND_API_KEY` — the newly created Resend key
   - `KAISHI_FROM_EMAIL=Sensei at Kaishi <sensei@kaishi.uk>`
   - `KAISHI_APP_URL=https://www.kaishi.uk/`
   - `KAISHI_EMAIL_CRON_SECRET` — a long random value
5. In GitHub repository secrets, set only `KAISHI_EMAIL_CRON_SECRET` to the
   same random value. The scheduled workflow never receives the Resend key.

The GitHub Actions workflow calls the scheduler every five minutes. The
function then applies each program's Europe/London time gate, so this
supports daylight-saving changes and sends the daily word at 08:00 London time.
It uses the
`Europe/London` time zone, so UK daylight-saving changes do not alter the
learner-facing schedule. Each program is disabled until the owner enables it in
the Admin area: Friday return-to-learning reminders, Sunday weekly recaps,
monthly Sensei letters, and onboarding nudges. Scheduled emails use the
learner's private synced lesson, words, mastered total and learning rhythm when
available; no progress snapshot is retained in email-delivery logs. Phase 2 adds optional milestone
emails for a first lesson, 10 mastered words, each completed chapter, and 3,
7, 14, 30 and 60 rhythm days. The optional daily word program sends a
deterministic vocabulary word at 07:00 Europe/London to every member who
has learning emails enabled. Resetting learning progress starts a new
milestone cycle, so learners can earn the same celebrations again.

Daily Romaji challenge sharing is limited server-side to five email attempts
per account in any rolling 24-hour period. The daily campaign key also prevents
re-sending to the same friend for the same challenge day; failed attempts are
not automatically retried.

## Security model

- Guest progress remains in a separate browser-local profile.
- Signed-in accounts use separate browser-local profiles and can read and write
  only their own progress row.
- Anyone can read leaderboard rows only when the owner has opted in.
- The leaderboard never exposes per-word learning progress or settings.
- Deleting a cloud account removes the Supabase Auth user and cascades to both
  Kaishi Japanese data tables while leaving local browser progress untouched.
