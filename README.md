# LIFEOS
A modern system for personal use

# LIFEOS

Personal Life, Wealth & Performance Operating System.

## Local setup

1. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from a Supabase project. Never put a service-role key in a `VITE_*` variable.
2. Apply the migrations in `supabase/migrations` to a fresh Supabase database.
3. Configure the auth redirect URL for the local Vite origin (`http://localhost:5173/`).
4. Run `npm install`, `npm run dev`, and `npm run build`. Run `npm run test:unit` and `npm run test:trading` for local automated checks.

The client uses email/password Supabase Auth. Account profile records and system categories are initialized by the database auth trigger and an idempotent authenticated initialization RPC. Optional data stays blank until entered. Avatar files use the private `avatars` bucket and short-lived signed URLs.

## Stage 1 verification

`npm run test:rls` is an integration test for a disposable local Supabase project. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in the test process (not the browser environment). It creates two temporary users and checks row isolation across the Stage 1 tables, as well as anonymous access. The test removes the temporary users when it exits.

Do not run the RLS test against a production project.

## Stage 2 setup and verification

The Stage 2 migration adds goals, activities, habits, personal calendar events, computed progress/statistics views, and in-app notification dispatch. Apply migrations in timestamp order. Stage 2 seeds the two requested goals and default reminder rules for each account. Habits are not auto-created; the brief did not include names for its nine suggested habits, so they have not been invented.

`npm run test:rls` covers row isolation for Stage 1 and Stage 2 tables plus focused database behavior checks. Run it only against a disposable Supabase project with the three test environment variables above. It requires the migrations to be applied and the private `avatars` bucket/policies to exist.

The notification Edge Function can be deployed with `npx supabase functions deploy notifications-dispatch`. It only dispatches in-app notifications; email remains unconfigured. Automatic scheduling is installed only when `pg_cron`, `pg_net`, Vault, the project URL, and a service-role secret are available when the migration runs. If these become available later, add `lifeos_project_url` and `lifeos_service_role_key` to Supabase Vault and schedule the dispatcher through the deployed function. Never commit or expose the service-role secret. The LIFEOS production project has a five-minute `pg_cron` job, Vault-backed credentials, and a verified scheduler heartbeat.

## PWA and mobile

The app manifest and installable service worker are built with `vite-plugin-pwa`. The service worker precaches the app shell and keeps a bounded, per-user cache of previously fetched, non-financial Supabase reads. Successful REST writes invalidate that user's cached reads; writes are never queued or replayed offline. Financial record forms use the shared `offlineSensitive` guard, including income, account, transfer, asset, liability, valuation, and exchange-rate changes. The offline banner warns that financial changes require a connection.

Install LIFEOS from Settings or the browser's install prompt when supported. Push notifications are not configured. The auto-lock preference is stored in `application_settings.session_timeout_minutes`; apply `20261202003000_pwa_mobile_upgrade.sql` before using that setting on an existing database. A value of `0` disables the inactivity lock.

On screens narrower than 768px, navigation moves to a safe-area-aware bottom bar and “More” sheet, with Quick Add as a floating action button. Tablet and desktop retain the sidebar. Verify the production build and test at 360px and 412px on target browsers; installation behavior depends on browser/platform support. The actual device-installed PWA behavior has not been verified as part of this source change.

### Native Android app

LIFEOS can also be packaged as an Android app with Capacitor. Install Android Studio with its Android SDK and a supported JDK, then run `npm install`, set `.env.local` using `.env.example`, and add `lifeos://auth/callback` to the Supabase Auth redirect URL allow-list. `npm run android:sync` builds and copies the web assets; use `npm run android:open` to open the project in Android Studio, or `npm run android:apk` to build a debug APK on Windows. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. A release APK/AAB must be signed before distribution. The Android app uses the same Supabase backend and public anon key as the web app; never bundle a service-role key.

## Stage 3 finance

The Stage 3 migration (`20261202004000_stage3_financial_system.sql`) is additive and must be applied after Stage 1, Stage 2, and the PWA settings migrations. It adds append-only ledger postings, user-created income sources and categories, expected/earned/received income, accounts and internal transfers, asset/liability valuation history, net-worth snapshots, and reporting views. No sample income sources, account balances, assets, liabilities, or financial amounts are seeded.

Income ledger writes are only available through `rpc_record_income`, `rpc_mark_income_received`, and `rpc_reverse_ledger_entry`; authenticated clients can read but cannot directly insert, update, or delete posted ledger rows. Correcting a posting appends a reversal and optional replacement adjustment. Expected income is not posted to the ledger. Transfers are records between personal accounts and do not count as income.

Financial forms require a connection and a valid exchange rate for the transaction/valuation date. Manually add the applicable rate under Settings if `fn_rate` reports none. Historical records retain the base currency used when posted; reporting converts them to the currently selected base currency using the saved exchange-rate table. Net-worth valuations use the same conversion rule. Automatic monthly snapshots are opt-in and are enabled only when `pg_cron` is available at migration time; otherwise manual snapshots remain available.

Run `npm run test:rls` only against a disposable Supabase project after all migrations are applied. It covers two-user isolation across 54 tables, ledger immutability, income state transitions and corrections, transfer exclusion, exchange-rate requirements, net-worth arithmetic, snapshots, recurrence, goal progress, calendar sources, paused habits, and Forex trading. Never run this integration test against production.

## Stage 4 Forex trading

The Stage 4 migration (`20261202008000_stage4_forex_trading.sql`) adds masked trading-account references (no credential fields), instruments, strategies, trades, private trade media, an import journal, withdrawals, and contribution-chain links. Follow-up migrations complete the account balance view, keep import batch/row processing states valid, and permit closed-trade cleanup only during cascading user deletion. Apply every migration in timestamp order.

Forex results are computed from closed trades only. Trades are closed through `rpc_close_trade`, which posts append-only ledger entries once. Deposits affect account balances but never realized P/L. CSV import uses `rpc_import_trades` and stable row hashes for idempotent re-imports. Profit-withdrawal limits, receipt confirmation order, and one-time contribution-chain links are enforced by the database. Screenshots are stored in the private `trade-media` bucket and viewed through short-lived signed URLs. Broker API integration and live prices are not configured; displayed equity uses a reported value when present and otherwise falls back to the computed account balance.

The Stage 4 acceptance tests extend `npm run test:rls` with a 12-trade test-only fixture and hand-checked P/L, win rate, profit factor, expectancy, R multiple, drawdown, and streaks; duplicate imports; deposit isolation; ledger-once posting; withdrawal limits/order; private media access; and row isolation for all Stage 4 tables. The local Supabase stack has the Stage 4 migrations applied and passes the RLS/trading acceptance suite and schema lint. Stage 4 has not been applied to production or pushed to GitHub.

## Stage 5 investments

The Stage 5 migrations (`20261202013000` and follow-ups through `20261202019000`) add investment providers/accounts/assets, average-cost transactions, manual valuations, the verified USD contribution tracker, allocation targets, internal account transfers, and net-worth integration. Transactions and contributions are recorded through authenticated RPCs; transaction corrections append a reversal status rather than changing posted amounts. Contribution FX equivalents are frozen at the transaction-date rate. The Forex receipt workflow creates its investment deposit and contribution once, and retrying the transfer is rejected.

Allocation changes are saved atomically and must total exactly 100%. Internal investment-account transfers create paired withdrawal/deposit rows and cannot be marked as contributions. Portfolio and net-worth views count only currently held positions with recorded valuations; linking a manual asset to an investment account excludes that asset value to prevent double counting. Market prices remain manual and unconfigured. Completion estimates use recorded contributions only and are labelled estimates.

Run `npm run test:rls` against the disposable local stack after applying all migrations. Stage 5 added coverage for buy/sell and oversell rules, contribution-date FX freezing, target progress/capping, internal transfer exclusion, Forex transfer-once behavior, allocation totals, valuation and net-worth arithmetic, and user isolation. Stage 5 was published to `main`; the migration workflow completed and reported that the remote database was up to date.

The `Supabase migrations` GitHub Actions workflow applies pending migrations on pushes to `main` that change `supabase/migrations/**`, or when manually dispatched. It reads `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, and `SUPABASE_PROJECT_ID` from repository secrets; keep their values out of the repository and logs. Review the remote migration history before the first workflow run.

## Stage 6 software engineering workspace

The Stage 6 migrations (`20261202020000` and `20261202021000`) add learning records and sessions, project milestones/tasks/dependencies, project media, skill/project and goal/project links, project progress, learning-hour rollups, seeded project records, and the atomic `rpc_save_project_task` operation. Task dependency validation rejects cycles and cross-project links. Project media is stored in the private `project-media` bucket.

The `/software` route provides the learning roadmap, suggested-topic creation, session logging, skill progress actions, and learning-hour charts. The `/projects` route provides editable project portfolios, milestones, linked skills/goals, private media, and a five-status task board with dependency management. Dashboard, Quick Add, and Global Search include the new workspace. Learning topics are only created on user action; no actual study hours or project progress are fabricated.

`npm run test:rls` now covers 71 user-owned tables and includes Stage 6 project/task persistence, cycle and cross-project dependency rejection, progress and learning-hour rollups, and private project-media isolation. The local migrations and RLS acceptance suite pass. Stage 6 has not been published or deployed; authenticated browser/mobile walkthroughs remain unverified.

## Pending verification/issues

- Complete authenticated mobile checks at 360px and 412px, then verify installation and cached authenticated reads in an installed PWA on the chosen HTTPS hosting platform.
- Four moderate audit advisories remain in development-only `vite-plugin-pwa`/Workbox build dependencies. `npm audit --omit=dev` reports zero vulnerabilities; npm's suggested fix is a breaking downgrade, so it was not applied without compatibility validation.
- Verify the Stage 5 and Stage 6 screens in an authenticated browser session; automated database coverage passed, but no browser or installed-PWA walkthrough was performed.
- Frontend production hosting is not configured in this repository; choose a static host and connect it before publishing the PWA.
