<div align="center">

# Bolo Shikayat · बोलो शिकायत

**Speak a civic problem once. An agent prepares it on the official government portal for you.**

[![CI](https://github.com/Avishkar74/boloshikayat/actions/workflows/ci.yml/badge.svg)](https://github.com/Avishkar74/boloshikayat/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000?logo=expo)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%7C%20Edge%20Functions-3ECF8E?logo=supabase&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-filing%20worker-2EAD33?logo=playwright&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-everywhere-3178C6?logo=typescript&logoColor=white)

[Architecture](docs/ARCHITECTURE.md) · [How the agent works](docs/AGENT.md) · [Development](docs/DEVELOPMENT.md) · [PRD](docs/PRD.md) · [TRD](docs/TRD.md)

</div>

---

Reporting a pothole in India means finding the right portal, filling a long English form, choosing the
right department out of hundreds, and passing an OTP. Most people give up.

With Bolo Shikayat a citizen **speaks or types the problem in English or Hindi**, confirms a short
read-back, and closes the app. An LLM turns their words into a structured complaint; a background worker
then fills the official **Karnataka iPGRS** grievance form, choosing the department and ward officer
itself, and shows every step it took.

> **Demo safety:** the worker shows the user the filled form and submits only after they allow it. By default
> it runs in **rehearsal** mode against a recorded copy of the portal with all network blocked, so nothing
> reaches the government. Filing for real needs `SUBMIT_MODE=live` on the worker (TRD decision 33).

## Screenshots

| Talk in Hinglish | Read-back with map pin | Done, close the app |
| :---: | :---: | :---: |
| <img src="docs/screenshots/01-conversation.png" width="240" alt="Conversation"> | <img src="docs/screenshots/02-readback-map.png" width="240" alt="Read-back card with map"> | <img src="docs/screenshots/03-done.png" width="240" alt="Done screen"> |
| **Live progress and retry** | **A real failure, explained** | **My complaints** |
| <img src="docs/screenshots/04-live-progress.png" width="240" alt="Live progress"> | <img src="docs/screenshots/05-failed-retry.png" width="240" alt="Failed with Try again"> | <img src="docs/screenshots/06-my-complaints.png" width="240" alt="My complaints"> |
| **Settings in Hindi** | **The filled portal form, stopped at the OTP gate** | |
| <img src="docs/screenshots/07-settings-hindi.png" width="240" alt="Settings in Hindi"> | <img src="docs/screenshots/08-portal-otp-gate.png" width="360" alt="iPGRS form filled by the worker"> | |

**First launch: onboarding** (welcome, language, a three-card demo, your details with validation, consent, then permissions one at a time):

| | | | | | |
| :---: | :---: | :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/10-onboarding-welcome.png" width="130" alt="Welcome"> | <img src="docs/screenshots/11-onboarding-language.png" width="130" alt="Language"> | <img src="docs/screenshots/12-onboarding-demo.png" width="130" alt="Demo"> | <img src="docs/screenshots/13-onboarding-profile.png" width="130" alt="Profile validation"> | <img src="docs/screenshots/14-onboarding-consent.png" width="130" alt="Consent"> | <img src="docs/screenshots/15-onboarding-permission.png" width="130" alt="Permission"> |

**Admin dashboard** at `/admin` on the web build (read-only, live; see [DEVELOPMENT.md §6.1](docs/DEVELOPMENT.md)):

<img src="docs/screenshots/17-admin-complaint.jpg" width="640" alt="Admin dashboard with a complaint expanded">

*The app screenshots are from the Android emulator running this repository. The first one includes two voice
clips the emulator's simulated microphone turned into "00:01" and "&lt;noise&gt;"; the agent asked again.*

## How it works

```mermaid
flowchart LR
    U(["Citizen"]) -- "voice or text" --> A["Expo app"]
    A -- "one turn" --> F["Edge Function<br/>converse"]
    F -- "speech to text,<br/>JSON reply" --> L["LLM<br/>(Gemini / OpenAI)"]
    A -- "confirm" --> D[("Postgres<br/>job queue + state machine")]
    W["Filing worker<br/>Playwright"] -- "claim job,<br/>write steps" --> D
    W -- "fills, stops at OTP" --> P["iPGRS form<br/>(recorded)"]
    D -- "Realtime" --> A
```

1. **Understand.** The `converse` Edge Function transcribes voice, sends the conversation to the LLM with a
   strict JSON schema, validates the answer, and shapes the description to the portal's rules. The citizen
   sees and confirms the exact text that will be filed.
2. **Route.** The app takes a GPS fix, lets the citizen adjust a map pin, and routes Bengaluru to
   Karnataka iPGRS.
3. **Act.** Confirm queues a job in Postgres. The worker claims it (`FOR UPDATE SKIP LOCKED`), fills steps
   1 and 2 of the portal form in a real browser, stops at step 3, and uploads a screenshot.
4. **Show.** Every action is a row in an event log that streams to the phone over Realtime, in the user's
   language.

Read [How the agent works](docs/AGENT.md) for the system prompt, the output schema, the agent's tools and
how the two halves coordinate, and [Architecture](docs/ARCHITECTURE.md) for data flow, the state machine,
the security model and deployment.

## Features

- First-launch onboarding: language, a short demo, profile, consent and permissions with reasons (set `EXPO_PUBLIC_ONBOARDING=off` to skip)
- Voice **or** text on every turn in **23 languages** (English and the 22 scheduled languages of India, as Sarvam AI supports them); voice replies spoken by Sarvam AI in 11 of them (the device voice otherwise)
- Structured complaint with category, urgency, summary and a portal-ready description
- GPS location with a draggable map pin (OpenStreetMap, no API key), photos from the gallery (several at once) or the camera
- Filing on Karnataka iPGRS: classification, district, taluk, ward officer and the complainant's details; the user sees what was filled and allows the submit (rehearsal by default)
- **Needs you**: when the portal asks for something the agent does not know (a parent's name, gender, an OTP) the user gets a notification, sees what is needed and why, and answers; OTPs are never stored
- Push notifications: Expo push on Android, Web Push in the browser, and an in-app banner
- A web app from the same codebase with a landing page, live at https://bolo-shikayat.vercel.app
- My complaints with live progress, the filled-form screenshot, plain-language failure reasons, Try again
- Settings: language, profile, permission status, delete my data
- Read-only admin dashboard at `/admin` (web): every user, complaint, conversation, filing job and dry-run screenshot, live
- Security in the database: row-level security, a state-machine trigger, a scoped worker role
- LLM providers behind interfaces: Gemini today, OpenAI by changing one variable

## Tech stack

| Layer | Choice |
| --- | --- |
| Mobile | Expo SDK 58, React Native 0.88, TypeScript, Expo Router, react-i18next, Leaflet in a WebView |
| Backend | Supabase: Postgres 17, Auth, Storage, Realtime, Edge Functions (Deno) |
| AI | Sarvam `saaras:v4` for speech-to-text (Hindi and English), Google Gemini (`gemini-3.5-flash-lite`) for the conversation; OpenAI adapters ready |
| Filing worker | Node.js 24, Playwright (Chromium), Docker |
| Shared contract | TypeScript + zod, used by the app, the function and the worker |
| Quality | node:test, pgTAP, GitHub Actions, Conventional Commits |

## Quick start

**See it in a browser in one command** (only Docker needed; no `.env`, no keys):

```powershell
git clone https://github.com/Avishkar74/boloshikayat.git
cd boloshikayat
docker compose up --build
```

Open http://localhost:8080. The web build talks to the hosted Supabase project; anything that needs a key
that is not set (for example the AI key on the server) says "<KEY> is not set" instead of crashing.
Every setting is listed in [.env.example](.env.example).

**Full local development** needs Node 24, Docker, the Supabase CLI 2.106 and, for the app, the Android SDK:

```powershell
npm install
supabase start
copy supabase\functions\.env.example supabase\functions\.env   # add GEMINI_API_KEY
npm run functions:serve
npm test; npm run typecheck; supabase test db
```

Run the worker and build the app with the steps in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Repository

| Path | What |
| --- | --- |
| [`app/`](app) | Expo app |
| [`shared/`](shared) | Complaint schema, state machine, step codes, routing, iPGRS text rules |
| [`supabase/`](supabase) | Migrations, RLS, pgTAP tests, the `converse` Edge Function |
| [`worker/`](worker) | Filing worker, iPGRS fixtures and the recorder that made them |
| [`docs/`](docs) | PRD, TRD, architecture, agent, development, screenshots |

## Project status

| Area | Status |
| --- | --- |
| Conversation agent (voice and text, en/hi, schema-validated, Gemini/OpenAI ports) | Done |
| App: Report, read-back, map pin, photos, My complaints, detail, settings, Hindi | Done, verified on the emulator |
| Database: schema, RLS, state machine, job queue, worker role, delete my data, admin read access, Needs you requests | Done, 28 pgTAP tests |
| Needs you requests (details and OTP) and notifications | Done, verified end to end locally; phone push needs an EAS project and FCM |
| 23 languages, landing page, web app | Done; live at https://bolo-shikayat.vercel.app |
| Admin dashboard (`/admin`, read-only, live) | Done, verified in the browser |
| Filing worker: iPGRS dry run through step 3, Docker image | Done (pothole category) |
| CI: typecheck, 42 unit tests, pgTAP, worker image | Green |
| Hosted Supabase (Mumbai): schema and `converse` deployed | Needs anonymous sign-in and the Gemini secret |
| Google Maps with address search, phone OTP onboarding, more iPGRS categories | Next |

## License

[MIT](LICENSE)
