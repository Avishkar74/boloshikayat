# Development and delivery

How the code is organised, how to run it, how changes flow from a laptop to GitHub and Supabase, and how
it is tested. Architecture is in [ARCHITECTURE.md](ARCHITECTURE.md), the agent in [AGENT.md](AGENT.md),
product requirements in the [PRD](PRD.md), and every technical decision in the [TRD](TRD.md) (decision
log in section 14, the iPGRS form in Appendix A).

---

## 1. Repository layout

```text
boloshikayat/
├── app/                      Expo app (React Native, TypeScript)
│   ├── src/app/              Screens (Expo Router: file = route)
│   │   ├── (tabs)/           index (Report), complaints, settings
│   │   └── complaint/[id].tsx  Complaint detail with live progress
│   ├── src/components/       MapPicker, PhotoPicker, StateChip
│   ├── src/lib/              supabase client, api, complaints, profile, location, recorder
│   ├── src/i18n/             en.json, hi.json (no hard-coded UI strings)
│   └── src/theme.ts          Design tokens (Warm Ivory, Deep Teal, Muted Saffron)
├── shared/src/               The contract: schema, state machine, steps, routing, iPGRS rules
├── supabase/
│   ├── migrations/           Schema, RLS, RPCs, worker role, storage policies
│   ├── tests/database/       pgTAP tests
│   └── functions/
│       ├── converse/         Edge Function entry point (composition root)
│       └── _shared/          agent/ (ComplaintAgent, prompt), ai/ (ports, Gemini, OpenAI, factory)
├── worker/
│   ├── src/                  main (loop), runner, queue, types, portals/ipgrs/{form,filer}
│   ├── scripts/              record-ipgrs (fixtures), mint-worker-token
│   ├── fixtures/ipgrs/       HAR, DOM snapshots, screenshots of the live form
│   └── Dockerfile
├── docs/                     PRD, TRD, architecture, agent, this file, screenshots
├── .github/workflows/ci.yml  CI pipeline
└── docker-compose.yml        Local worker service
```

It is one repository with **npm workspaces** (`shared`, `app`, `worker`). Edge Functions are not a
workspace because Deno resolves imports itself; they import `shared/src` by relative path.

---

## 2. Running it locally

Prerequisites: Node 24, Docker, Supabase CLI 2.106, and for the app the Android SDK with JDK 17+.

```powershell
npm install
supabase start                                              # Postgres, Auth, Storage, Realtime, Edge Runtime in Docker
copy supabase\functions\.env.example supabase\functions\.env  # add GEMINI_API_KEY
npm run functions:serve                                     # Edge Functions on http://127.0.0.1:54321/functions/v1
```

The worker:

```powershell
copy worker\.env.example worker\.env                        # publishable key from `supabase status`
$env:SUPABASE_JWT_SECRET="<JWT_SECRET from supabase status>"; node worker/scripts/mint-worker-token.ts
npx --workspace worker playwright install chromium
npm start --workspace worker                                # or: docker compose up worker
```

The app needs a **custom development build** (it uses native modules Expo Go does not ship):

```powershell
cd app
npx expo run:android                                        # builds, installs and opens on the emulator or phone
```

On Windows the React Native C++ build exceeds the 260-character path limit; enable long paths and use
CMake 4.1.2 (see [app/README.md](../app/README.md)). On the emulator, the app reaches local Supabase at
`http://10.0.2.2:54321`.

---

## 3. The workflow (DevOps lifecycle)

```mermaid
gitGraph
    commit id: "docs: PRD and TRD"
    branch chore/scaffold
    checkout chore/scaffold
    commit id: "chore: scaffold monorepo"
    checkout main
    merge chore/scaffold
    branch feat/data-model
    checkout feat/data-model
    commit id: "feat(db): schema, RLS"
    checkout main
    merge feat/data-model
    branch feat/filing-worker
    checkout feat/filing-worker
    commit id: "feat(worker): dry run"
    checkout main
    merge feat/filing-worker
    branch fix/ipgrs-address
    checkout fix/ipgrs-address
    commit id: "fix(worker): Plus Codes"
    checkout main
    merge fix/ipgrs-address
```

The rules:

1. `main` is always releasable. Every change is made on a short-lived branch named by its type:
   `feat/`, `fix/`, `docs/`, `chore/`, `ci/`, `refactor/`.
2. Commits follow **Conventional Commits** (`feat(worker): ...`, `fix(app): ...`) and the body explains
   *why*, not only what.
3. Before merging: `npm run typecheck`, `npm test`, `supabase test db`. Merges use `--no-ff` so each
   feature stays visible as a unit in the history.
4. Database changes happen **only** through new migration files, never by editing an applied one.
5. Every decision that changes the plan is written into the TRD decision log in the same change.
6. Secrets live in untracked `.env` files (`.env.example` lists every variable); the repository history
   is scanned for keys before pushing.

### 3.1 Continuous integration

```mermaid
flowchart LR
    push(["push or pull request"]) --> check
    push --> database
    push --> image
    subgraph check["Job: check"]
        direction TB
        c1["npm ci"] --> c2["install Chromium"] --> c3["typecheck<br/>(shared, app, worker, functions)"] --> c4["unit tests<br/>(shared, functions, worker, app)"]
    end
    subgraph database["Job: database"]
        direction TB
        d1["Supabase CLI 2.106"] --> d2["supabase db start<br/>(applies all migrations)"] --> d3["supabase test db<br/>(pgTAP)"]
    end
    subgraph image["Job: worker-image"]
        direction TB
        i1["docker build -f worker/Dockerfile"]
    end
```

The Supabase CLI version is pinned in CI to the one used locally; CLI v3 rejects the generated config,
which is exactly the kind of drift pinning prevents.

---

## 4. Testing strategy

| Layer | What is tested | Tool | Count |
| --- | --- | --- | --- |
| Contract | State machine, routing, request schema, SQL lists match TypeScript, iPGRS description and address rules | `node --test` | 18 |
| Conversation agent | Text and voice turns, retry on bad output, provider errors, finalizer; adapters' exact HTTP requests; provider factory | `node --test` with fake providers and fake `fetch` | 14 |
| Filing worker | Runner outcomes with a fake queue; the real filer in Chromium against the fixtures (offline), Plus Code address, unmapped category, missing ward | `node --test` + Playwright | 9 |
| App | English and Hindi have exactly the same keys | `node --test` | 1 |
| Database | RLS isolation, illegal transitions rejected, confirm and disabled portals, worker-only RPCs, job claiming with `SKIP LOCKED` | pgTAP (`supabase test db`) | 14 |
| End to end | Report, read-back with map, confirm, live progress, failure with screenshot, retry, My complaints, settings, Hindi | Android emulator (manual, scripted with `adb`) | screenshots in `docs/screenshots/` |

Testing choices worth copying:

- **Fakes at the ports.** Because the agent depends on interfaces, tests pass in-memory fakes instead of
  calling Gemini, so they are fast, free and deterministic.
- **Recorded fixtures instead of the live site.** The worker test drives a real browser against a HAR
  recording, so it is realistic but needs no network and never touches a government server.
- **Rules tested where they live.** Row-level security and the state machine are tested in SQL (pgTAP),
  because that is where they are enforced.

---

## 5. Re-recording the iPGRS fixtures

When the portal changes its form, the replay will start failing (that is the signal). To refresh:

```powershell
npm run record:ipgrs --workspace worker
```

This must run from India. It fills steps 1 and 2 with a sample complaint, stops when step 3 appears (no
mobile number, no OTP, no submit), saves `flow.har`, DOM snapshots, screenshots and `recording.json`, and
scrubs cookies. Then run the worker tests and update TRD Appendix A if any field changed.

---

## 6. Deployment

| Piece | Where | How |
| --- | --- | --- |
| Database | Supabase project `bolo-shikayat`, ap-south-1 (Mumbai) | Migrations from `supabase/migrations/`, applied in order |
| `converse` | Same project, Edge Functions | Deployed with the shared files at their repository paths so relative imports resolve |
| Secrets | Edge Function secrets | `GEMINI_API_KEY` (and `OPENAI_API_KEY` later) |
| Worker | Laptop in India | `docker compose up worker` with `worker/.env` |
| App | Android | Development build today; EAS `preview` profile for a shareable APK |

Still to do on the hosted project: switch on anonymous sign-ins and set `GEMINI_API_KEY`. The migrations
there were applied through the Supabase MCP tool, so their version ids differ from the file names;
reconcile them (`supabase migration repair`) before using `supabase db push`.
