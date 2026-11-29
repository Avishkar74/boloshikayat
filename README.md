# Bolo Shikayat

Speak a civic problem once; an agent files it on the official government portal in your name.
Android-first Expo app, Supabase backend, Playwright filing worker.

Docs: [PRD](docs/PRD.md) (what) and [TRD](docs/TRD.md) (how: decision log in section 14, iPGRS form in Appendix A).

**Demo scope.** Complaints in Bengaluru go to Karnataka iPGRS; everywhere else shows "not supported yet".
Filing is a **dry run**: the worker fills the iPGRS form against recorded fixtures, screenshots it and stops
before the mobile OTP step. Nothing is ever submitted to the portal.

## Layout

| Path | What |
| --- | --- |
| `app/` | Expo (React Native, TypeScript) app: report by voice or text, map pin, photos, My complaints, settings |
| `supabase/` | Postgres migrations, RLS, pgTAP tests, the `converse` Edge Function (Gemini or OpenAI) |
| `worker/` | Playwright filing worker, iPGRS fixtures and the recorder that made them |
| `shared/` | Complaint schema, state machine, step codes, routing, iPGRS description rules |
| `docs/` | PRD and TRD |

## Local setup

Needs Node 24, Docker and the Supabase CLI 2.106.

```sh
npm install
supabase start                                              # Postgres, Auth, Storage, Realtime in Docker
cp supabase/functions/.env.example supabase/functions/.env  # add GEMINI_API_KEY
npm run functions:serve                                     # Edge Functions on :54321/functions/v1
npm test && npm run typecheck && npm run db:test
```

Filing worker (needs a `filing_worker` token, see [worker/.env.example](worker/.env.example)):

```sh
cp worker/.env.example worker/.env
SUPABASE_JWT_SECRET=<from `supabase status`> node worker/scripts/mint-worker-token.ts   # paste into WORKER_JWT
npx --workspace worker playwright install chromium
npm start --workspace worker        # or: docker compose up worker
```

The app needs a custom development build (not Expo Go), see [app/README.md](app/README.md).

## Hosted (Supabase project `bolo-shikayat`, ap-south-1)

Schema and the `converse` function are deployed. Two dashboard settings complete it:
Authentication → allow anonymous sign-ins (the MVP user), and Edge Functions → Secrets → `GEMINI_API_KEY`.
The worker uses a token minted with the project's legacy JWT secret.

## Workflow

- `main` is always releasable; work on `feat/`, `fix/`, `docs/`, `chore/`, `ci/` branches and merge after checks pass.
- Commits follow Conventional Commits.
- Database changes only through `supabase/migrations/`.
- CI (GitHub Actions): typecheck, unit tests (shared, functions, worker with Chromium, app i18n), pgTAP, worker Docker image.
