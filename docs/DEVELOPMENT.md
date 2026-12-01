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

## 5a. Running the worker against the hosted project

```powershell
npm run connect:hosted --workspace worker
```

```powershell
npm run start:hosted --workspace worker
```

The first command asks for the project's legacy JWT secret (dashboard, Project Settings, JWT Keys) with typing
hidden, also takes it from the clipboard if you just press Enter, mints a 30-day `filing_worker` token, checks the project accepts it and writes `worker/.env.hosted`
(untracked; VAPID keys are copied from `worker/.env`). The secret is not stored. The worker runs only while that
terminal is open, and works on up to `CONCURRENCY` (default 3) complaints at once, so one waiting for its
user does not hold up the rest. It rehearses against the recorded portal unless `SUBMIT_MODE=live` is added to
`worker/.env.hosted`.

**Live mode files real complaints** with the user's name and mobile number, after they approve each one in the
app. It has not been run against the real portal yet: switch it on only to file a genuine problem, from India,
watch the first one (`HEADLESS=false`), and check the portal's terms allow assisted filing.

### The AI browser agent

With `GEMINI_API_KEY` set (`start:hosted` also reads it from `supabase/functions/.env`), the worker files on
every portal in the coverage sheet (TRD decision 36); without it, only the iPGRS script runs. In rehearsal
mode it still **opens the real government website and types the user's details into it**, then stops before
submit. Each step is one model call (7 for a short two-page test form, at most 40).
`worker/test/agent.fixture.test.ts` tests it against a made-up local portal and contacts nothing; use
that while developing, not a real site. The worker prints one line per step (action, field label and how
it went, never the typed value), so a portal that fails can be read from its log. A free Gemini key allows
only a few calls a minute; the agent waits and carries on.

## 5b. Portal channels

`shared/src/data/channels.ts` comes from the "Channels" tab of the coverage sheet. After the sheet changes,
export that tab as CSV and run the line below with a new migration name, then `npm test` and `supabase db push`.
New channels must be listed in `CITIES` in `shared/src/routing.ts` if they are for a new city.

```powershell
node shared/scripts/build-channels.mjs channels.csv supabase/migrations/<stamp>_channels.sql
```

The generated SQL only adds new ids; it does not rename or remove existing portals.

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

### 6.2 Needs you requests and notifications

The worker asks the user for what the portal needs and it does not know (TRD decision 24). To see the whole
loop locally: run the local stack, `npx supabase functions serve --env-file supabase/functions/.env`, the
worker (`npm start -w worker`), and the app. File a Bengaluru pothole; step 3 of iPGRS then needs a name in
English letters (if the profile name is in another script), gender and a father's or spouse's name, so the
complaint turns to Needs you, a banner appears, and the complaint screen asks for them with the reason. After
the answers the worker asks for a practice OTP; type any 5 digits. The complaint ends Filed (practice run),
with the filled step 3 in the screenshot. Verified on 29 Nov 2026 with a script acting as the user: three
details asked once, an invalid answer rejected by the database, the OTP delivered over `send-otp` and the
broadcast channel with `answer` still null, the complaint Filed.

| Push channel | Needs | Without it |
| --- | --- | --- |
| Web (browsers, the Vercel site) | `npx web-push generate-vapid-keys`: public key in `EXPO_PUBLIC_VAPID_PUBLIC_KEY` (app build), both in `worker/.env` | No web push; the banner still shows while the site is open |
| Android and iOS | `eas init` (adds the EAS project id), FCM V1 credentials on the Expo project (`eas credentials`), a new development build | No push on the phone; the banner still shows while the app is open |

### 6.3 Languages

All 23 Sarvam languages are in `LANGUAGE_INFO` (`shared/src/languages.ts`). After adding or changing English
strings in `app/src/i18n/en.json`, fill the other files (only missing keys are translated):

```
cd app
node --env-file=../supabase/functions/.env scripts/translate-i18n.ts            # Sarvam Translate
TRANSLATE_PROVIDER=gemini node --env-file=../supabase/functions/.env scripts/translate-i18n.ts
```

To re-translate a changed string, delete its key from the other files first. `app/test/i18n.test.ts` fails if
a language misses a key or a `{{placeholder}}`.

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

## 7b. Sign-in and onboarding

Anyone can create an account with Google or with e-mail and password (TRD decision 32). A first sign-in goes to
`/onboarding`: language, a demo on the app's own screens, the required details (name, mobile, e-mail from the
sign-in; father's or spouse's name, address and city optional), consent and permissions. Only an onboarded account
can talk to the agent or save a complaint (`profiles.onboarded_at`, set by `complete_onboarding`; enforced by a
restrictive insert policy and by `converse`). One mobile number belongs to one account. The number is **not**
verified by a code yet.

| Where | Setting |
|---|---|
| Supabase, Authentication, Providers, Google | enable, with the Client ID and secret of a Google Cloud OAuth client (type Web) whose redirect URI is `https://<ref>.supabase.co/auth/v1/callback`. The button stays off until this is on |
| Supabase, Authentication, URL Configuration | Site URL `https://bolo-shikayat.vercel.app`; redirect URLs `https://bolo-shikayat.vercel.app/**` and `boloshikayat://**` |
| Supabase, Authentication, Providers, Email | "Confirm email" off for a demo. With it on, set up your own SMTP: the built-in sender only mails the project's team |
| Supabase, Authentication, Sign In | anonymous sign-ins can be switched off; the app no longer uses them |

The earlier Firebase phone sign-in (`link-phone`, `app/src/lib/phone*.ts`) is kept in the code but no screen uses it.

## 8. Deployment

| Piece | Where | How |
| --- | --- | --- |
| Database | Supabase project `bolo-shikayat`, ap-south-1 (Mumbai) | Migrations from `supabase/migrations/`, applied in order |
| `converse` | Same project, Edge Functions | `supabase functions deploy converse --project-ref <ref> --use-api` (config.toml points it at the import map) |
| Secrets | Edge Function secrets | `GEMINI_API_KEY` required; optional `LLM_PROVIDER`, `STT_PROVIDER`, `TTS_PROVIDER`, `SARVAM_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `OPENAI_*` |
| Worker | Laptop in India | `docker compose up worker` with `worker/.env` |
| `send-otp` | Same project, Edge Functions | `supabase functions deploy send-otp --project-ref <ref> --use-api` (uses the built-in service role key) |
| App | Android, the web build on Vercel and in Docker | Development build today; EAS `preview` profile for a shareable APK; web: see 8.1 |

### 8.1 The web app on Vercel

Live at https://bolo-shikayat.vercel.app (Vercel project `bolo-shikayat`). The site is the static Expo web
export with `app/public/vercel.json` (SPA rewrite to `/`, cache headers, service worker). The rewrite targets
`/`, not `/index.html`: the latter answered 404 for every app route. After `npx vercel login` once:

```
cd app
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_<...> EXPO_PUBLIC_VAPID_PUBLIC_KEY=<...> npx expo export --platform web
VERCEL_ORG_ID=<team id> VERCEL_PROJECT_ID=<project id> npx vercel deploy dist --prod --yes
```

Pass the ids (as the workflow does) instead of `vercel link`: linking from `app/` uploads the whole folder
(over the 100 MB limit), and deploying `dist` unlinked creates a separate project named `dist`.

The `deploy-web` GitHub Actions workflow does the same on every push to `main` once the repository has the
`VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` secrets; without them it skips.

There is one hosted project, `bolo-shikayat` (ref `liuidllpsqzjxfbmdapl`); do not create another. Its migrations
and the functions `converse`, `send-otp`, `geocode` (unused since TRD decision 29) and `link-phone` are deployed from this repository, and its
migration history matches the file names, so after `supabase login`:

```
supabase link --project-ref liuidllpsqzjxfbmdapl
supabase db push
supabase functions deploy converse speak send-otp geocode link-phone --project-ref liuidllpsqzjxfbmdapl
```

Still to do on it: switch on anonymous sign-ins, set the function secrets (`GEMINI_API_KEY`, `SARVAM_API_KEY`,
`LLM_PROVIDER`, `STT_PROVIDER`, `FIREBASE_PROJECT_ID`), mint the worker token, and add an admin (§6.1).
