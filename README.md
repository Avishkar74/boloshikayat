# Bolo Shikayat

Speak a civic problem once; an agent files it on the official government portal in your name.
Android-first Expo app, Supabase backend, Playwright filing worker.

Docs: [PRD](docs/PRD.md) (what) and [TRD](docs/TRD.md) (how, with the decision log in section 14).

## Layout

| Path | What |
| --- | --- |
| `app/` | Expo (React Native, TypeScript) app |
| `supabase/` | Postgres migrations, RLS, Edge Functions, local config |
| `worker/` | Playwright filing worker (dry run by default) |
| `shared/` | Complaint schema, state machine, step codes, routing: the contract all parts import |
| `docs/` | PRD and TRD |

## Local setup

Needs Node 24, Docker and the Supabase CLI.

```sh
npm install
supabase start                                   # local Postgres, Auth, Storage, Realtime in Docker
cp supabase/functions/.env.example supabase/functions/.env   # add GEMINI_API_KEY
npm run functions:serve                          # Edge Functions on http://127.0.0.1:54321/functions/v1
npm test && npm run typecheck && npm run db:test
```

The app needs a custom development build (not Expo Go), see [app/README.md](app/README.md).

## Workflow

- `main` is always releasable; work on `feat/`, `fix/`, `docs/`, `chore/` branches and merge after CI passes.
- Commits follow Conventional Commits.
- Database changes only through `supabase/migrations/`.
- Filing is a **dry run** by default: the worker fills the form, screenshots it and stops before submit.
