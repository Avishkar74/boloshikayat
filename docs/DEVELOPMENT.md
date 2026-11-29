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
| Database | RLS isolation, illegal transitions rejected, confirm and disabled portals, worker-only RPCs, job claiming with `SKIP LOCKED`, admins read all but change nothing | pgTAP (`supabase test db`) | 20 |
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

## 6. Docker, and running without keys

`docker compose up --build` on a fresh clone builds `app/Dockerfile`: a Node stage runs
`expo export --platform web`, and an nginx stage serves it on port 8080 with a single-page fallback and a
`/healthz` endpoint. The build defaults to the hosted project's public URL and publishable key, so no
`.env` is needed. The worker is behind a profile: `docker compose --profile worker up --build`.

Graceful degradation rules, verified on a clean clone:

| Missing | What happens |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` / `_KEY` | The app opens with a banner "<KEY> is not set" |
| Anonymous sign-in off on the project | The app opens with a banner saying so |
| `GEMINI_API_KEY` (server secret) | `converse` answers HTTP 503 `{"error":"key_not_set","missing":"GEMINI_API_KEY"}`; the chat shows "GEMINI_API_KEY is not set" |
| Worker settings | The worker logs `filing disabled: ... not set` and waits; it does not crash or restart-loop |

### 6.1 Admin dashboard

Open `/admin` on the web build (`http://localhost:8080/admin` in Docker, or `npx expo start --web`).
It is read-only and live: stats, every complaint (conversation, activity, filing jobs, map, photos, dry-run
screenshot), users and filing jobs (TRD decision 22).

- **Local:** `supabase db reset` loads `supabase/seed.sql`, which creates the test admin
  `admin@bolo.test` / `bolo-admin-local`. Local only; the seed is never pushed.
- **Hosted:** create the user in the Supabase dashboard (Authentication, Users, Add user, with
  "Auto confirm"), then run in the SQL editor:

  ```sql
  insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
  ```

Any other account that signs in sees "This account is not an admin". The admin policies only allow
reads, so the dashboard cannot change a complaint or file anything.

| | |
| :---: | :---: |
| <img src="screenshots/16-admin-overview.jpg" width="420" alt="Admin overview"> | <img src="screenshots/17-admin-complaint.jpg" width="420" alt="Complaint detail"> |
| <img src="screenshots/18-admin-activity.jpg" width="420" alt="Activity, jobs and dry-run screenshot"> | |

## 7. Testing the voice path on an emulator

Mic capture works on the emulator (the recorder produces an M4A), but the emulator's microphone usually
hears only noise. Development builds therefore accept an injected clip that goes through exactly the same
path as a recording (read the file, POST as voice, speech-to-text, agent, spoken reply):

```powershell
ffmpeg -i clip.wav -ac 1 -ar 16000 -c:a aac -b:a 64k voice.m4a     # same format as the recorder
adb push voice.m4a /data/local/tmp/voice.m4a
adb shell "run-as com.boloshikayat.app sh -c 'mkdir -p cache/inject && cp /data/local/tmp/voice.m4a cache/inject/'"
adb shell am start -a android.intent.action.VIEW -d "boloshikayat:///?injectAudio=voice.m4a"
adb logcat -s ReactNativeJS:V | Select-String "\[voice\]"
```

Logged results on 29 November 2026, with `STT_PROVIDER=sarvam` (English clip from Windows TTS, Hindi clip
from Sarvam Bulbul v3 TTS):

```text
[voice] injected .../cache/inject/voice-en.m4a (53253 bytes, audio/mp4, lang=en)
[voice] transcript="There is a big pothole on 100 Feet Road near Domlur flyover. Bikes are slipping." ready=true
        reply="I see, a dangerous pothole near Domlur flyover on 100 Feet Road. Should I go ahead and submit this complaint for you?"

[voice] injected .../cache/inject/voice-hi.m4a (42792 bytes, audio/mp4, lang=hi)
[voice] transcript="डोंगलूर फ्लाईओवर के पास 100 फीट रोड पर बड़ा गड्ढा है। बाइक फिसल रही है।" ready=true
        reply="डोंगलूर फ्लाईओवर के पास 100 फीट रोड पर बड़े गड्ढे की समस्या दर्ज की जा रही है, क्या यह सही है?"
```

<img src="screenshots/09-voice-hindi.png" width="240" alt="Hindi voice turn on the emulator">

Mic capture itself was checked separately: the recorder produced a 9-second M4A, but with the emulator's
host-microphone input the room audio was only noise (the transcriber returned "<noise>", which the agent
now ignores). Note for anyone generating Hindi test clips on Windows: send the text from Node, not from
Git Bash `curl -d`, which mangles Devanagari (an earlier "Hindi" clip was gibberish for that reason).

## 8. Deployment

| Piece | Where | How |
| --- | --- | --- |
| Database | Supabase project `bolo-shikayat`, ap-south-1 (Mumbai) | Migrations from `supabase/migrations/`, applied in order |
| `converse` | Same project, Edge Functions | `supabase functions deploy converse --project-ref <ref> --use-api` (config.toml points it at the import map) |
| Secrets | Edge Function secrets | `GEMINI_API_KEY` required; optional `LLM_PROVIDER`, `STT_PROVIDER`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `OPENAI_*` |
| Worker | Laptop in India | `docker compose up worker` with `worker/.env` |
| App | Android, and the web build in Docker | Development build today; EAS `preview` profile for a shareable APK; `docker compose up` for the web |

Still to do on the hosted project: switch on anonymous sign-ins, set `GEMINI_API_KEY`, and add an admin (§6.1). The migrations
there were applied through the Supabase MCP tool, so their version ids differ from the file names;
reconcile them (`supabase migration repair`) before using `supabase db push`.
