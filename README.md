# LIFEOS

Personal Life, Wealth & Performance Operating System.

## Local setup

1. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from a Supabase project. Never put a service-role key in a `VITE_*` variable.
2. Apply the migrations in `supabase/migrations` to a fresh Supabase database.
3. Configure the auth redirect URL for the local Vite origin (`http://localhost:5173/`).
4. Run `npm install`, `npm run dev`, and `npm run build`.

The client uses email/password Supabase Auth. Account profile records and system categories are initialized by the database auth trigger and an idempotent authenticated initialization RPC. Optional data stays blank until entered. Avatar files use the private `avatars` bucket and short-lived signed URLs.

## Stage 1 verification

`npm run test:rls` is an integration test for a disposable local Supabase project. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in the test process (not the browser environment). It creates two temporary users and checks row isolation across the Stage 1 tables, as well as anonymous access. The test removes the temporary users when it exits.

Do not run the RLS test against a production project.
