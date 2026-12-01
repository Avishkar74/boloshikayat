# Bolo Shikayat \- Technical Requirements and Design (TRD)

## Version 1.0, 29 November 2026\. Companion to the PRD tab: the PRD defines what the product does; this document defines how we build it. Written for a two-developer team.

# 1\. Purpose and scope

This document consolidates every technical decision for the initial build of Bolo Shikayat, an Android-first mobile app that lets a citizen describe a civic problem by voice or text and then files the complaint on the official government portal for them. It combines the stack decisions already made in the PRD with the product decisions taken on 29 November 2026\. Where this document and the PRD disagree, this document wins for the initial build.  
Decisions from 29 November 2026 that this TRD adds or changes:

* Onboarding starts with a language picker: English, Hindi, regional languages, and an Other option. The whole UI follows the user's preferred language.  
* After the user picks a language, onboarding shows a short demo of the app before asking for any user details.  
* The app verifies the user's phone number with its own OTP at onboarding. This is separate from the OTP a government portal may send during filing.  
* CAPTCHA and OTP handling are built in the last phase of development (section 13). The filing agent then solves portal CAPTCHAs on its own; the user-handover CAPTCHA flow described in the PRD (screenshot relay and reCAPTCHA webview) is a pre-production change and is not built in the initial version.  
* An automated email system sends the user email updates in addition to push notifications.  
* A text input is always clearly visible next to the voice input. The user chooses voice or text for each message, and the agent replies in the same mode.  
* Photo upload UI is present wherever a complaint can carry a photo.  
* The UI meets a professional mobile quality bar, with smooth animations and transitions throughout.  
* A profile and settings screen lets the user view their details and change their preferred language and other settings.

Confirmed later on 29 November 2026: onboarding OTP uses Firebase Phone Authentication; automated email uses Resend; every stack choice is justified in section 12; development is phased in section 13 (MVP first: an agent that takes voice or text input and fills forms, with the complete UI but onboarding skipped; CAPTCHA solving and OTP handling in the last phase). This supersedes the earlier plan to build agent CAPTCHA solving in the initial build.  
Out of scope for the initial build: iOS, the user-handover CAPTCHA flow (deferred, see section 7.4), and any externally generated UI. The team designs and builds the app UI itself.

Decided in the planning review on 29 November 2026 (these supersede anything else in this document or the PRD; full log in section 14):

* MVP filing is a **dry run** on both portals: the worker fills the full form, takes a screenshot and stops before submit. Real submit comes in Phase 2 or later, only for a genuine complaint under the real user's identity and only after an explicit in-app confirmation. (Changed on 30 November 2026, decision 33: the worker now submits, but only after the user approves the filled form.)  
* Pune PMC account creation moves into Phase 1, because the dry run needs a logged-in session.  
* The worker is built and tested against saved HTML copies of both portal forms, never the live sites. Dry run is the default mode; real filings are capped at genuine problems.  
* The shared contract (complaint schema, state machine, step codes, tables and RLS) is written before any feature code, in `shared/` and `supabase/migrations/`.  
* App to worker transport is a `filing_jobs` table the worker polls. A portal OTP travels backend to worker over a direct channel and is never written to the database. The browser stays open while a job waits. The worker authenticates with a scoped key from its environment.  
* For the hackathon the worker runs on a developer laptop in India.  
* Routing: Bengaluru goes to Karnataka iPGRS; anywhere else, Pune included, shows "not supported here yet" and keeps the complaint as Drafted. Amended later on 29 November 2026: PMC CARE is unreachable from everywhere, so the demo portal is iPGRS only. Pune PMC stays in the portal registry, disabled, so it can be re-enabled without a refactor (decision 11).  
* MVP languages are English and Hindi. "Other" shows "coming soon" and falls back to English.  
* All speech comes from Sarvam on the server (decisions 34 and 37).  
* Progress steps, notifications and emails are stored as step codes with parameters and rendered in the user's language.  
* No ward lookup: a complaint stores latitude, longitude and the reverse-geocoded address.  
* SMS autofill needs a native module, so the app uses a custom EAS development build from day one, not Expo Go.  
* Portal passwords are encrypted with Supabase Vault envelope encryption (Phase 2).  
* The anonymous development user is linked to the Firebase-verified identity when onboarding is turned on.  
* For the demo, Resend's free tier sends only to the team's own address; the sender domain is verified before production.  
* CAPTCHA: the agent solves it in the last development phase; the user-handover flow is the pre-production swap.  
* Milestones: MVP on 29 November 2026; submission pieces (public repo, walkthrough video, deck) by the night of 30 November 2026.

Note on the user stories below: they are copied from the PRD. Story 4 (the user solves the CAPTCHA) describes the pre-production flow, not the initial build, and every "filed" outcome in the MVP is a dry run that stops before submit.

## 1.1 User stories

# These stories follow one citizen from the Play Store to a filed complaint they can see in the app. Each gives the goal, the steps and what the user sees on screen, so they can be used to build and test the screens. Names and places are examples. Karnataka iPGRS and Pune PMC are the two portals verified end-to-end; other portals behave the same way once added.

### Story 1: Installing the app and getting set up

# Who. Priya, 29, works in Kothrud, Pune. A colleague tells her she can report a pothole by just speaking in Marathi or Hindi. She wants to be ready before she next sees one.

# Goal. Install the app and reach the voice screen with every permission she is comfortable giving.

# She searches "Bolo Shikayat" on the Google Play Store, checks the listing (screenshots, a line saying it files on official government portals for the user) and taps Install, then Open.

# Welcome screen: the app name, one line ("Speak the problem. We file it on the official portal."), a language picker (Hindi, Marathi, English, and the other supported Indian languages) and a Continue button. The app speaks the greeting in the chosen language and shows it as text. She picks Marathi.

# Phone number screen: she enters her mobile number. Android shows its SMS consent prompt, she taps Allow and the code fills itself in. She does not type the OTP.

# Profile screen: full name, email and city (city pre-filled from her number or GPS, editable). A short line explains that complaints are filed in her real name and why.

# Consent screen, in plain language: the agent may act for her on government portals, may create a portal account in her name if a portal requires one, and will show her every step and every login. One checkbox and an Agree button; a link opens the full text.

# Permissions, one at a time with a reason each: microphone ("to hear your complaint"), location ("to mark where the problem is"), camera and photos ("to attach a photo"), notifications ("to tell you when a portal needs you or your complaint is filed"). If she skips one, the app shows a small warning on the home screen instead of blocking her. Skipping notifications gets the strongest warning, because the app relies on them.

# She lands on the home screen: a large microphone button, the line "Tap and tell us the problem", a Type instead link and a My complaints tab at the bottom.

# What the user sees. Five short screens, then the home screen. No portal names or technical terms during onboarding. A denied microphone switches the home screen to text input.

### Story 2: First complaint, with a one-time portal account (Pune PMC)

# Who. Priya sees a pothole near the Kothrud bus stop on her way to work.

# Goal. Report it by voice and have it filed on the PMC portal without staying in the app.

# She stops at the kerb, opens the app and taps the microphone. The screen shows a live waveform and the transcript as she speaks: "Kothrud bus stop ke paas road pe bada khadda hai, bike slip ho rahi hai."

# The agent asks one follow-up in her language: "Is this near the bus stop on Karve Road?" She answers by voice. Location is filled from GPS and shown on a small map with an adjustable pin.

# She taps Add photo, the camera opens, she takes a photo and it appears as a thumbnail.

# Read-back screen: a card with category (Pothole), location, description, photo, department chosen by the agent (editable) and the portal it will be filed on (Pune PMC), with the agent reading it aloud. She taps Confirm. If she keeps the app open, a live text feed shows each step: "Opening Pune PMC", "Filling your details", and "Submitting complaint". If she closes it, filing continues in the background with no feed on screen. She puts the phone away and walks on.

# In the background the agent opens the PMC portal. PMC needs an account, so the agent creates one with her name, mobile number and email and a generated password. No OTP is needed on PMC. It fills the form and submits.

# About two minutes later a notification arrives: "Your pothole complaint was filed on Pune PMC. Ticket PMC-xxxxx." (ticket number as the portal gives it).

# What the user sees. The read-back card is the only decision screen. The notification is the only thing she needs to notice after that. Opening the notification goes straight to the complaint detail (see Story 5), where the new PMC login is shown for her to copy.

### Story 3: Returning user files in under a minute (Karnataka iPGRS)

# Who. Rohan, 34, lives in Indiranagar, Bengaluru. He has used the app twice. Garbage has not been collected on his street for three days.

# Goal. File a garbage complaint with the least possible effort.

# He opens the app. It goes straight to the home screen in his language, with no login screen, since he is already signed in. He taps the microphone and says: "Hamare gali mein teen din se kachra nahi uthaya." GPS is filled automatically. He skips the photo. The read-back card shows Garbage, his location, the department and Karnataka iPGRS as the portal. He taps Confirm and file. If he keeps the app open, a live text feed shows the agent opening iPGRS and filling in his information. He locks his phone. iPGRS sends an OTP to his mobile number. The app sends a notification: "iPGRS sent an OTP to your number. Reply with the code or tap to open the app." He can reply with the code in the notification or tap through to a dedicated OTP screen in the app. Android SMS autofill is also available if he grants the SMS consent prompt. He enters the OTP and the agent continues.

# The agent submits. A notification says the complaint is filed.

# What the user sees. One screen of input (read-back), one tap on the OTP notification, and a final notification. The OTP is used once and never stored. His profile, language and consent are not asked for again.

### Story 4: The portal needs a human (CAPTCHA)

# Who. Priya reports a broken streetlight outside her building. The portal shows a CAPTCHA before it accepts the form.

# Goal. Complete the step the portal reserves for a human, quickly and without leaving the app.

# She confirms the complaint as usual and closes the app.

# The agent reaches the CAPTCHA and stops. Notification: "The portal needs you to confirm you are human. Tap to continue." The complaint state in My complaints changes to Needs you.

# For an image CAPTCHA, a screen shows a clear screenshot of the CAPTCHA, a text box and a Submit button, with a Refresh link if it is unreadable. She types the characters. The agent never reads or solves a CAPTCHA on its own.

# For a reCAPTCHA, the screen shows the live portal session in an in-app webview, with only the challenge visible. She taps the checkbox or the pictures and taps Done.

# The agent continues and the state returns to Filing, then Filed. The usual notification follows.

# What the user sees. A single focused screen, one task, and a clear Done. If she does not respond for 10 minutes the app sends one reminder, and after the portal times out the state becomes Failed with a Retry button. Her answers go straight to the portal session and are not saved.

### Story 5: Checking what was filed

# Who. Two days later Priya wants to know what happened to her pothole complaint and needs her PMC login.

# Goal. See exactly what was filed, where, and with which login.

# She taps My complaints. The list shows newest first. Each row has the summary, category icon, website name (Pune PMC), date and time, ticket number and a state chip: Drafted, Filing, Needs you, Filed or Failed.

# She taps the pothole row. The detail screen shows the full complaint text, the photo, the location on a map, the department, the exact details submitted, and an activity log (Confirmed 8:42 am, Account created on PMC 8:43 am, Submitted 8:45 am, Filed 8:45 am).

# Under Portal login she sees the PMC website, her username and password, each with a Copy button, and an Open website button. A note says the login is hers to keep and use directly on the portal.

# If a complaint is in Failed, the detail screen shows the reason in plain words and Retry and Cancel buttons.

# What the user sees. One list, one detail screen, nothing hidden. Whatever the agent did on her behalf appears in the activity log.

### Story 6: When the portal does not allow what the user asked

# Who. Rohan wants to report an illegal dumping spot without giving his name.

# Goal. Stay in control when the portal rules decide the outcome.

# He says he wants to stay anonymous. The portal for his city does not allow anonymous complaints.

# The read-back card shows a notice: "This portal needs your name. We cannot file anonymously here." Two buttons: File in my name, Cancel. Nothing is filed yet.

# He taps File in my name and the flow continues as in Story 3\. If he taps Cancel, the complaint is kept as Drafted and nothing is sent.

# What the user sees. A clear notice at the confirm step, never a surprise after filing. Where a portal does allow anonymous filing, the card shows "Filed anonymously" instead.

# 2\. System overview

The system has four parts:

* Expo app (React Native, TypeScript) on the user's Android phone: onboarding, voice and text conversation, confirm and read-back, notifications, My complaints, profile and settings. The phone never holds a portal session.  
* Supabase: Postgres for data, Auth for user accounts (anonymous sign-in in the MVP; the phone OTP itself is Firebase, section 5.2), Storage for complaint photos, Realtime for live progress to the app. Row-level security restricts every user to their own rows.  
* Supabase Edge Functions (TypeScript): the backend API. Holds all provider API keys, calls the LLM/STT/TTS providers, sends push notifications and emails.  
* Filing worker (Node.js \+ Playwright): one isolated browser session per complaint, fills and submits the official portal form, pauses for portal OTPs, solves CAPTCHAs on its own in the initial build, hosted in India.

End-to-end flow: the user speaks or types the problem; the app sends audio or text to an Edge Function; the LLM returns a structured complaint validated against a fixed schema; the app reads it back (TTS in the preferred language) and the user confirms; the Edge Function enqueues the complaint for the filing worker; the worker files it on the official portal with the app closed; state changes stream to the app over Realtime and trigger push notifications and emails.

# 3\. Tech stack

* App: Expo (React Native, TypeScript), built with EAS for Android. Native mic, camera, GPS, push notifications and Android SMS OTP autofill.  
* UI engineering: React Navigation (native-stack, through Expo Router file-based routes) for screen transitions, React Native Reanimated for layout and shared-element animations, Lottie for the waveform and success states, react-i18next with expo-localization for multi-language UI.  
* Data and backend: Supabase Postgres, Auth, Storage, Realtime and Edge Functions (TypeScript). All API keys live in Edge Functions; none ship in the app.  
* Notifications: Expo Notifications over Firebase Cloud Messaging on Android. Inline reply support must be verified; the dedicated OTP screen is the fallback.  
* Onboarding OTP: Firebase Phone Authentication (decided), with the verified number linked to the Supabase user through an Edge Function. See section 5.2.  
* Email: Resend (decided), called from an Edge Function and triggered by complaint state changes. Rationale in section 12\.  
* Speech-to-text: provider adapter. Development uses Gemini (free tier, audio input); production uses Sarvam Saaras v4; Deepgram is the fallback.  
* LLM: Gemini free tier in development, OpenAI API in production, behind the same provider adapter. Output validated against a fixed JSON schema on every call.  
* Text-to-speech: on-device Android TTS in development; Sarvam Bulbul in production.  
* Filing worker: Node.js Playwright worker driving an isolated browser per complaint, hosted in India. Hackathon: Docker on a developer laptop in India; production host revisited later.  
* Delivery: one Git repository, GitHub Actions CI, Docker for the worker and the local Supabase stack, EAS for Android builds. See section 15.  
* Maps: Google Maps SDK and geocoding, key restricted to the app's package name.  
* Credential store: portal usernames and passwords encrypted with a key held outside the database; shown to the user only inside the app.

# 4\. Mobile app

## 4.1 Onboarding flow (in order)

* 1\. Welcome screen: app name, one-line promise, Continue.  
* 2\. Language picker: English, Hindi, and the launch set of regional languages (Marathi, Bengali, Tamil, Telugu, Kannada, Malayalam, Gujarati, Punjabi, Odia), plus an Other option for any further language. The chosen language applies immediately to all UI text, drives TTS and STT, and is stored on the profile. For a language without a full UI translation, UI text falls back to English while the conversation still uses the chosen language. MVP: only English and Hindi are selectable; the regional languages and Other show "coming soon" and fall back to English.  
* 3\. App demo: after language selection and before any personal details, show a short demo of the app in the chosen language. A scripted walkthrough (carousel or autoplayed mock flow) of reporting a problem, confirming the read-back, and receiving the filed notification, with a Skip button. No account or personal data is asked for before the demo.  
* 4\. Phone number and OTP verification: the user enters their mobile number and the app verifies it with its own OTP (section 5.2). This is the app's own verification, unrelated to portal OTPs during filing.  
* 5\. Profile details: full name, email, city (pre-filled from GPS where possible, editable).  
* 6\. Consent screen as defined in the PRD: plain language, one checkbox, Agree button, link to the full text.  
* 7\. Permissions, one at a time with a reason each: microphone, location, camera and photos, notifications. Skipping never blocks; a denied microphone flips the home screen to text-first input, and skipping notifications gets the strongest warning.  
* 8\. Home screen.

## 4.2 Home and conversation: voice and text as equals

* Home: a large mic button and a clearly visible text input field on the same screen. Text input is never hidden behind a link.  
* Per-message choice: at every step the user can speak or type. A voice message gets a spoken reply (TTS) plus its text; a text message gets a text reply. The agent matches the user's chosen language in both modes.  
* The conversation screen shows a live waveform during recording, an editable transcript, and a chat-style history of the exchange.

## 4.3 Multi-language UI (i18n)

* All UI strings live in per-language resource files (react-i18next with expo-localization). No hardcoded strings anywhere in screens.  
* The preferred language is stored locally and on the user's Supabase profile, applies at app start, and is passed to every STT, LLM and TTS call so the agent speaks and understands the same language.  
* Push notifications and automated emails are templated per language and sent in the preferred language.  
* The user can change the preferred language at any time in Profile and settings; the change applies immediately without a restart.

## 4.4 Complaint flow screens (build targets from the PRD)

* Location: GPS auto-fill, small map with an adjustable pin, reverse-geocoded address. No ward lookup: the complaint stores latitude, longitude and the address.  
* Unsupported location: if the city is not Bengaluru or Pune, the app shows "not supported here yet" and keeps the complaint as Drafted. Routing uses the geocoder's city name when present and otherwise the GPS position (within 30 km of central Bengaluru or 20 km of central Pune), because phone geocoders often return no city. Location uses a recent last-known fix or GPS, so it works when the user declines Google's "Location Accuracy" prompt, which the app never shows.  
* Photo upload UI: Add photo with camera or gallery (expo-image-picker), thumbnail preview, retake and remove. Uploaded to Supabase Storage and attached to the portal form where the portal accepts one. Photo UI appears wherever a complaint can carry a photo.  
* Read-back card: category, location, description, photo, department (editable), and the portal name; TTS reads it aloud in the preferred language; an explicit Confirm before anything is filed.  
* Live progress: while the app is open, a live text feed of agent steps over Supabase Realtime (opening the portal, filling your details, submitting, waiting for OTP).  
* Portal OTP: push notification with inline reply (Android support to be verified), a dedicated OTP screen in the app, and Android SMS autofill with consent. The OTP is used once and never stored.  
* My complaints: newest-first list with portal, date, ticket number and a state chip (Drafted, Filing, Needs you, Filed, Failed); detail screen with the full complaint, photo, map, activity log, and any portal login with Copy buttons.  
* Failed state: plain-language reason, with Retry and Cancel.

## 4.5 Profile and settings

* View and edit name, mobile number, email and city.  
* Change preferred language (the same picker as onboarding); applies immediately across UI, conversation, notifications and emails.  
* Notification and permission status with deep links to system settings.  
* Delete profile and data, per the PRD privacy requirements.

## 4.6 UI/UX quality bar

* Animations and transitions where they help: React Navigation native-stack screen transitions, micro-interactions on buttons, an animated mic and waveform, and step animations on the live progress feed. Use Reanimated for layout and shared-element work and Lottie for the waveform and success states.  
* Design tokens in a single theme file (`app/src/theme.ts`): Warm Ivory background #FAF8F2, Deep Teal primary #176B5B, Muted Saffron secondary #E8A23A, Charcoal text #252B2A, white cards #FFFFFF, Soft Green success surface #DDF3E5, Warm Gray borders #E8E4DB; plus the type scale, spacing and radii. Text on saffron and on soft green uses charcoal or teal, never white, for contrast. Every screen consumes tokens.  
* Professional mobile feel: large touch targets, skeleton loaders instead of bare spinners, haptic feedback on confirm and send, designed empty states, and no dead ends. Target 60 fps on a mid-range Android phone.  
* The team designs and builds the UI itself; no externally generated UI is used in the app.

# 5\. Backend (Supabase)

## 5.1 Data model

* profiles: user id, name, mobile number (verified), email, city, preferred language, consent record and timestamp.  
* complaints: category, summary, description, location (pin and address), photo path, department, target portal, state (Drafted, Filing, Needs you, Filed, Failed), ticket number, timestamps.  
* complaint\_steps: one row per activity-log and live-feed step per complaint, in plain language.  
* portal\_accounts: portal, username, encrypted password, one per user per portal, reused for later complaints.  
* portals: registry of supported portals with per-portal script version and test status. A portal is added only after a real test filing.  
* conversation\_messages: the chat history of a complaint draft, one row per user or agent message, with its mode (voice or text) and language.  
* push\_tokens: the Expo push tokens of each user's devices.  
* filing\_jobs: the queue the worker polls. One row per filing attempt, with its mode (dry run or submit), status, attempt count, lease and last error. The worker claims a job with `FOR UPDATE SKIP LOCKED` so two workers never take the same job.

The exact columns, constraints and row-level security policies are in `supabase/migrations/`. The complaint JSON schema, the state machine and the step codes are in `shared/src/` and are the single source of truth for the app, the Edge Functions and the worker.

## 5.2 Auth and onboarding OTP

Onboarding verifies the user's mobile number with the app's own OTP before any complaint work. Decision: Firebase Phone Authentication, which is also used for FCM. During development it uses Firebase's fictional test phone numbers and fixed codes, so no SMS is sent and no billing plan is needed. The Blaze (pay-as-you-go) plan is enabled only when Phase 3 starts, and a budget alert is set up at the same time. The app verifies the number with Firebase and sends the Firebase ID token to an Edge Function, which verifies it server-side and creates or links the Supabase user, so the rest of the app keeps using Supabase JWTs and row-level security. This is isolated to onboarding, so the provider can be swapped later (for example Supabase Auth with Twilio Verify) without touching the rest of the app. Rationale in section 12\. Portal OTPs during filing are a separate flow (section 7.3) and never touch this verification. Onboarding OTP verification is built in the last development phase (section 13); the MVP skips onboarding.

## 5.3 Edge Functions

* converse: accepts audio or text plus conversation state; returns the agent's next message as text in the user's preferred language, and for a voice turn its spoken form when the server can speak that language (decision 34).  
* structureComplaint: turns the confirmed conversation into the fixed-schema structured complaint.  
* enqueueFiling / workerCallback: hands confirmed complaints to the filing worker and receives its state updates.  
* notify: sends push notifications through Expo/FCM.  
* sendEmail: sends templated transactional email in the user's preferred language.  
* geocodeProxy: Google Maps reverse geocoding with the restricted key.

Every function authenticates the caller with the Supabase JWT. All provider keys are stored as Edge Function secrets.

## 5.4 Realtime and push

* The app subscribes to its complaint\_steps rows over Supabase Realtime for the live feed and to complaints for state chips.  
* Push is the way a user who closed the app is brought back: OTP needed, decision needed, complaint filed, needs attention, per the PRD notification table.

# 6\. AI provider layer

* Provider adapter: one TypeScript interface behind the Edge Functions for STT, LLM and TTS. Development and production providers swap by configuration, not code changes.  
* STT: Gemini (free tier, audio input) in development; Sarvam Saaras v4 in production; Deepgram as fallback.  
* LLM: Gemini free tier in development; OpenAI API in production. Output validated against a fixed JSON schema on every call; a failed validation retries once and then asks the user a clarifying question. Measured on 29 November 2026: gemini-3.5-flash-lite with thinking level "low" returns a valid complaint in about 1 second, while gemini-3.5-flash timed out on the free tier and the 2.5 models are retired for new keys, so flash-lite is the development default (GEMINI_MODEL and GEMINI_THINKING_LEVEL override it).  
* TTS: Sarvam Bulbul on the server, with no device voice (decisions 34 and 37).
* Vision (last development phase): the filing worker sends CAPTCHA screenshots to the LLM provider's vision model; see section 7.4.

# 7\. Filing worker

## 7.1 Runtime

* Node.js with Playwright. One isolated browser context per complaint, destroyed after filing. Hosted in India because some portals block cloud or offshore traffic. Decision: for the hackathon the worker runs in Docker on a developer laptop in India; Browserbase or an India-region server is revisited before production.  
* Per-portal scripts with a regular automated check, because a changed portal form breaks a script.  
* Transport: the worker polls `filing_jobs`, claims one job at a time with a lease, and writes complaint state and `complaint_steps` rows as it goes. It authenticates with a scoped key held in its environment, never in the app.  
* The worker fills the form, shows the user what it filled and submits only with their approval (decision 33). `SUBMIT_MODE=rehearsal` (the default) never submits: the iPGRS script uses the recorded portal and sends nothing, the AI agent opens the real portal and stops before submit (decision 36); `SUBMIT_MODE=live` files on the real portal.  
* Development and CI run the scripts against saved HTML copies of both portal forms in `worker/fixtures/`, never against the live sites.  
* Portal field details come from Appendix A (portal walkthrough, maintained by the team). Anything not verified there is marked TODO in the script, never guessed.

## 7.2 Complaint state machine

* States: Drafted, Filing, Needs you, Filed, Failed. Every transition writes a complaint\_steps row, streams to the app over Realtime while it is open, and fires push and email where the PRD requires it.  
* Who sets what: the app (through Edge Functions) moves Drafted to Filing on confirm, Failed to Filing on Retry, and Failed or Needs you back to Drafted on Cancel. The worker moves Filing to Needs you, Needs you back to Filing, Filing to Filed, and Filing or Needs you to Failed. Cancel always returns to Drafted and sends nothing to the portal. Retry creates a new `filing_jobs` row.  
* Needs you reasons: `otp`, `captcha`, `email_verification`, `anonymity_decision`, `other`.  
* A rehearsal ends in Filed with the `submit_simulated` step and no ticket number, shown as "Test run: not sent to the government". A live submit ends in Filed with the portal's grievance number.  
* The transition table in `shared/src/stateMachine.ts` is the contract; the database enforces the same table with a trigger.

## 7.3 Portal OTP during filing

* Built (decisions 24, 33): the request, notification, OTP screen and broadcast channel work end to end. The OTP is asked for only after the user approved the submit; a rehearsal asks for a practice OTP.  
* The portal sends its OTP to the user's mobile number. The worker pauses, writes a Needs you step, and the backend sends a push notification. The user replies inline in the notification, uses the dedicated OTP screen, or Android SMS autofill with consent. The OTP is held in memory, used once and deleted; one re-request on expiry, then Needs you.  
* Channel: the app sends the OTP to an Edge Function, which forwards it to the waiting worker over a direct channel (a Supabase Realtime broadcast on a per-job channel, or a short-lived token the worker accepts). It is never written to the database or logs. The worker keeps the job's browser open while it waits.

## 7.4 CAPTCHA policy (changed from the PRD for the initial build)

Built in the last development phase (section 13), not in the MVP: the agent solves CAPTCHAs on its own and does not interrupt the user. For image CAPTCHAs, the worker screenshots the CAPTCHA and asks the LLM provider's vision model to read it; on low confidence it refreshes the CAPTCHA and retries, within a bounded attempt count. For reCAPTCHA, prefer portals without reCAPTCHA; where one is unavoidable, evaluate a solver service and record the decision in section 11\.  
Pre-production change: replace auto-solving with the PRD's user-handover flow (image CAPTCHA relay screen and reCAPTCHA in an in-app webview) before public launch. Those screens are designed in the PRD but excluded from this build, and this switch is tracked as a pre-production work item.

## 7.5 Portal accounts and credential store

* Where a portal requires an account, the worker creates a unique username and a strong random password using the user's real name, mobile number and email; a password is never reused across portals.  
* Credentials are stored encrypted with a key held outside the database, shown to the user only inside the app with Copy buttons, and never included in a notification or email. Decision: Supabase Vault envelope encryption, built in Phase 2.  
* Phase 1 exception: Pune PMC account creation is built in Phase 1 because the dry run needs a logged-in session. Until the Vault store lands in Phase 2, dry-run accounts use test credentials from the worker's environment only.  
* After filing, the user is told a login is waiting in the app.

# 8\. Notifications and automated email

## 8.1 Push notifications

* Expo Notifications over Firebase Cloud Messaging on Android and iOS, Web Push (VAPID) on the web app (decision 25). Built: details needed, OTP needed, complaint ready (practice run), could not file. CAPTCHA needed stays pre-production.  
* While the app is open, a Needs you banner over the tabs points to the complaint, so nothing depends on push being set up.  
* Onboarding asks for the notification permission with a reason; the app warns when notifications are off, because the filing flow depends on them.

## 8.2 Automated email system

* Purpose: a durable record and a fallback when push fails. Resend (decided) is called from the sendEmail Edge Function, triggered by complaint state changes through database webhooks. Rationale in section 12\.  
* Emails: welcome after onboarding; complaint filed with ticket number and portal; filing failed with the plain-language reason; portal login waiting (never includes the password); action needed as a backup to push.  
* Templates exist per preferred language and follow the same plain-language style as the app. Resend is the decided provider. Without a verified domain its free tier sends only to the account owner's own address, which is what the demo uses; the sender domain is verified before production.  
* Push and email bodies are rendered from step codes and parameters in the user's preferred language, never stored as finished text.

# 9\. Security and privacy

* Row-level security on every table so a user sees only their own rows.  
* No API keys in the app; all provider calls go through Edge Functions with secrets.  
* OTPs (onboarding and portal) are held in memory, used once, and never written to the database or logs.  
* Portal credentials are encrypted with a key outside the database, shown only in the app, deleted when the user deletes their account or profile.  
* Audio is deleted after transcription unless the user keeps it; photos are stored for My complaints; location is used only for the complaint. DPDP Rules 2025 duties (notice, consent, purpose limitation, deletion on request) apply as in the PRD.

# 10\. Build plan and work split (two developers)

* Dev 1, mobile: Expo app \- onboarding (language picker, app demo, phone OTP verification, profile, consent, permissions), conversation UI with voice and text, complaint flow screens, My complaints, profile and settings, i18n, animations and transitions.  
* Dev 2, backend and worker: Supabase schema and RLS, Edge Functions, AI provider adapters, push and email systems, Playwright worker and portal scripts (Karnataka iPGRS first, Pune PMC second, both verified end-to-end in the PRD).  
* Shared: the complaint schema and state machine contract, and the real test filings per portal.  
* Milestone 1 (Phase 1): conversation to a confirmed structured complaint (voice and text) with read-back, in English and Hindi, plus the i18n skeleton.  
* Milestone 2 (end of Phase 1, MVP, 29 November 2026): dry-run form filling on Karnataka iPGRS and Pune PMC (fill, screenshot, stop before submit) against saved form copies, including PMC account creation, with the live feed and the complete UI (profile/settings, My complaints, photo upload), with onboarding skipped by a flag.  
* Submission (night of 30 November 2026): public repository, walkthrough video and deck.  
* Milestone 3 (Phase 2): push notifications, automated emails through Resend, portal accounts and credential store, and the animation polish pass.  
* Milestone 4 (Phase 3, last): CAPTCHA solving by the agent, portal OTP handling, and onboarding turned on with Firebase phone OTP verification (section 13).

# 11\. Open items to verify

* Android inline notification reply support in the notification library; fallback is the dedicated OTP screen.  
* Firebase-to-Supabase user linking: confirm the flow (verify the Firebase ID token in an Edge Function, then link the anonymous development user to the verified identity). Supabase's built-in Firebase third-party auth is an option to evaluate here. Billing is settled: test numbers in development, Blaze with a budget alert from Phase 3.  
* Android SMS autofill consent API behaviour on target devices (needs a native module, hence the custom EAS development build).  
* Vision-model reliability on image CAPTCHAs per portal, and the reCAPTCHA handling decision (portal selection versus solver service).  
* Resend sender domain and deliverability setup before production (the demo sends only to the team's own address).  
* Portal terms on automated filing, reviewed before each portal is added and before the first real submit.  
* Portal field details in Appendix A: every item not verified on the live site stays TODO.  
* Pre-production work item: swap agent-solved CAPTCHAs for the PRD's user-handover flow before public launch. CAPTCHA and portal OTP handling are built in the last development phase (section 13).

Resolved in the planning review (section 14): MVP scope and dry run, test-filing policy, worker transport and host, routing outside the two cities, i18n of steps, TTS placement, ward lookup, credential encryption, development-user linking, CAPTCHA policy, repository layout and milestones.

# 12\. Why this stack (decision rationale)

Each choice below is stated with the reason we made it, so any team member can explain it in a review or an interview. The common thread: free or cheap while we build, relational data for a process with strict states, and no lock-in where a provider could change.

* **Why React Native with Expo.** One TypeScript codebase for the app, fast iteration with Expo Go and EAS builds, and over-the-air updates for quick fixes. Android-first fits our users, and iOS stays possible later without a rewrite.  
* **Why Supabase.** It gives managed Postgres, Auth, Storage, Realtime and Edge Functions in one platform with a free tier, so two students run a full backend without operating servers. Row-level security enforces per-user data access in the database itself.  
* **Why SQL over NoSQL.** A complaint moves through a strict state machine (Drafted, Filing, Needs you, Filed, Failed) and links users, portals, accounts and steps, which is natural with foreign keys, joins and constraints. The complaint\_steps table doubles as an audit trail of what the agent did on the user's behalf.  
* **Why Firebase Phone Auth alongside Supabase.** Its test phone numbers let us build and demo verification without sending SMS or paying, while Supabase phone auth needs a paid SMS provider from the start. Real SMS needs the Blaze plan, which we turn on in Phase 3 with a budget alert. It is isolated to onboarding: the backend verifies the Firebase token and links the user to Supabase, so the provider can be swapped later without touching the rest of the app.  
* **Why Edge Functions.** Written in TypeScript like the app, they sit next to the database and hold all provider API keys, so no secret ships inside the app. They cannot run a browser, which is why filing is a separate worker.  
* **Why Gemini now and OpenAI later, behind an adapter.** Development costs nothing while we iterate on prompts and flows. The adapter is one interface for STT, LLM and TTS, so switching providers is a configuration change and we are not locked in.  
* **Why on-device TTS now and Sarvam later.** On-device speech is free and works offline, enough to build and test the voice flow. Sarvam is built for Indian languages and accents, which matters for Hindi and the regional languages in production.  
* **Why Deepgram as STT fallback.** If the primary provider fails, is slow, or handles a language poorly, the adapter falls back to Deepgram so voice input keeps working. It is a fallback, not the main path.  
* **Why a Playwright filing worker.** Government portals have no public API, so the only way to file is to drive the real web form in a real browser. Playwright is reliable and scriptable, supports isolated browser contexts per complaint, and gives screenshots for the CAPTCHA step.  
* **Why Resend.** The free tier and a simple API are enough to send automated emails from an Edge Function during development and the demo. A verified sender domain is needed only before production, and the sendEmail function hides the provider so it can be changed.  
* **Why react-i18next.** It is the standard i18n library for React Native, keeps every string in per-language files, and lets the language change at runtime without a restart. This is what makes adding a new language a content task, not a code change.  
* **Why Reanimated and a token-based theme.** Reanimated runs animations on the UI thread, which keeps transitions smooth, and one theme file keeps the app visually consistent. Together they deliver the professional mobile feel we want.

# 13\. Development phasing

This section supersedes any earlier phasing in this document or the PRD, including the earlier plan that had agent CAPTCHA solving in the initial build. Build in the order below.

## 13.1 Phase 1: MVP

Goal: an agent that takes input, by voice or text, and fills portal forms. Nothing more.

* **In the MVP.** Agent scope: voice and text input, conversation to a structured complaint, and the filing worker filling the portal form on Karnataka iPGRS and Pune PMC as a dry run (fill, screenshot, stop before submit), including Pune PMC account creation. The worker is built against saved copies of the forms. Steps gated by a CAPTCHA or a portal OTP are left for Phase 3\.  
* **UI.** The UI is built complete and at final quality, per section 4: home with mic and visible text input, conversation, location, photo upload, read-back, live progress, My complaints, profile and settings, multi-language UI, animations and transitions. It is not throwaway work.  
* **Onboarding is skipped in the MVP UI.** The onboarding screens are built, but the MVP skips them. A configuration flag sends the app straight to home with a default language and a development user (suggested: Supabase anonymous sign-in, so row-level security still applies). The language can still be changed in Profile and settings.

## 13.2 Phase 2: Remaining features

* Push notifications, automated emails through Resend, the Supabase Vault credential store, server TTS with Sarvam, state-change handling for all complaint states, security review, and the animation polish pass.  
* Real submit (submit mode in `filing_jobs`): only for a genuine complaint under the real user's identity, after an explicit in-app confirmation.

## 13.3 Phase 3: Last phase of development

* CAPTCHA solving by the agent on its own (section 7.4), and portal OTP handling (section 7.3).  
* Onboarding turned on: language picker, app demo, profile, consent, permissions, and the app's own phone OTP verification with Firebase Phone Authentication (section 5.2). Verification is built here along with the other OTP work.  
* Before public production, as before: replace agent-solved CAPTCHAs with the PRD's user-handover flow.


# 14\. Decision log: planning review, 29 November 2026

| # | Topic | Decision |
| :---- | :---- | :---- |
| 1 | MVP scope | Dry-run filing on both portals: fill the full form, screenshot, stop before submit. Real submit is Phase 2 or later, only for a genuine complaint under the real user's identity with explicit in-app confirmation. Pune PMC account creation moves to Phase 1, because the dry run needs a logged-in session. |
| 2 | Test filings | Dry run is the default mode. Real filings are capped at genuine problems only. The worker is built and tested against saved HTML copies of both portal forms, never the live sites. |
| 3 | Shared contract | Written before feature code: complaint JSON schema (fields, category list, severity scale), state machine (app-set versus worker-set states, Cancel, Retry, Needs you reasons), tables and RLS including `conversation_messages`, `push_tokens` and `filing_jobs`. |
| 4 | App to worker transport | `filing_jobs` table polled by the worker. The OTP goes backend to worker over a direct channel (Supabase Realtime broadcast or a short-lived token), never written to the database. The browser stays open while a job waits. The worker authenticates with a scoped key from its environment. |
| 5 | Worker host | A developer laptop in India for the hackathon, running the worker in Docker. |
| 6 | Portal routing | Bengaluru to Karnataka iPGRS, Pune to Pune PMC. Anywhere else shows "not supported here yet" and saves the complaint as Drafted. |
| 7 | Portal walkthrough | Appendix A, maintained by the team from the live sites: fields, required fields, category lists, photo limits, where the ticket number appears, CAPTCHA type. Scripts use it plus the saved form copies; anything unverified is TODO, never guessed. |
| 8a | Localized messages | Progress steps, notifications and emails are stored as step codes with parameters and rendered in the user's language. |
| 8b | TTS | On-device only in the MVP (replaced by decision 34). |
| 8c | Email | Resend free tier sends to the team's own address for the demo; sender domain verified before production. |
| 8d | App builds | SMS autofill needs a native module, so the app uses a custom EAS development build from day one, not Expo Go. |
| 8e | Languages | MVP is English and Hindi. "Other" shows "coming soon" and defaults to English. |
| 8f | Location | No ward lookup. Store latitude, longitude and the reverse-geocoded address. |
| 8g | Credentials | Portal passwords use Supabase Vault envelope encryption, built in Phase 2. |
| 8h | Development user | Supabase anonymous sign-in in the MVP; linked to the Firebase-verified identity when onboarding is turned on. |
| 8i | Phone OTP billing | Keep Firebase Phone Auth. Development uses Firebase test phone numbers (no SMS sent, no billing). Enable the Blaze plan, with a budget alert, only when Phase 3 starts. |
| 9 | CAPTCHA | The agent solves it in the last development phase. The user-handover flow is the pre-production swap. |
| 10 | Repository and milestones | Single repository with `app/`, `supabase/`, `worker/` and `shared/`. MVP on 29 November 2026; public repository, walkthrough video and deck by the night of 30 November 2026. |
| 11 | iPGRS-only demo | PMC CARE is unreachable from everywhere. The demo files on Karnataka iPGRS only: Bengaluru routes to iPGRS, Pune and everywhere else show "not supported yet". `enabled` flags in `shared/src/portals.ts` and `portals.enabled` in the database keep PMC in the registry for later. Pune PMC account creation (decision 1) is therefore not built. |
| 12 | iPGRS fixtures | HAR, DOM snapshots and screenshots of the full grievance flow were recorded from India into `worker/fixtures/ipgrs/` by `worker/scripts/record-ipgrs.ts`, stopping at step 3. Appendix A documents the form. |
| 13 | Filing worker | Polls `filing_jobs`, takes queued dry-run jobs, fills the iPGRS form against the fixtures with all network blocked, stops before step 3 (mobile OTP), uploads a screenshot and ends with `dry_run_complete` (complaint Filed, no ticket). Dry run is the only mode. It ignores the portal's own classification suggestion, takes the ward officer only from a ward name in the complaint's address, and stops with a reason for categories with no verified iPGRS mapping. |
| 14 | iPGRS description rules | 25 to 250 words, at most 2000 characters, only English or Kannada letters, digits, spaces, commas and periods. `formatIpgrsDescription` (shared) enforces them in the `converse` function before the read-back, so the user confirms the exact text, and again in the worker. |
| 15 | Map without a key | The map pin uses Leaflet with OpenStreetMap tiles in a WebView, so no Maps key ships in the app. Before public launch, move to a tile provider or Google Maps with the restricted key. |
| 17 | Public repository | A full-history gitleaks scan (v8.28.0) found no secrets; the repository is public under the MIT license. |
| 18 | Runs without keys | `docker compose up --build` on a clean clone serves the app's web build (Expo web export behind nginx) against the hosted project. A missing key or setting turns the feature off with "<KEY> is not set": the app shows a banner, `converse` answers 503 `key_not_set`, the worker waits. |
| 19 | Voice testing | Emulator microphones hear only noise, so development builds accept an injected clip (`?injectAudio=`) through the same voice path. Noise-only transcripts ("<noise>", "00:01") count as not understood. |
| 20 | Sarvam speech-to-text | `SarvamTranscriber` (saaras:v4, mode transcribe, language hi-IN or en-IN) is the speech-to-text adapter (`STT_PROVIDER=sarvam`); the conversation stays on Gemini. Verified in the emulator in English and Hindi (about 1.5 s per turn). Recordings stop at 28 s because the synchronous API takes at most 30 s. |
| 21 | Onboarding on | The onboarding screens are built and on by default (`EXPO_PUBLIC_ONBOARDING=off` skips them): welcome, language (English and Hindi, the rest coming soon), a three-card demo, profile with validation (name and Indian mobile required), consent stored as `profiles.consent_at`, and microphone, location and camera permissions one at a time, each skippable. Phone OTP stays Phase 3 (Firebase test numbers); the screen says the number is verified later. Notifications are asked for when push arrives. Settings can show the introduction again. |
| 22 | Admin dashboard | A read-only operator view at `/admin` in the web build: stats, every complaint with its conversation, activity, filing jobs, map, photos and dry-run screenshot, plus users and jobs tables, updated live. Admins are email/password Supabase users listed in `public.admins`, which has no grants, so nobody can make themself an admin; rows are added with SQL by the project owner. Select-only RLS policies (`is_admin()`) add to the per-user ones; there is no admin write path. The dashboard uses its own Supabase client, so it never replaces a citizen's anonymous session. |
| 23 | Every Sarvam language | The app supports the 23 languages of Sarvam speech-to-text (saaras:v4) and translation: English and the 22 scheduled languages of India. `LANGUAGE_INFO` in `shared/src/languages.ts` is the single list (codes, English and native names, Sarvam and locale tags); the database checks, the agent prompt, all three transcribers and the app's language picker read it. UI strings: `en.json` and the hand-written `hi.json`; the rest are machine-translated by `app/scripts/translate-i18n.ts`, which fills only missing keys and never ships a broken `{{placeholder}}` (Sarvam Translate, or Gemini with `TRANSLATE_PROVIDER=gemini`; bn came from Sarvam, the other 20 from Gemini after the Sarvam credits ran out). Replies are spoken only when the device has a voice for the language. Right-to-left layout for Urdu, Kashmiri and Sindhi is not mirrored yet; Ol Chiki (Santali) needs a font on some devices. |
| 24 | Needs you: details and OTP | When a portal asks for something the worker does not know (a name in English letters, gender, a father's or mother's name) or for an OTP, the worker opens `info_requests` (`worker_request_info`), the complaint goes to Needs you (`missing_info` or `otp`), and the user gets a push notification and an in-app banner. The app shows each field with the reason the portal needs it; text answers go through `answer_info_request`, checked against the portal's pattern in the app and the database. The worker keeps the form open, polls (`worker_poll_info`, which also renews its lease) and continues when everything is answered; a cancel stops it, and no answer within 15 minutes fails the complaint with `user_did_not_answer` (Try again reuses earlier answers). The latest answer per field is reused for the user's later complaints, so a detail is asked for once. An OTP is never stored: the app sends it to the `send-otp` Edge Function, which checks ownership and forwards it on a Realtime broadcast to the job's random `otp_channel`; a database check forbids an OTP answer. Dry runs never press Send OTP, so they ask for a practice OTP (`PRACTICE_OTP`) to exercise the path, and drop it unused. |
| 25 | Web app, landing page, Vercel | The web app is the same Expo codebase exported for the web (no second app to keep in step). `/` is a landing page on the web and redirects to `/report` in the mobile app; the session starts only when a visitor enters the app. Push: Expo push tokens on Android and iOS (needs an EAS project and FCM credentials), Web Push with VAPID keys on the web (service worker `public/sw.js`); the worker sends both through a `Notifier` port, with text from the app's translations. Hosting: the static export on Vercel with an SPA rewrite (`app/public/vercel.json`). |
| 26 | Phone accounts are guarded | Verifying a number (Firebase Phone Auth, Edge Function `link-phone`) makes the anonymous account permanent under the alias e-mail `91<number>@phone.bolo.invalid`, and the same number later signs into it. Because the alias is how the account is found, only `link-phone` may create one: it writes `app_metadata.phone_alias` through the admin API, a deferred trigger on `auth.users` rejects any alias e-mail without the matching mark (sign-up or e-mail change), and `find_user_by_alias` returns only marked accounts. Without this, a stranger could register the alias first and keep a password to the owner's account. |
| 27 | One hosted Supabase project | The existing project `bolo-shikayat` (ref `liuidllpsqzjxfbmdapl`) is the shared backend; no separate `bolo-dev` project. Schema changes reach it with `supabase db push` (its migration history was aligned with the file names on 30 Nov 2026) and functions with `supabase functions deploy`. |
| 28 | Map tiles | OpenStreetMap's own raster tiles (`tile.openstreetmap.org`) with attribution, replacing CARTO, whose basemaps started answering with an "API key required" tile. No key ships in the app. The Android WebView sets a `baseUrl` so requests carry a Referer, as OSM's tile usage policy requires. Light use only: move to a keyed tile provider before real traffic. |
| 29 | Address lookup runs on the device | The app calls the public Photon service (OpenStreetMap data) directly for address search and reverse geocoding, and works out the ward and portal from the ward polygons (`shared/src/photon.ts`, `shared/src/geo.ts`). The `geocode` Edge Function could not be used: Photon answers 403 to Supabase's servers, and the Nominatim reverse lookup failed there too. Consequences: komoot sees the user's IP and the searched point; there is no server cache or per-user limit; fair use only, so move to a keyed or self-hosted geocoder before real traffic. The function and its tables stay deployed but unused. |
| 30 | Portal routing from the coverage sheet | The 66 channels of the sheet "India Civic Complaint Channels" (checked 28 Nov 2026) are data in `shared/src/data/channels.ts`, rebuilt by `shared/scripts/build-channels.mjs` from a CSV export, and registered in `portals`. `routeComplaint` picks the city's channel, else the state's, else a national one (Swachhata for sanitation, CPGRAMS otherwise), skipping unreachable and information-only rows; the category and words can change the choice (Pune hoardings, Patna solid waste, central-government grievances). City limits other than Bengaluru are a circle or the geocoder's name. Only a Bengaluru pothole on Karnataka iPGRS is filled by the worker (`ASSISTED_CATEGORIES`) and confirmed; every other complaint stays Drafted with the portal chosen, and the app shows the prepared text and the portal link for the user to file it. This replaces the Bengaluru-only rule of decision 6. |
| 31 | Accounts: one per mobile number (sign-in replaced by 32) | The web app has Sign in and Sign up pages (`/signin`, `/signup`), linked from the landing page. Both prove an Indian mobile number with a Firebase code; `link-phone` creates the account for a new number or signs into the number's one account (sign up also saves the name and consent). A verified number belongs to one account (unique index) and its owner cannot edit it. When the web build has the Firebase web settings, the app's tabs require an account; without them guests are let in as anonymous users, and the sign-in pages say so. The Android app still starts as a guest. Real SMS needs the Firebase Blaze plan (decision 16); test numbers are free. |
| 32 | Google or e-mail accounts with required onboarding | Replaces the phone sign-in of decision 31 and anonymous use. Sign up and sign in are Google or e-mail and password; anyone may sign up. A first sign-in runs onboarding: preferred language, a demo built from the app's own screens (nothing sent or saved), then required full name, mobile and the signed-in e-mail, optional father's or spouse's name, address and city, consent and permissions. `complete_onboarding` sets `onboarded_at`; without it the database refuses new complaints and `converse` answers 403. A mobile number belongs to one account; verifying it by OTP is on hold for the demo, so ownership is not proven. The optional father's or spouse's name is offered to the portal form. The shared location is shown on a map on the Report screen as soon as it is known. Citizen reads filter on the signed-in user, so an admin can use the citizen app with the same account. |
| 33 | Submit after the user's approval | Supersedes the "stop before submit" part of decisions 1, 2 and 13. The worker fills the form, then asks `submit_approval` (a Needs you request whose `preview` holds every filled value and a picture) and sends the OTP, verifies it and presses Submit only after the user allows it; declining cancels. Before the click it calls `worker_mark_submitting`: from then on the job is never claimed, released or retried again, and if no clear answer comes back the complaint fails with `submit_outcome_unknown`, which cannot be retried or cancelled (the user checks their SMS), so a grievance is never filed twice. A refusal by the portal is `portal_refused` and can be retried. `SUBMIT_MODE` on the worker is `rehearsal` by default: the recorded portal with local stand-ins for the OTP and save calls, all other traffic blocked, no ticket. `live` submits to the real portal and stores its grievance number. The live path has been run only against stand-ins, never against the real portal. Photos are not attached to the portal form yet. |
| 34 | Server speech with Sarvam | Replaces 8b. For a voice turn `converse` also returns `replyAudio` (Sarvam Bulbul, `bulbul:v3`, MP3) and the app plays it; a new recording stops it. Bulbul speaks 11 of the 23 languages (en, hi, bn, gu, kn, ml, mr, od, pa, ta, te); for the others, on a typed turn (no call is made) and whenever speech fails, the reply still arrives and the app uses the device voice if it has one. `TTS_PROVIDER` is `sarvam` or `device`; unset, it is `sarvam` when `STT_PROVIDER` is. Each voice turn spends speech-to-text and text-to-speech credits, bounded by the daily audio limit. The device-voice fallback described here was removed by decision 37. |
| 35 | Say who files, show live progress, know when no agent runs | Fixes the confusion of an unsupported complaint (garbage) being saved as Drafted with no job and no explanation. **Before confirming**, the read-back says who files: `filingPlan` (shared/src/progress.ts) returns `agent` only for a category in `ASSISTED_CATEGORIES` in Bengaluru on Karnataka iPGRS, otherwise `you` with the reason `category` (Bengaluru, but the portal has no verified menu for it, Appendix A.2) or `area`, or `nobody` when no portal is known. No category is added and no department is guessed. The button names the outcome: File it for me, Save and go to <portal>, or Save as a draft. **After confirming**, one pure function, `filingPhase`, maps the complaint state, latest job (`queued`, `running`, `submit_started_at`), the user's open requests and the newest step to one of 14 phases; each phase has an actor (Bolo agent, you, government portal), a next step, a time window and a government line (`pending`, `none`, `practice`, `maybe`, `yes`). Nothing is said to have reached the government before Submit starts; `yes` appears only with a portal ticket; a rehearsal ends as a test run; `submit_outcome_unknown` stays `maybe`. The Saved screen and the complaint screen draw the same view (`FilingProgress`) and the approval or question is its own card under it. The Needs you banner now sits in the layout above the tabs instead of floating over them, so it cannot cover the Saved screen's actions. **Heartbeat:** the worker calls `worker_beat` every 15 seconds from its own timer (migration `20261130250000_worker_heartbeat`); signed-in users call `filing_agent_age_seconds()`, which returns only the age in seconds of the freshest beat (null if none ever). The app says the agent is offline when a job is queued and the age is over 60 seconds, and says nothing of the kind when it cannot ask or no worker ever beat (`unknown`), so a worker running older code is never reported as offline. `CONCURRENCY` is unchanged. Hosting the worker always-on in India stays open (decision 9). |
| 36 | AI browser agent for every portal | Supersedes "never the live sites" (decisions 2 and 13) and the pothole-only filing of decisions 30 and 35. Every channel of the coverage sheet whose type is a portal is filed by the agent for any category (`isAssisted`; migration `20261201100000_enable_all_portals`); WhatsApp, phone and e-mail channels are still handed to the user. A Bengaluru pothole keeps the iPGRS script and falls back to the agent only when the script cannot cover the case. `AgentFiler` (`worker/src/portals/agent/`) lists the page's visible controls each turn, asks the model (Gemini, behind `JsonModel`) for one action and performs it; it runs only when the worker has `GEMINI_API_KEY`. The code, not the model, enforces: before approval only links, form fields and navigation buttons (Next, Back, Search) are pressed; the approval list is what the code typed; in live mode `submitting` is recorded before the first non-OTP button and a ticket counts only if the page shows it; the OTP is never stored, sent to the model or left in a picture; personal details and the OTP are typed only on the portal's own site, a government site or an https site one of those links to (a city's complaint system often lives elsewhere); a link that opens a new tab is followed; there is no approval until the complaint's text is in the form; a rehearsal ends by asking the practice OTP; a busy model (429, 503) is waited for; passwords, captchas and ID numbers end the job; the same step on an unchanged page three times, five failed actions in a row or 40 steps end it. **Rehearsal now opens real government websites**, types the citizen's details into them and stops before submit, so the app says nothing is submitted, not that nothing is sent. Known limits: a portal whose final button reads Next or Continue, or that saves on typing, can receive data in rehearsal; sites behind a login, a captcha or an OTP before the form are handed back; the page text and the citizen's name and mobile go to the model provider. First real run on 1 December 2026 with made-up details (Coimbatore): through a new tab and a second address to the new-complaint form, mobile, name and address filled, then stopped at the form's OTP box (the instructions now say to leave it for after approval; not re-run). That portal may send an SMS as soon as the mobile field loses focus. No real portal has been completed end to end. |
| 37 | Read the complaint aloud and call out for the OTP, in Sarvam's voice only | When `converse` returns a finished complaint, the app reads all of it: category, the description that will be filed, the place and who files it on which portal, then asks if it is right (`readAloud.ts`). Buttons repeat or stop it. When the worker asks for a code, `useOtpCallout` says so once, on any screen. Both go through the `speak` Edge Function (Sarvam Bulbul): signed in and onboarded callers only, at most 2500 characters, each request counted as one of the day's 60 turns, and the same words fetched once per session. For a ready voice turn `converse` no longer speaks its short reply, so a complaint costs one speech call. The `expo-speech` device voice is removed (replacing that part of decision 34): the 12 languages Bulbul does not speak, spent credits or no network mean silence, and the words stay on screen. Nothing is heard while the app is closed (the push notification remains). |
| 16 | Phone OTP billing | Keep Firebase Phone Auth; Firebase test phone numbers in development; Blaze with a budget alert only from Phase 3 (also 8i). |

# 15\. Repository and delivery (DevOps)

* **Layout.** `app/` (Expo app), `supabase/` (migrations, Edge Functions, local config), `worker/` (Playwright filing worker and its Dockerfile), `shared/` (complaint schema, state machine, step codes, used by all three), `docs/` (PRD and TRD).  
* **Workspaces.** npm workspaces at the root for `app`, `worker` and `shared`. Edge Functions run on Deno and import the same `shared/src` files directly.  
* **Branching.** `main` is always releasable. Work happens on short-lived branches named `feat/`, `fix/`, `docs/` or `chore/`, merged into `main` after CI passes. Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:`).  
* **CI (GitHub Actions).** On every push and pull request: install, typecheck, unit tests for `shared` and `worker`, and a Docker build of the worker image.  
* **Local environment.** Docker runs the local Supabase stack (`supabase start`) and the worker (`docker compose up worker`). Secrets live in untracked `.env` files; `.env.example` files list every variable.  
* **Database changes.** Only through migration files in `supabase/migrations/`, applied locally with `supabase db reset` and to the hosted project with `supabase db push`.  
* **Releases.** Android builds through EAS (development profile for the team, preview profile for the demo APK). Edge Functions deploy with `supabase functions deploy`.

# Appendix A. Karnataka iPGRS self-service grievance form

Recorded from India on 29 November 2026 at `https://ipgrs.karnataka.gov.in/Citizens/GrievanceSelfService` with `worker/scripts/record-ipgrs.ts` (fixtures in `worker/fixtures/ipgrs/`). The recorder fills steps 1 and 2 with a sample complaint and stops when step 3 appears: no mobile number, no OTP, no submit. Items marked TODO are not verified and are never guessed by the worker.

**Note.** Leaving step 1 sends the description, district, taluk, village, pincode and address to `POST /GrievanceFiling/Summary`, which returns a temporary draft id, an English and Kannada summary and a suggested classification. Nothing is filed, but the text does reach the portal. The worker replays a recorded response instead.

## A.1 Step 1: Grievance and location

| Field | Selector | Required | Rules |
| :---- | :---- | :---- | :---- |
| Grievance description | `#grevience_description` | Yes | 25 to 250 words and at most 2000 characters (maxlength). Only English or Kannada letters, digits, spaces, commas and periods, per the team's brief (the form's own messages confirm the word limits). |
| Photos / PDF | `#fileUpload` | No | PDF, PNG or JPG, multiple; all files together at most 30 MB (shown on the form). Not filled by the dry run yet. |
| District | `#District` | Yes | Bengaluru Urban = 5 (Bengaluru South = 24). |
| Taluk | `#Taluk` | Yes | Loaded by `GET /PgrsTaluk/{district}`. Bengaluru Urban: Anekal 67, Bengaluru North 29, Bengaluru South 148, Bengaluru East 11, Yelahanka 180. The worker picks the nearest taluk centre (approximate). |
| Village / Gram Panchayat | `#PgrsForVillage` | No | Loaded by `GET /Citizens/GetVillageGramPanchayat`. Not filled. |
| Pincode | `#pincode` | No | Exactly 6 digits. Filled when the address contains one. |
| Address | `#Address` | Yes | At most 200 characters of Kannada or English letters, digits, spaces and - # , . ( ) : & / ' (the form's own pattern). `formatIpgrsAddress` removes Plus Codes and anything else. |
| Map / "use my location" | `#gsLocate`, `#gsMapSearchInput` | No | Not used. |

## A.2 Step 2: Grievance classification

Each select loads the next over AJAX: Department `#dept_id` → Line Department `#category_id` (`GET /Category/{dept}`) → Service Name `#sub_categ1_id` → Grievance `#sub_categ2_id` → Grievance Category `#sub_categ3_id` → Grievance Sub Category `#sub_categ4_id` (`GET /GetSubCategory_{n}_ForGrievanceCreation/{parent}`). Grievance Category and Sub Category are required when they have options. Choose Officer `#OfficerPostId` is required on Greater Bengaluru Authority paths and lists 198 BBMP wards for each of Assistant Executive Engineer, Assistant Revenue Officer and Senior Health Inspector.

| Our category | iPGRS path | Status |
| :---- | :---- | :---- |
| pothole | Urban Development (43) › Greater Bengaluru Authority (697) › Providing Roads-4 (4477) › Facing issues pertaining to road connectivity-4 (7531) › Road available, however broken or not maintained properly-4 (12421); officer: the ward's Assistant Executive Engineer | Verified by walking the GBA catalogue; reaches step 3 in the fixtures |
| water_supply | Urban Development (43) › BWSSB (795) › Water Pipeline Issues (4227) › Water Pipeline Damaged (6751) | TODO: no Grievance Category options, which the form requires |
| garbage, streetlight, drainage, sewage, illegal_dumping, other | — | TODO: no matching GBA grievance. BDA lists streetlights and drains, but only for BDA layouts |

**Portal suggestion.** The portal suggested BDA › Development of Layouts - Roads › Engineering Section - Problems faced for Road Infrastructure › East Division for a city pothole. That is the misrouting the PRD describes, so the worker removes the suggestion and chooses the path above.

## A.3 Step 3: Complainant details (Send OTP and Submit only after the user approves, decision 33)

| Field | Selector | Required | Notes |
| :---- | :---- | :---- | :---- |
| Register anonymously? | `is_grievance_anonymous` radios | Yes | Yes / No. iPGRS allows anonymous grievances, so it is `anonymousAllowed` in the registry. |
| Mobile Number | `#UserMobileNumber` | Yes | 10 digits; read-only until focused (anti-autofill), so the worker clicks first. "Send OTP" (`#btnOtpGenerate`) sends an SMS OTP; the worker presses it only after the user approves. Confirm Mobile Number and OTP (5 digits) follow. |
| Name | `#Name` | Yes | At most 50 characters, `^([A-Za-z\.\-\s]+)$`: English letters only, so a name in another script is asked for again in English letters (decision 24). |
| Gender | `#GenderType` | Yes | 1 Male, 2 Female, 3 Other (labels in Kannada/English). A select2 widget over a hidden select. Asked for once, then reused. |
| Father/Spouse Name | `#Father_Spouse_name` | Yes | At most 400 characters. Not in the profile: asked for once through Needs you, then reused. |
| Submit | `#subgrie` | | After approval and OTP verification: a feedback prompt (`.pfg-skip`) may appear, then a confirmation (`.pgrs-gconfirm-modal`), then `SaveRegistration` and `SaveGrevience`, whose reply carries `GrievanceId`. The ID also arrives by SMS. |

## A.4 Differences from the brief

* The form also limits the description to 250 words, not only 2000 characters.
* Choose Officer is required on GBA paths and depends on the BBMP ward, which the app does not ask for.
* The portal offers anonymous grievances.
* Step 3 asks for Gender and Father/Spouse Name, which the profile does not hold yet (needed only for real submit).
* No GBA grievance matches garbage, streetlights, drains or sewage; only potholes are mapped.
* The Address field rejects the Plus Codes phone geocoders put first (found on the emulator), and ward names are spelled with or without a final "u" (Domlur / Domluru); the worker handles both.
