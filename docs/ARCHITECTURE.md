# Architecture

This document explains how Bolo Shikayat is built: the parts, how data moves between them, how the database
keeps everything honest, and why each choice was made. It assumes you know what an HTTP API, a SQL table
and a React component are. For the agent itself (the prompt, the "tools", the filing robot) read
[AGENT.md](AGENT.md); for how we build, test and ship read [DEVELOPMENT.md](DEVELOPMENT.md).

---

## 1. The problem and the idea

Filing a civic complaint in India (a pothole, uncollected garbage, a broken streetlight) means finding the
right government portal, filling a long form that is mostly in English, picking the right department from
hundreds of options, and passing a mobile OTP. Most people give up.

Bolo Shikayat ("speak your complaint") splits the job in two:

1. **Understand.** The citizen describes the problem by voice or text, in English or Hindi. An LLM turns it
   into a structured complaint (category, summary, description, urgency, place) and reads it back.
2. **Act.** After the citizen confirms, a background worker drives a real browser through the official
   portal form, choosing the department itself, while the citizen closes the app.

For this build the "act" half is a **dry run**: the worker fills the Karnataka iPGRS form against a
recorded copy of the site and stops before the mobile OTP step. Nothing is ever submitted.

---

## 2. System context

```mermaid
flowchart LR
    citizen(["Citizen"])

    subgraph phone["Android phone"]
        app["Expo app<br/>voice, text, map, photos,<br/>My complaints, settings"]
    end

    subgraph supabase["Supabase (hosted in Mumbai)"]
        auth["Auth<br/>anonymous user in the MVP"]
        db[("Postgres<br/>tables, RLS, state machine,<br/>job queue, RPC functions")]
        rt["Realtime<br/>row changes to the app"]
        storage[("Storage<br/>photos, screenshots")]
        fn["Edge Function: converse<br/>(Deno, TypeScript)"]
    end

    subgraph ai["AI providers (swappable)"]
        gemini["Google Gemini<br/>(development)"]
        openai["OpenAI<br/>(planned for production)"]
    end

    subgraph laptop["Filing worker (laptop in India, Docker)"]
        worker["Node.js + Playwright<br/>one browser per job"]
        fixtures[("Recorded iPGRS<br/>HAR + DOM fixtures")]
    end

    portal["Karnataka iPGRS<br/>(official portal)"]

    citizen -- "speaks or types" --> app
    app -- "sign in" --> auth
    app -- "one conversation turn" --> fn
    fn -- "speech to text, JSON reply" --> gemini
    fn -. "same ports" .-> openai
    app -- "save draft, confirm (RPC)" --> db
    app -- "upload photos" --> storage
    db -- "changes" --> rt -- "live progress" --> app
    worker -- "claim job, write steps (RPC)" --> db
    worker -- "upload screenshot" --> storage
    worker -- "replays" --> fixtures
    fixtures -. "recorded once, stopping at step 3" .-> portal
```

How to read it:

- **The app never talks to the AI provider or the portal directly.** API keys live only in the Edge
  Function's secrets, and the portal is only ever touched by the worker.
- **The database is the coordinator.** The app and the worker never call each other. The app writes a
  job row; the worker polls for it; the worker writes progress rows; Realtime pushes those rows to the app.
  This is sometimes called the *blackboard* pattern: parts communicate by reading and writing a shared,
  well-defined store.
- **The worker runs on a laptop in India** because some government portals block cloud and foreign IP
  addresses (TRD decision 5). It only needs outbound HTTPS to Supabase, so no port has to be opened.

---

## 3. Components

| Component | Responsibility | Technology | Code |
| --- | --- | --- | --- |
| Mobile app | Conversation UI, read-back, map pin, photos, My complaints, settings, live progress | Expo SDK 58 (React Native 0.88, TypeScript), Expo Router, react-i18next | [`app/`](../app) |
| Shared contract | Schema of a complaint, state machine, step codes, routing, iPGRS text rules. Imported by every other part | TypeScript + zod | [`shared/src/`](../shared/src) |
| `converse` Edge Function | One conversation turn: speech-to-text, LLM, validation, portal text rules | Deno on Supabase Edge Runtime | [`supabase/functions/`](../supabase/functions) |
| Database | Tables, row-level security, state-machine trigger, job queue, RPC functions | Postgres 17 (Supabase) | [`supabase/migrations/`](../supabase/migrations) |
| Filing worker | Claims jobs, fills the portal form in a browser, uploads a screenshot, reports steps | Node.js 24, Playwright (Chromium), Docker | [`worker/`](../worker) |
| Fixtures | A recording of the real iPGRS form so the worker never needs the live site | Playwright HAR + DOM snapshots | [`worker/fixtures/ipgrs/`](../worker/fixtures/ipgrs) |

### Why one shared package matters

```mermaid
flowchart TB
    shared["shared/src<br/>complaint schema, state machine,<br/>step codes, routing, iPGRS rules"]
    app["app (React Native, Metro bundler)"]
    fn["Edge Function (Deno)"]
    worker["worker (Node.js)"]
    sql["SQL migrations"]
    test["migration-sync test"]

    shared --> app
    shared --> fn
    shared --> worker
    sql -. "repeats the same lists" .-> test
    shared --> test
```

The same TypeScript files run in three runtimes: Metro (the app), Deno (the Edge Function) and Node.js
(the worker). The trick is that `shared/` uses only plain TypeScript plus `zod`, and imports its own files
with explicit `.ts` extensions, which all three runtimes accept. The database cannot import TypeScript, so
it repeats a few lists (states, categories, step codes) in `CHECK` constraints; a unit test
([`migration-sync.test.ts`](../shared/test/migration-sync.test.ts)) fails if the SQL and the TypeScript
ever drift apart.

---

## 4. One complaint, end to end

```mermaid
sequenceDiagram
    autonumber
    actor C as Citizen
    participant A as App
    participant F as Edge Function converse
    participant L as LLM (Gemini)
    participant D as Postgres
    participant W as Filing worker
    participant R as Realtime

    C->>A: "Road pe bada khadda hai, bike slip ho rahi hai"
    A->>F: POST /converse {language, mode, history, text}
    F->>L: system prompt + history + JSON schema
    L-->>F: {reply, ready:false, complaint:null}
    F-->>A: reply "Where exactly is it?"
    C->>A: "100 Feet Road near Domlur flyover"
    A->>F: next turn
    F->>L: ...
    L-->>F: {ready:true, complaint:{category:"pothole", ...}}
    F->>F: shape description to iPGRS rules
    F-->>A: read-back + structured complaint
    A->>A: GPS fix, address, map pin, route to Karnataka iPGRS
    C->>A: taps Confirm
    A->>D: insert complaint (Drafted), insert messages
    A->>D: rpc confirm_complaint(id)
    D->>D: state Drafted to Filing, step "confirmed", new filing_jobs row
    W->>D: rpc claim_filing_job (FOR UPDATE SKIP LOCKED)
    D-->>W: job + complaint
    W->>D: steps "opening_portal", "filling_details"
    D-->>R: new complaint_steps rows
    R-->>A: live progress feed
    W->>W: fill steps 1 and 2 on the recorded form, stop at the OTP step
    W->>D: upload screenshot, step "dry_run_complete", state Filed
    R-->>A: "Ready to submit (practice run)"
```

Steps 1 to 10 are synchronous HTTP calls while the user is looking at the screen. From step 15 the user
can close the app: the job lives in the database, the worker picks it up whenever it is running, and the
progress rows wait in the database until the user next opens the complaint.

---

## 5. Data model

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "has"
    AUTH_USERS ||--o{ COMPLAINTS : "files"
    COMPLAINTS ||--o{ CONVERSATION_MESSAGES : "came from"
    COMPLAINTS ||--o{ COMPLAINT_STEPS : "activity log"
    COMPLAINTS ||--o{ FILING_JOBS : "attempts"
    PORTALS ||--o{ COMPLAINTS : "target"
    AUTH_USERS ||--o{ PORTAL_ACCOUNTS : "owns"
    PORTALS ||--o{ PORTAL_ACCOUNTS : "on"
    AUTH_USERS ||--o{ PUSH_TOKENS : "devices"

    PROFILES {
        uuid id PK
        text full_name
        text mobile
        text email
        text language "en or hi"
    }
    COMPLAINTS {
        uuid id PK
        uuid user_id FK
        complaint_state state
        text category
        text summary
        text description
        text severity
        float lat
        float lng
        text address
        text portal_id FK
        text_array photo_paths
        text ticket_number
        text failure_reason
    }
    COMPLAINT_STEPS {
        bigint id PK
        uuid complaint_id FK
        text code "step code, rendered in the user's language"
        jsonb params
    }
    FILING_JOBS {
        bigint id PK
        uuid complaint_id FK
        filing_mode mode "dry_run only"
        job_status status
        int attempts
        int max_attempts
        timestamptz lease_until
        text screenshot_path
    }
    PORTALS {
        text id PK
        text name
        bool enabled
        bool anonymous_allowed
    }
    CONVERSATION_MESSAGES {
        bigint id PK
        uuid complaint_id FK
        text role "user or agent"
        input_mode mode "voice or text"
        text text
    }
    PORTAL_ACCOUNTS {
        uuid id PK
        text portal_id FK
        text username
        uuid password_secret_id "Supabase Vault, Phase 2"
    }
    PUSH_TOKENS {
        uuid user_id PK
        text token PK
    }
```

Things worth noticing:

- **`complaint_steps` stores codes, not sentences.** The worker writes `filling_details`, and the app shows
  "Filling your details" or "आपकी जानकारी भर रहे हैं" depending on the user's language. Changing the
  language later re-translates the whole history.
- **`filing_jobs` is separate from `complaints`.** One complaint can have several attempts (a retry creates
  a new job), and a unique partial index allows at most one *active* job per complaint.
- **`portals.enabled`** keeps Pune PMC in the system while switching it off (its portal is unreachable).

---

## 6. The complaint state machine

```mermaid
stateDiagram-v2
    [*] --> Drafted : app inserts
    Drafted --> Filing : app confirm_complaint()
    Filing --> NeedsYou : worker (OTP, CAPTCHA...)
    NeedsYou --> Filing : worker resumes
    Filing --> Filed : worker (dry run complete)
    Filing --> Failed : worker (reason)
    NeedsYou --> Failed : worker
    Failed --> Filing : app retry_complaint()
    Failed --> Drafted : app cancel_complaint()
    NeedsYou --> Drafted : app cancel_complaint()
    Filed --> [*]
```

The rules are enforced **inside Postgres**, not just in the app:

1. A `BEFORE INSERT` trigger refuses any complaint that does not start as `drafted`.
2. A `BEFORE UPDATE` trigger allows a state change only if the transaction has declared who it is
   (`set_config('bolo.actor', 'app' | 'worker', true)`) **and** the pair (old state, new state) belongs to
   that actor in `allowed_transition()`.
3. Only the RPC functions set `bolo.actor`, and they reset it right after the update. So a user calling
   `UPDATE complaints SET state='filed'` directly through the API gets `illegal complaint transition`.
4. Once a complaint leaves `drafted`, its text can no longer be edited, so what was confirmed is what gets
   filed.

The same table exists in TypeScript ([`stateMachine.ts`](../shared/src/stateMachine.ts)) for the app and
the tests.

---

## 7. Security model

| Role | Who | What it can do |
| --- | --- | --- |
| `anon` | Anyone with the public key, before sign-in | Nothing on our tables (all grants revoked) |
| `authenticated` | A signed-in user (anonymous user in the MVP) | Read and write **its own** rows only, through row-level security; change state only through `confirm_complaint`, `cancel_complaint`, `retry_complaint`, `delete_my_data` |
| `filing_worker` | The worker, via a JWT whose `role` claim is `filing_worker` | No table access at all. Can execute `claim_filing_job`, `worker_add_step`, `worker_set_state`, `worker_release_job`, and write to the `dry-run-screenshots` bucket |
| `service_role` | Server-side admin key | Not used by the app or the worker |

```mermaid
flowchart LR
    subgraph app_side["App (untrusted device)"]
        appkey["publishable key + user JWT"]
    end
    subgraph worker_side["Worker (laptop)"]
        wjwt["JWT role=filing_worker"]
    end
    subgraph server["Supabase"]
        pgrest["PostgREST"]
        rls{"Row-level security<br/>user_id = auth.uid()"}
        rpc["SECURITY DEFINER RPCs<br/>check owner, set actor"]
        trig{"State trigger<br/>allowed_transition()"}
        tables[("Tables")]
        secrets["Edge Function secrets<br/>GEMINI_API_KEY"]
    end
    appkey --> pgrest --> rls --> tables
    appkey --> pgrest --> rpc --> trig --> tables
    wjwt --> pgrest --> rpc
```

Other rules:

- **No secrets in the app.** The app holds only the publishable key. LLM keys are Edge Function secrets.
- **Storage paths start with the user id** (`<user id>/...`), and policies compare that folder with
  `auth.uid()`. One user cannot read another user's photos or screenshots (tested: HTTP 400 for another user).
- **Delete my data** removes complaints (steps, messages and jobs cascade), portal accounts, push tokens,
  profile fields and Storage files.
- **The worker's token is scoped.** Even if it leaked, it could not read profiles or complaints except
  through `claim_filing_job`, which hands out one queued job at a time.

---

## 8. Live progress (Realtime)

The `complaints` and `complaint_steps` tables are in the `supabase_realtime` publication. The app
subscribes with a filter (`complaint_id=eq.<id>`), and Realtime applies row-level security, so a user only
ever receives their own rows. When the worker inserts a step, the detail screen re-renders within a
second, with no polling and no reload. If the app is closed, nothing is lost: the rows are in the table
and are read when the screen opens.

---

## 9. Deployment

```mermaid
flowchart TB
    subgraph dev["Developer laptop (India)"]
        emu["Android emulator / phone<br/>custom dev build"]
        metro["Metro bundler :8081"]
        local["supabase start<br/>(Docker: Postgres, Auth, Storage,<br/>Realtime, Edge Runtime)"]
        wk["worker (node or docker compose)"]
    end
    subgraph cloud["Cloud"]
        gh["GitHub<br/>private repo + Actions CI"]
        hosted["Supabase project bolo-shikayat<br/>ap-south-1 (Mumbai)"]
        llm["Gemini API"]
    end
    emu --> metro
    emu --> local
    wk --> local
    local --> llm
    dev -- "git push" --> gh
    gh -- "typecheck, tests, pgTAP,<br/>worker image build" --> gh
    dev -. "migrations + converse<br/>deployed" .-> hosted
    hosted --> llm
```

The same code runs locally (everything in Docker through the Supabase CLI) and against the hosted project
in Mumbai. The hosted project has the schema and the `converse` function deployed; it still needs
anonymous sign-ins switched on and the `GEMINI_API_KEY` secret set before the app can point at it.

---

## 10. Key decisions and their trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| Postgres as the coordinator (job table + polling) instead of a message broker | One less system to run; jobs survive restarts; easy to inspect with SQL; `SKIP LOCKED` makes concurrent workers safe | Polling adds up to a few seconds of latency |
| Rules in the database (RLS, trigger, RPCs) not only in the app | The app runs on a device we do not control; the database is the last line of defence | More SQL to test (pgTAP covers it) |
| A deterministic Playwright script for the portal, not an LLM clicking around | Government forms need exact, repeatable, reviewable behaviour; an LLM "agent" could pick the wrong department or submit | Each portal needs its own script and fixtures |
| Dry run against recorded fixtures | Never risk filing a fake grievance during development; tests run offline and in CI | Fixtures go stale when the portal changes; re-record with the script |
| LLM behind ports (interfaces) | Switch Gemini to OpenAI or Sarvam by configuration (TRD 6) | A little more code than calling one SDK |
| Anonymous Supabase user in the MVP | Onboarding (phone OTP) is Phase 3; row-level security still works per user | Data is tied to one install until onboarding links it to a phone number |
| OpenStreetMap in a WebView for the map | No Maps key in the app, no billing for the demo | Not Google Maps; no address autocomplete yet |

---

## 11. Known limitations

- Only **potholes** have a verified iPGRS classification. Everything else goes to the AI browser agent
  (TRD decision 36), which has not yet been tried on real portals and cannot pass a login or a captcha.
- The ward officer is matched from a ward name in the address text. An address without a ward name stops
  the dry run (by design: no guessing).
- No push notifications or email yet (Phase 2), no phone OTP onboarding (Phase 3).
- Voice transcription of background noise can produce text like "<noise>" that is shown as a message.
- Migrations on the hosted project were applied through the Supabase MCP tool, so their recorded version ids
  differ from the repository's file names; reconcile before using `supabase db push`.
