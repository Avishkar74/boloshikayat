# How the agent works

"Agent" in Bolo Shikayat means the whole chain that takes a citizen's words and turns them into a filled
government form. It has two halves with very different designs:

| | Conversation agent | Filing agent |
| --- | --- | --- |
| Job | Understand: turn speech or text into a structured complaint | Act: fill the official portal form with it |
| Where it runs | Supabase Edge Function `converse` (Deno) | Filing worker on a laptop in India (Node.js) |
| Brain | An LLM (Gemini now, OpenAI later) with a strict output schema | A deterministic Playwright script, no LLM |
| Talks to | The app (HTTP), the LLM provider | The database (job queue), a browser |
| Freedom | Chooses words and asks follow-up questions | None: follows the portal script exactly, stops at the OTP gate |

This split is deliberate. Language is fuzzy, so an LLM is the right tool for understanding it. A government
form is not fuzzy: picking the wrong department, guessing a ward, or pressing Submit by mistake has real
consequences, so the part that touches the portal is ordinary, testable code.

---

## 1. The big picture

```mermaid
flowchart LR
    subgraph understand["Conversation agent (Edge Function)"]
        direction TB
        stt["Transcriber port<br/>speech to text"]
        llm["JsonChatModel port<br/>LLM with JSON schema"]
        val["zod validation<br/>+ one retry"]
        fin["Finalizer<br/>iPGRS description rules"]
        stt --> llm --> val --> fin
    end
    subgraph app["App (on the phone)"]
        direction TB
        gps["GPS + reverse geocode"]
        pin["Map pin"]
        route["Routing<br/>Bengaluru to iPGRS"]
        confirm["Read-back + Confirm"]
    end
    subgraph db["Postgres (coordinator)"]
        jobs[("filing_jobs<br/>queue")]
        steps[("complaint_steps<br/>event log")]
    end
    subgraph act["Filing agent (worker)"]
        direction TB
        claim["Claim job<br/>SKIP LOCKED + lease"]
        filer["IpgrsFiler<br/>Playwright, offline replay"]
        shot["Screenshot + final state"]
        claim --> filer --> shot
    end
    app -- "turns" --> understand
    understand -- "complaint" --> app
    confirm -- "confirm_complaint()" --> jobs
    jobs --> claim
    filer -- "progress" --> steps
    steps -- "Realtime" --> app
```

---

## 2. The conversation agent

### 2.1 What it is allowed to use ("tools")

The LLM in this project does **not** call tools on its own (no function calling, no browsing, no database
access). Instead, the surrounding code gives it a fixed pipeline. Each capability is an interface (a
"port") with one or more implementations (an "adapter"):

| Capability | Port | Adapters | Notes |
| --- | --- | --- | --- |
| Speech to text | `Transcriber` | `SarvamTranscriber` (default), `GeminiTranscriber`, `OpenAITranscriber` | The app records 16 kHz mono AAC in an M4A file (WebM on the web), which all three accept. Sarvam `saaras:v4` is built for Indian languages; recordings stop at 28 s because its synchronous API takes at most 30 s |
| Conversation and structuring | `JsonChatModel` | `GeminiChatModel`, `OpenAIChatModel` | Called with a system prompt, the history and a JSON schema; returns parsed JSON |
| Portal-specific text rules | `ComplaintFinalizer` (a function) | `formatIpgrsDescription` | Makes the description pass the portal's validation before the user sees it |
| Logging | `Logger` | `console.error` | Injected so tests can silence it |

On the phone, the app adds its own capabilities around the agent: **GPS** (expo-location, high accuracy,
no Google prompt), **reverse geocoding** (address and city from coordinates), a **map pin** the user can
drag, the **camera and gallery** for photos, and **on-device text-to-speech** to read voice replies aloud.

### 2.2 Ports and adapters (the SOLID part)

```mermaid
classDiagram
    class ComplaintAgent {
        -chat: JsonChatModel
        -transcriber: Transcriber
        -finalize: ComplaintFinalizer
        +turn(request) AgentTurn
    }
    class JsonChatModel {
        <<interface>>
        +completeJson(system, messages, schema) unknown
    }
    class Transcriber {
        <<interface>>
        +transcribe(audio, language) string
    }
    class GeminiChatModel
    class OpenAIChatModel
    class GeminiTranscriber
    class OpenAITranscriber
    class SarvamTranscriber
    class factory {
        +createChatModel(env) JsonChatModel
        +createTranscriber(env) Transcriber
    }
    ComplaintAgent --> JsonChatModel
    ComplaintAgent --> Transcriber
    JsonChatModel <|.. GeminiChatModel
    JsonChatModel <|.. OpenAIChatModel
    Transcriber <|.. GeminiTranscriber
    Transcriber <|.. OpenAITranscriber
    Transcriber <|.. SarvamTranscriber
    factory ..> GeminiChatModel : creates
    factory ..> OpenAIChatModel : creates
    factory ..> GeminiTranscriber : creates
    factory ..> OpenAITranscriber : creates
    factory ..> SarvamTranscriber : creates
```

- **Single responsibility:** the agent orchestrates a turn; adapters only speak HTTP to one provider; the
  factory only reads configuration; `converse/index.ts` only wires things together and serves HTTP.
- **Open/closed:** adding Sarvam means one new adapter file and one `case` in the factory. The agent does
  not change.
- **Dependency inversion:** `ComplaintAgent` depends on the two interfaces, never on Gemini or OpenAI.
  That is also why it can be unit-tested with fake providers (see `complaintAgent.test.ts`).

Switching provider is configuration only (`supabase/functions/.env` locally, Edge Function secrets when
hosted):

| Variable | Values | Default |
| --- | --- | --- |
| `LLM_PROVIDER` | `gemini`, `openai` | `gemini` |
| `STT_PROVIDER` | `sarvam`, `gemini`, `openai` | same as `LLM_PROVIDER` (set `sarvam`) |
| `SARVAM_API_KEY`, `SARVAM_STT_MODEL` | Sarvam key, model id | -, `saaras:v4` |
| `GEMINI_MODEL` | any Gemini model id | `gemini-3.5-flash-lite` |
| `GEMINI_THINKING_LEVEL` | `minimal`, `low`, `medium`, `high` | `low` |
| `OPENAI_MODEL`, `OPENAI_STT_MODEL` | OpenAI model ids | `gpt-5-mini`, `gpt-4o-mini-transcribe` |

Why `gemini-3.5-flash-lite` with low thinking: measured on the free tier, it returned a schema-valid
complaint in about 1 second, while `gemini-3.5-flash` timed out after 60 seconds and the 2.5 models are no
longer available to new keys.

### 2.3 One turn, step by step

```mermaid
flowchart TD
    start(["POST /converse"]) --> parse{"Request valid?<br/>(zod ConverseRequest)"}
    parse -- no --> e400["HTTP 400 with the issues"]
    parse -- yes --> mode{"mode"}
    mode -- text --> text["transcript = typed text"]
    mode -- voice --> stt["Transcriber.transcribe(audio)"]
    stt -- error or empty --> sorry["Reply: 'Sorry, I didn't get that'<br/>(in the user's language)"]
    stt --> text
    text --> llmcall["JsonChatModel.completeJson<br/>(system prompt, history + transcript, schema)"]
    llmcall --> check{"Valid LlmTurn?<br/>and complaint present when ready?"}
    check -- yes --> final["Finalizer: shape description<br/>to iPGRS rules"]
    final --> ok(["{reply, ready, complaint, transcript}"])
    check -- "no (attempt 1)" --> llmcall
    check -- "no (attempt 2)" --> sorry
```

Two attempts, then a polite clarifying question: the agent never returns something that has not passed
validation, and a provider outage turns into "could you say that again" instead of a crash.

### 2.4 The system prompt

This is the exact prompt (shown for Hindi; the second line says "English" for English users). It lives in
[`supabase/functions/_shared/agent/prompt.ts`](../supabase/functions/_shared/agent/prompt.ts).

```text
You help an Indian citizen report a civic problem (pothole, garbage, streetlight, drainage, sewage, water supply, illegal dumping).
Reply in Hindi, short and friendly, in plain words. The user may mix Hindi and English; understand both.
Collect: what the problem is, and where exactly it is (a landmark or street). Only treat the complaint as anonymous if the user asks; default false.
Ask at most one follow-up question per turn, and only for missing essentials. Never ask for name, phone or email.
When you know what and where, set ready=true, fill complaint, and make reply a one-sentence read-back that asks the user to confirm.
Until then set ready=false and complaint=null.
category must be one of: pothole, garbage, streetlight, drainage, sewage, water_supply, illegal_dumping, other.
severity: low (inconvenience), medium (affects daily use), high (safety risk or many people affected).
summary: under 120 characters, in English. description: a clear English description for the department, 30 to 80 words, using only letters, digits, commas and periods (no other punctuation).
locationText: the place as the user described it. userWords: the user's own words across turns, verbatim.
```

Why each line is there:

| Line | Reason |
| --- | --- |
| Role and list of problems | Keeps the model on civic issues and hints at the categories |
| Reply language, Hinglish | Users mix Hindi and English; the reply must be in the language they chose |
| What to collect | Only two things are essential: *what* and *where*. Anonymity is opt-in (PRD) |
| One follow-up, never ask for personal data | The PRD target is a confirmed complaint in under two minutes; identity comes from the profile, not the chat |
| `ready` / read-back | The app shows the read-back card only when `ready=true`; the reply doubles as the spoken read-back |
| Category and severity definitions | Matches the database `CHECK` constraints so every value is storable |
| English summary and plain description | The portal is in English and its description field rejects most punctuation |
| `userWords` verbatim | Keeps the citizen's own words for the record, separate from the cleaned description |

### 2.5 The output contract

The model must answer with JSON that matches this schema. It is generated from the zod type `LlmTurn` in
[`shared/src/converse.ts`](../shared/src/converse.ts) and sent to Gemini as `responseJsonSchema` (to OpenAI
as `response_format: json_schema`):

```json
{
  "type": "object",
  "properties": {
    "reply": { "type": "string", "minLength": 1, "maxLength": 1000 },
    "ready": { "type": "boolean" },
    "complaint": {
      "anyOf": [
        {
          "type": "object",
          "properties": {
            "category": { "type": "string", "enum": ["pothole", "garbage", "streetlight", "drainage", "sewage", "water_supply", "illegal_dumping", "other"] },
            "summary": { "type": "string", "minLength": 3, "maxLength": 120 },
            "description": { "type": "string", "minLength": 3, "maxLength": 2000 },
            "severity": { "type": "string", "enum": ["low", "medium", "high"] },
            "locationText": { "type": "string", "maxLength": 300 },
            "anonymousRequested": { "type": "boolean" },
            "userWords": { "type": "string", "minLength": 1, "maxLength": 4000 }
          },
          "required": ["category", "summary", "description", "severity", "locationText", "anonymousRequested", "userWords"],
          "additionalProperties": false
        },
        { "type": "null" }
      ]
    }
  },
  "required": ["reply", "ready", "complaint"],
  "additionalProperties": false
}
```

The provider is asked to follow the schema, **and** the response is validated again with zod, because a
schema hint is not a guarantee. A real exchange from the emulator:

```jsonc
// turn 1: "Road pe bada khadda hai, bike slip ho rahi hai"
{ "reply": "आपकी समस्या दर्ज करने के लिए, कृपया बताएं कि यह गड्ढा किस सड़क या लैंडमार्क के पास है?",
  "ready": false, "complaint": null }

// turn 2: "Kothrud bus stop ke paas, Karve Road par"
{ "reply": "मैंने कार्वे रोड पर कोथरूड बस स्टॉप के पास ... क्या आप इसे दर्ज करने की पुष्टि करते हैं?",
  "ready": true,
  "complaint": { "category": "pothole", "severity": "high",
                 "summary": "Large pothole causing bikes to slip on Karve Road near Kothrud bus stop",
                 "description": "A large pothole on Karve Road near Kothrud bus stop is causing motorcycles to slip, ...",
                 "locationText": "Near Kothrud bus stop, Karve Road", "anonymousRequested": false,
                 "userWords": "Road pe bada khadda hai, bike slip ho rahi hai Kothrud bus stop ke paas, Karve Road par" } }
```

### 2.6 The finalizer: making text the portal accepts

iPGRS rejects a description that is under 25 words, over 250 words or 2000 characters, or contains anything
other than English or Kannada letters, digits, spaces, commas and periods. `formatIpgrsDescription`
([`shared/src/ipgrs.ts`](../shared/src/ipgrs.ts)):

1. turns `! ? ; :` into periods and removes every other disallowed character;
2. if the text is under 25 words, appends plain sentences built **only from the complaint's own fields**
   ("The problem is at 100 Feet Road near Domlur flyover. This complaint is about a damaged road with a
   pothole, and its urgency is high. ..."), never invented facts;
3. cuts long text at a word boundary.

It runs in the Edge Function **before** the read-back, so the user confirms exactly the text that will be
filed, and again in the worker as a safety net. The address gets the same treatment
(`formatIpgrsAddress`): phone geocoders start addresses with a Plus Code such as `XJ6Q+9FX`, which the
portal's address pattern rejects.

---

## 3. Coordination: how the halves work together

Nothing calls the worker. The database coordinates everything:

```mermaid
sequenceDiagram
    participant A as App
    participant D as Postgres
    participant W1 as Worker 1
    participant W2 as Worker 2 (optional)
    A->>D: confirm_complaint(id)
    Note over D: complaint Filing<br/>filing_jobs row status=queued
    W1->>D: claim_filing_job('w1')
    W2->>D: claim_filing_job('w2')
    Note over D: FOR UPDATE SKIP LOCKED:<br/>w1 gets the row, w2 gets null
    D-->>W1: job (status=running, attempts=1, lease 10 min)
    D-->>W2: null
    W1->>D: worker_add_step(opening_portal)
    W1->>D: worker_add_step(filling_details)
    alt dry run reaches the OTP gate
        W1->>D: worker_add_step(dry_run_complete)
        W1->>D: worker_set_state(filed, screenshot)
    else the portal refuses something
        W1->>D: worker_set_state(failed, reason)
    else unexpected error (crash, timeout)
        W1->>D: worker_release_job(error)
        Note over D: back to queued, retried until max_attempts (3)
    end
```

The mechanisms that make this safe:

- **`FOR UPDATE SKIP LOCKED`**: two workers polling at the same moment never take the same job.
- **Leases**: a claimed job carries `lease_until`. If a worker dies mid-job, the lease expires and another
  worker can claim it.
- **Attempts**: unexpected errors release the job back to the queue; after three attempts the complaint
  becomes `failed` with the reason. Portal-side refusals (unmapped category, no ward found) fail at once,
  because retrying would give the same answer.
- **Event log**: every action is a row in `complaint_steps`, which doubles as the audit trail of what the
  agent did on the citizen's behalf (PRD: "whatever the agent did appears in the activity log").

---

## 4. The filing agent

### 4.1 Its tools

| Tool | What it does | Code |
| --- | --- | --- |
| Playwright Chromium | A real browser, one isolated context per job | [`filer.ts`](../worker/src/portals/ipgrs/filer.ts) |
| Offline replay | Answers every portal request from the recorded HAR; blocks all other network | `offlineContext()` |
| Form spec | Selectors, limits and field order of the iPGRS form | [`form.ts`](../worker/src/portals/ipgrs/form.ts) |
| Classification map | Our category to the portal's department path (only pothole is verified) | `IPGRS_CLASSIFICATION` |
| Taluk picker | Nearest Bengaluru Urban taluk to the GPS point | `nearestTaluk()` |
| Ward officer matcher | Finds the ward's Assistant Executive Engineer from a ward name in the address | `pickOfficer()` |
| Text formatters | Description and address rules | `formatIpgrsDescription`, `formatIpgrsAddress` |
| Queue client | Claim, steps, state, release, screenshot upload | [`queue.ts`](../worker/src/queue.ts) |

### 4.2 What one dry run does

```mermaid
flowchart TD
    a(["Claimed job"]) --> m{"Dry run mode?"}
    m -- "no (submit)" --> refuse["Fail: submit_mode_disabled"]
    m -- yes --> map{"Category mapped<br/>for iPGRS?"}
    map -- no --> nomap["Fail: ipgrs_category_not_mapped"]
    map -- yes --> open["Open recorded form<br/>step: opening_portal"]
    open --> s1["Step 1: description, district 5,<br/>nearest taluk, pincode, address<br/>step: filling_details"]
    s1 --> n1{"Reached step 2?"}
    n1 -- no --> rej1["Fail: ipgrs_step1_rejected<br/>(screenshot kept)"]
    n1 -- yes --> s2["Step 2: Urban Development, GBA,<br/>Providing Roads-4, 'Road broken or not maintained'"]
    s2 --> off{"Ward name in address?"}
    off -- no --> noward["Fail: ipgrs_ward_officer_not_found"]
    off -- yes --> pick["Choose the ward's AEE"] --> n2{"Step 3 visible?"}
    n2 -- no --> rej2["Fail: ipgrs_step2_rejected"]
    n2 -- yes --> stop["STOP. Do not touch mobile, OTP or Submit"]
    stop --> done(["Screenshot, step dry_run_complete,<br/>state Filed"])
```

### 4.3 Safety rails

1. **Dry run is the only mode.** A `submit` job is refused before a browser opens.
2. **No live portal traffic.** `context.route("**/*", abort)` blocks every request, then the HAR answers
   only the portal's own URLs. Nothing leaves the machine during a dry run.
3. **Stops at the human gate.** The worker never types a mobile number, requests an OTP, or presses Submit.
4. **Ignores the portal's own guess.** After step 1 the portal suggests a classification and applies it
   automatically; for a city pothole it suggested BDA, the misrouting the PRD warns about. The worker strips
   that suggestion and chooses the department itself.
5. **Never guesses.** No verified mapping or no ward name means the job stops with a reason the user can
   read, not a plausible-looking wrong answer.
6. **Scoped credentials.** The worker's JWT can only call the four worker functions and upload screenshots.

### 4.4 How the fixtures were made

[`worker/scripts/record-ipgrs.ts`](../worker/scripts/record-ipgrs.ts) drove the live form once, from India,
with a sample pothole complaint and no personal data. It recorded every request into a HAR file, saved the
page and a screenshot at each step, walked each classification path the worker uses so their dropdown
responses are in the recording, scrubbed cookies, and stopped as soon as step 3 appeared. Leaving step 1
does send the description to the portal's draft endpoint (`/GrievanceFiling/Summary`); that creates a
temporary draft, not a grievance. The full field-by-field description is TRD Appendix A.

---

## 5. A worked example: the Domlur pothole

What actually happened on the emulator, step by step:

1. The user typed *"Big pothole on 100 Feet Road near Domluru flyover, bikes are slipping"* with the GPS
   at Domlur, Bengaluru.
2. The conversation agent answered `ready=true` with category `pothole`, severity `high` and a 35-word
   description; the finalizer left it unchanged because it already passed the rules.
3. The app geocoded the GPS point to *"XJ6Q+9FX, Domlur I Stage, Domlur Village, Domlur, Bengaluru,
   Karnataka 560071, India"*, routed it to Karnataka iPGRS, and showed the map pin.
4. Confirm created job 2. The worker claimed it, filled step 1, and **the portal refused the address**: its
   pattern does not allow the `+` in the Plus Code. The job failed with `ipgrs_step1_rejected`, and the
   detail screen showed the portal's own red error in the screenshot.
5. Fix: `formatIpgrsAddress` drops Plus Codes; `pickOfficer` treats "Domlur" and "Domluru" as the same ward
   name (Kannada names are written with or without a final "u").
6. The user tapped **Try again**. Job 3 filled steps 1 and 2 (taluk Bengaluru East, pincode 560071, ward
   112 Domluru officer) and stopped at step 3. The activity log updated live: *Trying again, Opening
   Karnataka iPGRS, Filling your details, Ready to submit (practice run)*.

This is the loop the architecture is designed for: a real failure, visible to the user in plain words with
evidence, fixed in code with a test, and retried with one tap.
