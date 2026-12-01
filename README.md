<div align="center">

# Bolo Shikayat · बोलो शिकायत

**Speak a civic problem once. An agent fills the official government portal for you, shows you everything, and submits only with your permission.**

**Live:** https://bolo-shikayat.vercel.app

[![CI](https://github.com/Avishkar74/boloshikayat/actions/workflows/ci.yml/badge.svg)](https://github.com/Avishkar74/boloshikayat/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000?logo=expo)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%7C%20Edge%20Functions-3ECF8E?logo=supabase&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-filing%20worker-2EAD33?logo=playwright&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-everywhere-3178C6?logo=typescript&logoColor=white)

[Architecture](docs/ARCHITECTURE.md) · [How the agent works](docs/AGENT.md) · [Development](docs/DEVELOPMENT.md) · [Design](docs/DESIGN.md) · [PRD](docs/PRD.md) · [TRD](docs/TRD.md)

</div>

---

Reporting a pothole in India means finding the right portal, filling a long English form, choosing the
right department out of hundreds, and passing an OTP. Most people give up.

With Bolo Shikayat a citizen **speaks or types the problem in any of 23 Indian languages**, checks a short
read-back with a map, and confirms. An LLM turns their words into a structured complaint and the app says
up front **who files it**:

- **The agent files it** (any civic problem, on any web portal in the coverage list): a background worker
  opens the official grievance portal in a real browser and fills it. Bengaluru potholes on **Karnataka
  iPGRS** use a tested script; every other portal is filled by an **AI browser agent** that reads each page
  and acts on it. The app shows live progress and a live picture of the form, asks for any missing detail,
  then shows **every filled value for approval**. Only after the citizen approves and types the OTP does
  the agent submit. A portal that needs a login or a captcha is handed back to the citizen.
- **You file it** (WhatsApp and phone channels, or a portal the agent could not finish): the app prepares
  the text and links to the right channel, chosen from 66 across India.

> **Demo safety:** by default the worker runs in **rehearsal** (test) mode and **never submits**. The iPGRS
> script uses a recorded copy of the portal with all other network blocked. The AI agent opens the **real**
> portal, types the citizen's details into it and stops before submit. Filing for real needs
> `SUBMIT_MODE=live` on the worker (TRD decisions 33 and 36). Neither live path has been run against a real
> portal, and the AI agent has so far been tested only on local stand-in pages.

## Screenshots

<img src="docs/screenshots/v2-00-landing.png" width="820" alt="Landing page on the web">

| Tell it the problem | Check where it goes | Filing, with a live view of the form |
| :---: | :---: | :---: |
| <img src="docs/screenshots/v2-01-report.png" width="240" alt="Report screen with the microphone"> | <img src="docs/screenshots/v2-02-agent-files.png" width="240" alt="Read-back: Bolo files this for you"> | <img src="docs/screenshots/v2-04-filling-live.png" width="240" alt="Bolo is filling the form, with a live picture"> |
| **Check every value, then approve** | **Enter the OTP** | **Done (test mode)** |
| <img src="docs/screenshots/v2-05-approval.png" width="240" alt="Check, then approve"> | <img src="docs/screenshots/v2-06-otp.png" width="240" alt="Enter the OTP"> | <img src="docs/screenshots/v2-07-test-done.png" width="240" alt="Test run finished, nothing submitted"> |
| **My complaints** | | |
| <img src="docs/screenshots/v2-08-my-complaints.png" width="240" alt="My complaints in three groups"> | | |

*Web build at phone width with sample data (1 December 2026), in test mode with the recorded copy of the
iPGRS portal.*

## How it works

```mermaid
flowchart LR
    U(["Citizen"]) -- "voice or text" --> A["App<br/>(Android + web)"]
    A -- "one turn" --> F["Edge Function<br/>converse"]
    F -- "speech to text and spoken reply" --> S["Sarvam AI"]
    F -- "JSON reply" --> L["LLM<br/>(Gemini / OpenAI)"]
    A -- "confirm, answers, approval" --> D[("Postgres<br/>job queue + state machine")]
    W["Filing worker<br/>Playwright"] -- "claim job, steps,<br/>questions, live picture" --> D
    W -- "fill, OTP, submit" --> P["Government portal<br/>(iPGRS script or AI browser agent)"]
    D -- "Realtime" --> A
```

1. **Understand.** The `converse` Edge Function transcribes voice (Sarvam), sends the conversation to the
   LLM with a strict JSON schema, validates the answer, shapes the description to the portal's rules and,
   for a voice turn, returns the reply as speech. The citizen sees and confirms the exact text that will be filed.
2. **Route.** The app takes a GPS fix, lets the citizen adjust a map pin, and picks the channel. A complaint whose
   channel is a web portal goes to the agent; WhatsApp and phone channels are handed off.
3. **Act.** Confirm queues a job. The worker claims it (`FOR UPDATE SKIP LOCKED`, up to 3 at once, with a
   heartbeat so the app knows it is online), fills the form, asks the citizen for anything missing, and
   sends a picture of its browser every 2 seconds.
4. **Ask permission.** The worker shows every filled value and waits. After approval it sends the OTP,
   the citizen types it, and the worker submits. The database refuses a submit without that approval and
   never retries one whose outcome is unknown, so a grievance is never filed twice.
5. **Show.** Every action is a step that streams to the phone over Realtime, in the user's language.

Read [How the agent works](docs/AGENT.md) for the system prompt, the output schema, the agent's tools and
how the two halves coordinate, and [Architecture](docs/ARCHITECTURE.md) for data flow, the state machine,
the security model and deployment.

## Features

- Google or e-mail sign-in, onboarding with a first-time demo built from the real screens, one mobile number per account
- Voice **or** text on every turn in **23 languages** (English and the 22 scheduled languages of India); speech-to-text by Sarvam AI, replies spoken by Sarvam AI in 11 of them (the device voice otherwise)
- Structured complaint with category, urgency, summary and a portal-ready description
- GPS location with a draggable map pin and address search (OpenStreetMap, no API key), photos from the gallery or camera
- "Who files this" shown before confirming, with the reason when the citizen must file it themselves
- Filing on Karnataka iPGRS by the agent: classification, district, taluk, ward officer and the complainant's details; live progress and a live picture of the form; approval of every filled value; OTP; submit
- **Needs you**: when the portal asks for something the agent does not know (a parent's name, gender, the OTP) the citizen is notified, sees what is needed and why, and answers; OTPs are never stored
- Hand-off for everything else: the prepared text, Copy, and a link to the right one of 66 portals and helplines
- Push notifications (Expo on Android, Web Push in the browser) and an in-app "Needs you" callout
- My complaints grouped into Needs you, In progress and Done; failure reasons in plain words with Try again
- Settings: language, profile, permission status, delete my data
- Read-only admin dashboard at `/admin` (web): every user, complaint, conversation, filing job and screenshot, live
- Security in the database: row-level security, a state-machine trigger, a scoped worker role, approval-gated submit
- AI providers behind interfaces: Gemini or OpenAI for the conversation, Sarvam, Gemini or OpenAI for speech, by configuration

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Expo SDK 58, React Native 0.88 (Android and web from one codebase), TypeScript, Expo Router, react-i18next, Leaflet |
| Backend | Supabase: Postgres 17, Auth, Storage, Realtime, Edge Functions (Deno) |
| AI | Sarvam `saaras:v4` speech-to-text and `bulbul:v3` text-to-speech, Google Gemini (`gemini-3.5-flash-lite`) for the conversation; OpenAI adapters ready |
| Filing worker | Node.js 24, Playwright (Chromium), Docker; runs anywhere with internet, no open ports |
| Hosting | Vercel (web), Supabase (database, auth, functions), the worker on a laptop or any always-on server in India |
| Shared contract | TypeScript + zod, used by the app, the function and the worker |
| Quality | node:test, pgTAP, GitHub Actions, Conventional Commits |

## Quick start

**See it in a browser in one command** (only Docker needed; no `.env`, no keys):

```powershell
git clone https://github.com/Avishkar74/boloshikayat.git
cd boloshikayat
docker compose up --build
```

Open http://localhost:8080. The web build talks to the hosted Supabase project, so sign-up, the
conversation and filing work as on the live site; anything that needs a key that is not set says
"<KEY> is not set" instead of crashing. Every setting is listed in [.env.example](.env.example).

To try a filing without touching a real portal: sign up, report a pothole in Bengaluru (for example near
Domlur flyover), confirm, and follow the complaint screen. Filing moves only while a filing worker is connected to the project (see
[DEVELOPMENT.md](docs/DEVELOPMENT.md) section 5a); without one the app says the filing agent is offline.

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
| [`supabase/`](supabase) | Migrations, RLS, pgTAP tests, Edge Functions (`converse`, `send-otp`, `geocode`, `link-phone`) |
| [`worker/`](worker) | Filing worker, iPGRS fixtures and the recorder that made them |
| [`docs/`](docs) | PRD, TRD, architecture, agent, design system, development, screenshots |

## Project status

| Area | Status |
| --- | --- |
| Conversation agent: voice and text in 23 languages, Sarvam speech both ways, schema-validated | Done, live |
| Accounts: Google or e-mail, onboarding and first-time demo | Done, live |
| Report, read-back with "who files this", map pin, photos, hand-off to 66 channels | Done, live |
| Filing agent for Bengaluru potholes: fill, ask, live picture, approval, OTP, submit | Done in rehearsal mode; live mode not yet run against the real portal |
| AI browser agent for every other portal and civic problem | Built and tested on local stand-in pages; not yet run on a real portal |
| Complaint screens, My complaints, notifications, admin dashboard | Done, live |
| Database: RLS, state machine, job queue, approval-gated submit, worker heartbeat | Done, 141 pgTAP checks |
| Tests and CI: typecheck, 324 unit tests, pgTAP, worker image | Green |
| Translations of the newest screens | English and Hindi; 21 languages show English for new text |
| Always-on hosted worker, checking the AI agent portal by portal, live submission, Android build with the new icons | Next |

## License

[MIT](LICENSE)
