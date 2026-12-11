<div align="center">

# Bolo Shikayat · बोलो शिकायत

## Broken street? Just say it.

**Speak a civic problem in your own language. An AI agent finds the right government portal,<br/>
fills the form while you watch, and submits only when you say yes.**

### [▶ Try it live](https://bolo-shikayat.vercel.app)

![Languages](https://img.shields.io/badge/languages-23-F2B134?labelColor=0F5C58)
![Official channels](https://img.shields.io/badge/official%20channels-66-F2B134?labelColor=0F5C58)
![Submits without your OK](https://img.shields.io/badge/submits%20without%20your%20OK-0-F2B134?labelColor=0F5C58)

[![CI](https://github.com/Avishkar74/boloshikayat/actions/workflows/ci.yml/badge.svg)](https://github.com/Avishkar74/boloshikayat/actions/workflows/ci.yml)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000?logo=expo)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%7C%20Edge%20Functions-3ECF8E?logo=supabase&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-browser%20agent-2EAD33?logo=playwright&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-everywhere-3178C6?logo=typescript&logoColor=white)

<img src="docs/screenshots/v3-demo.gif" width="330" alt="Walk-through: say the problem, check where it goes, watch the agent fill the form, approve every value, type the code, done">

*Sample data in test mode, on a stand-in portal.*

[Use cases](#-one-voice-every-civic-problem) · [Screens](#-see-it) · [Your say-so](#-your-say-so-enforced-in-code) · [How it works](#how-it-works) · [Run it](#quick-start)<br/>
[Architecture](docs/ARCHITECTURE.md) · [How the agent works](docs/AGENT.md) · [Development](docs/DEVELOPMENT.md) · [Design](docs/DESIGN.md) · [PRD](docs/PRD.md) · [TRD](docs/TRD.md)

</div>

---

Reporting a dead streetlight in India means finding the right portal among dozens, filling a long English
form, picking the right department and passing an OTP. Most people give up. **Bolo Shikayat turns one
spoken sentence into a filled complaint.**

## 🎤 One voice, every civic problem

| | Someone says | Bolo |
| :---: | --- | --- |
| 🗑️ | A shopkeeper, in Tamil: *"The garbage van has not come all week."* | Replies in Tamil, writes the complaint in English, picks the city's portal and fills it |
| 💡 | A parent: *"The streetlight outside the school is dead."* | Pins the spot on a map, picks the street lighting category, shows every value before anything is submitted |
| 🚧 | A rider in Bengaluru: *"A pothole near the flyover is tripping bikes."* | Files on Karnataka iPGRS, choosing department, taluk and ward officer |
| 🚰 | A resident, in Hindi: *"No water since yesterday."* | Finds the city or state channel; if it needs a login, hands over the text ready to paste |
| 🌊 | A housing society secretary: *"The drain is blocked and flooding the road."* | Keeps the photos with the complaint (not yet sent to the portal) and tracks it under My complaints |
| 🚯 | A neighbour: *"Someone is dumping rubble on the empty plot."* | Turns it into a clear description the department can act on |
| 📊 | The project operator | Watches every complaint, conversation and filing job live in the admin dashboard |

## 📱 See it

<img src="docs/screenshots/v3-landing.png" width="820" alt="Landing page: Broken street? Just say it.">

| Say it | Check where it goes | Watch it being filled |
| :---: | :---: | :---: |
| <img src="docs/screenshots/v3-report.png" width="240" alt="Report screen with a large microphone"> | <img src="docs/screenshots/v3-readback.png" width="240" alt="Read-back: Bolo files this for you on Coimbatore Corporation"> | <img src="docs/screenshots/v3-filling.png" width="240" alt="Live picture of the form being filled"> |
| **Approve every value** | **Type the code** | **Done, report the next one** |
| <img src="docs/screenshots/v3-approval.png" width="240" alt="Check, then approve the filled values"> | <img src="docs/screenshots/v3-otp.png" width="240" alt="Enter the OTP"> | <img src="docs/screenshots/v3-done.png" width="240" alt="Test run finished, with Report another problem"> |
| **Never a dead end** | **Follow every complaint** | **Made for phones** |
| <img src="docs/screenshots/v3-handoff.png" width="240" alt="The portal needs a login: complaint text ready to copy and a link"> | <img src="docs/screenshots/v3-my-complaints.png" width="240" alt="My complaints"> | <img src="docs/screenshots/v3-landing-mobile.png" width="240" alt="Landing page on a phone"> |

*Web build at phone width, 1 December 2026, test mode. The filling, approval, code and done screens use a
stand-in portal on a laptop, not a government website. The "Never a dead end" screen is from a real run on
the Coimbatore portal with made-up test details.*

## 🔒 Your say-so, enforced in code

The AI picks the next step; these rules are in the code, whatever it picks:

- **Nothing is submitted until you approve** the filled values. Before that, the agent can press only links,
  form fields and Next, Back or Search.
- The approval list is **what the code actually typed**, not the model's account of it.
- Your **OTP is never stored**, never sent to the AI model and masked in every picture.
- **Passwords, captchas and ID numbers are never asked for**: the complaint comes back to you, ready to paste.
- A complaint number counts only if the portal's page shows it, and a submit with an unknown outcome is
  **never retried**.

## Who files it

- **The agent files it** (any civic problem, on any web portal in the coverage list). Bengaluru potholes on
  **Karnataka iPGRS** use a tested script; every other portal is handled by an **AI browser agent** that reads each page
  and acts on it. It completes stand-in forms end to end; it has not yet completed a real portal.
- **You file it** (WhatsApp and phone channels, or a portal the agent could not finish): the app prepares
  the text and links to the right channel, chosen from the 66 mapped channels across India.

> **Test mode and real portals.** By default the worker runs in **rehearsal** mode and **never submits**
> (filing for real needs `SUBMIT_MODE=live`, TRD decisions 33 and 36; no live path has been run against a real
> portal). The iPGRS script rehearses on a recorded copy. The AI agent opens the **real** portal and types the
> citizen's details into it. Government portals differ widely: on its first real run (Coimbatore, test
> details) the agent found the new-complaint form and filled the first fields before stopping at the OTP box,
> which it now skips until after approval; that fix has not been re-run on the portal. Many portals need a
> login or a captcha. **No real portal has been completed end to end yet.**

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
   the citizen types it, and the worker submits (a test run takes a practice code and stops). The database refuses a submit without that approval and
   never retries one whose outcome is unknown, so a grievance is never filed twice.
5. **Show.** Every action is a step that streams to the phone over Realtime, in the user's language.

Read [How the agent works](docs/AGENT.md) for the system prompt, the output schema, the agent's tools and
how the two halves coordinate, and [Architecture](docs/ARCHITECTURE.md) for data flow, the state machine,
the security model and deployment.

## Features

- Google or e-mail sign-in, onboarding with a first-time demo built from the real screens, one mobile number per account
- Voice **or** text on every turn in **23 languages** (English and the 22 scheduled languages of India); speech-to-text by Sarvam AI, and all speech by Sarvam AI in 11 of them (the others stay on screen)
- Structured complaint with category, urgency, summary and a portal-ready description
- **Read aloud** in Sarvam's voice: the whole complaint and its portal are spoken back, and the app calls out when the agent needs the OTP
- GPS location with a draggable map pin and address search (OpenStreetMap, no API key), photos from the gallery or camera
- "Who files this" shown before confirming, with the reason when the citizen must file it themselves
- AI browser agent for any web portal and any civic problem, with a live picture, approval and OTP
- Scripted filing on Karnataka iPGRS: classification, district, taluk, ward officer and the complainant's details; live progress and a live picture of the form; approval of every filled value; OTP; submit
- **Needs you**: when the portal asks for something the agent does not know (a parent's name, gender, the OTP) the citizen is notified, sees what is needed and why, and answers; OTPs are never stored
- Hand-off for everything else: the prepared text, Copy, and a link to the right one of the 66 mapped portals and helplines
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
| [`supabase/`](supabase) | Migrations, RLS, pgTAP tests, Edge Functions (`converse`, `speak`, `send-otp`, `geocode`, `link-phone`) |
| [`worker/`](worker) | Filing worker, iPGRS fixtures and the recorder that made them |
| [`docs/`](docs) | PRD, TRD, architecture, agent, design system, development, screenshots |

## Project status

| Area | Status |
| --- | --- |
| Conversation agent: voice and text in 23 languages, Sarvam speech both ways, schema-validated | Done, live |
| Accounts: Google or e-mail, onboarding and first-time demo | Done, live |
| Report, read-back with "who files this", map pin, photos, hand-off to the 66 mapped channels | Done, live |
| Filing agent for Bengaluru potholes: fill, ask, live picture, approval, OTP, submit | Done in rehearsal mode; live mode not yet run against the real portal |
| AI browser agent for every other portal and civic problem | Completes stand-in forms end to end; one real portal tried so far, not completed |
| Complaint screens, My complaints, notifications, admin dashboard | Done, live |
| Database: RLS, state machine, job queue, approval-gated submit, worker heartbeat | Done, 141 pgTAP checks |
| Tests and CI: typecheck, 328 unit tests, pgTAP, worker image | Green |
| Translations | English and Hindi written by hand; 21 more by machine, not reviewed |
| Always-on hosted worker, checking the AI agent portal by portal, live submission, Android build with the new icons | Next |

## License

[MIT](LICENSE)
