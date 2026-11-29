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
* Supabase: Postgres for data, Auth for user accounts and phone OTP, Storage for complaint photos, Realtime for live progress to the app. Row-level security restricts every user to their own rows.  
* Supabase Edge Functions (TypeScript): the backend API. Holds all provider API keys, calls the LLM/STT/TTS providers, sends push notifications and emails.  
* Filing worker (Node.js \+ Playwright): one isolated browser session per complaint, fills and submits the official portal form, pauses for portal OTPs, solves CAPTCHAs on its own in the initial build, hosted in India.

End-to-end flow: the user speaks or types the problem; the app sends audio or text to an Edge Function; the LLM returns a structured complaint validated against a fixed schema; the app reads it back (TTS in the preferred language) and the user confirms; the Edge Function enqueues the complaint for the filing worker; the worker files it on the official portal with the app closed; state changes stream to the app over Realtime and trigger push notifications and emails.

# 3\. Tech stack

* App: Expo (React Native, TypeScript), built with EAS for Android. Native mic, camera, GPS, push notifications and Android SMS OTP autofill.  
* UI engineering: React Navigation (native-stack) for screen transitions, React Native Reanimated for layout and shared-element animations, Lottie for the waveform and success states, react-i18next with expo-localization for multi-language UI.  
* Data and backend: Supabase Postgres, Auth, Storage, Realtime and Edge Functions (TypeScript). All API keys live in Edge Functions; none ship in the app.  
* Notifications: Expo Notifications over Firebase Cloud Messaging on Android. Inline reply support must be verified; the dedicated OTP screen is the fallback.  
* Onboarding OTP: Firebase Phone Authentication (decided), with the verified number linked to the Supabase user through an Edge Function. See section 5.2.  
* Email: Resend (decided), called from an Edge Function and triggered by complaint state changes. Rationale in section 12\.  
* Speech-to-text: provider adapter. Development uses Gemini (free tier, audio input); production uses Sarvam Saaras v4; Deepgram is the fallback.  
* LLM: Gemini free tier in development, OpenAI API in production, behind the same provider adapter. Output validated against a fixed JSON schema on every call.  
* Text-to-speech: on-device Android TTS in development; Sarvam Bulbul in production.  
* Filing worker: Node.js Playwright worker driving an isolated browser per complaint, hosted in India (Browserbase where its region fits, otherwise a worker in an India region).  
* Maps: Google Maps SDK and geocoding, key restricted to the app's package name.  
* Credential store: portal usernames and passwords encrypted with a key held outside the database; shown to the user only inside the app.

# 4\. Mobile app

## 4.1 Onboarding flow (in order)

* 1\. Welcome screen: app name, one-line promise, Continue.  
* 2\. Language picker: English, Hindi, and the launch set of regional languages (Marathi, Bengali, Tamil, Telugu, Kannada, Malayalam, Gujarati, Punjabi, Odia), plus an Other option for any further language. The chosen language applies immediately to all UI text, drives TTS and STT, and is stored on the profile. For a language without a full UI translation, UI text falls back to English while the conversation still uses the chosen language.  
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

* Location: GPS auto-fill, small map with an adjustable pin, reverse-geocoded address.  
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
* Design tokens in a single theme file: colors (indigo primary, saffron accent, green success), type scale, spacing and radii. Every screen consumes tokens.  
* Professional mobile feel: large touch targets, skeleton loaders instead of bare spinners, haptic feedback on confirm and send, designed empty states, and no dead ends. Target 60 fps on a mid-range Android phone.  
* The team designs and builds the UI itself; no externally generated UI is used in the app.

# 5\. Backend (Supabase)

## 5.1 Data model

* profiles: user id, name, mobile number (verified), email, city, preferred language, consent record and timestamp.  
* complaints: category, summary, description, location (pin and address), photo path, department, target portal, state (Drafted, Filing, Needs you, Filed, Failed), ticket number, timestamps.  
* complaint\_steps: one row per activity-log and live-feed step per complaint, in plain language.  
* portal\_accounts: portal, username, encrypted password, one per user per portal, reused for later complaints.  
* portals: registry of supported portals with per-portal script version and test status. A portal is added only after a real test filing.

## 5.2 Auth and onboarding OTP

Onboarding verifies the user's mobile number with the app's own OTP before any complaint work. Decision: Firebase Phone Authentication, which has a no-cost tier for the hackathon and is already integrated for FCM. The app verifies the number with Firebase and sends the Firebase ID token to an Edge Function, which verifies it server-side and creates or links the Supabase user, so the rest of the app keeps using Supabase JWTs and row-level security. This is isolated to onboarding, so the provider can be swapped later (for example Supabase Auth with Twilio Verify) without touching the rest of the app. Rationale in section 12\. Portal OTPs during filing are a separate flow (section 7.3) and never touch this verification. Onboarding OTP verification is built in the last development phase (section 13); the MVP skips onboarding.

## 5.3 Edge Functions

* converse: accepts audio or text plus conversation state; returns the agent's next message as text and audio, in the user's preferred language.  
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
* LLM: Gemini free tier in development; OpenAI API in production. Output validated against a fixed JSON schema on every call; a failed validation retries once and then asks the user a clarifying question.  
* TTS: on-device Android TTS in development; Sarvam Bulbul in production.  
* Vision (last development phase): the filing worker sends CAPTCHA screenshots to the LLM provider's vision model; see section 7.4.

# 7\. Filing worker

## 7.1 Runtime

* Node.js with Playwright. One isolated browser context per complaint, destroyed after filing. Hosted in India: Browserbase where its available region fits, otherwise a worker deployed in an India region, because some portals block cloud or offshore traffic.  
* Per-portal scripts with a regular automated check, because a changed portal form breaks a script.

## 7.2 Complaint state machine

* States: Drafted, Filing, Needs you, Filed, Failed. Every transition writes a complaint\_steps row, streams to the app over Realtime while it is open, and fires push and email where the PRD requires it.

## 7.3 Portal OTP during filing

* Build phase: portal OTP handling is built in the last development phase (section 13). The MVP does not handle OTP-gated portal steps.  
* The portal sends its OTP to the user's mobile number. The worker pauses, writes a Needs you step, and the backend sends a push notification. The user replies inline in the notification, uses the dedicated OTP screen, or Android SMS autofill with consent. The OTP is held in memory, used once and deleted; one re-request on expiry, then Needs you.

## 7.4 CAPTCHA policy (changed from the PRD for the initial build)

Built in the last development phase (section 13), not in the MVP: the agent solves CAPTCHAs on its own and does not interrupt the user. For image CAPTCHAs, the worker screenshots the CAPTCHA and asks the LLM provider's vision model to read it; on low confidence it refreshes the CAPTCHA and retries, within a bounded attempt count. For reCAPTCHA, prefer portals without reCAPTCHA; where one is unavoidable, evaluate a solver service and record the decision in section 11\.  
Pre-production change: replace auto-solving with the PRD's user-handover flow (image CAPTCHA relay screen and reCAPTCHA in an in-app webview) before public launch. Those screens are designed in the PRD but excluded from this build, and this switch is tracked as a pre-production work item.

## 7.5 Portal accounts and credential store

* Where a portal requires an account, the worker creates a unique username and a strong random password using the user's real name, mobile number and email; a password is never reused across portals.  
* Credentials are stored encrypted with a key held outside the database, shown to the user only inside the app with Copy buttons, and never included in a notification or email.  
* After filing, the user is told a login is waiting in the app.

# 8\. Notifications and automated email

## 8.1 Push notifications

* Expo Notifications over Firebase Cloud Messaging. Types per the PRD: OTP needed, CAPTCHA needed (pre-production), decision needed, complaint filed, needs attention.  
* Onboarding asks for the notification permission with a reason; the app warns when notifications are off, because the filing flow depends on them.

## 8.2 Automated email system

* Purpose: a durable record and a fallback when push fails. Resend (decided) is called from the sendEmail Edge Function, triggered by complaint state changes through database webhooks. Rationale in section 12\.  
* Emails: welcome after onboarding; complaint filed with ticket number and portal; filing failed with the plain-language reason; portal login waiting (never includes the password); action needed as a backup to push.  
* Templates exist per preferred language and follow the same plain-language style as the app. Resend is the decided provider; its free tier covers development, and a verified sender domain is set up before production.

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
* Milestone 1 (Phase 1): conversation to a confirmed structured complaint (voice and text) with read-back, in two languages, plus the i18n skeleton.  
* Milestone 2 (end of Phase 1, MVP): end-to-end form filling on Karnataka iPGRS and Pune PMC with the live feed, and the complete UI (profile/settings, My complaints, photo upload), with onboarding skipped by a flag.  
* Milestone 3 (Phase 2): push notifications, automated emails through Resend, portal accounts and credential store, and the animation polish pass.  
* Milestone 4 (Phase 3, last): CAPTCHA solving by the agent, portal OTP handling, and onboarding turned on with Firebase phone OTP verification (section 13).

# 11\. Open items to verify

* Android inline notification reply support in the notification library; fallback is the dedicated OTP screen.  
* Firebase-to-Supabase user linking: confirm the flow (verify the Firebase ID token in an Edge Function, then create or link the Supabase user) and the SMS quota for the demo.  
* Android SMS autofill consent API behaviour on target devices.  
* Vision-model reliability on image CAPTCHAs per portal, and the reCAPTCHA handling decision (portal selection versus solver service).  
* Resend sender domain and deliverability setup before production (the free tier is enough for development and the demo).  
* Portal terms on automated filing, reviewed before each portal is added.  
* Pre-production work item: swap agent-solved CAPTCHAs for the PRD's user-handover flow before public launch. CAPTCHA and portal OTP handling are built in the last development phase (section 13).

# 12\. Why this stack (decision rationale)

Each choice below is stated with the reason we made it, so any team member can explain it in a review or an interview. The common thread: free or cheap while we build, relational data for a process with strict states, and no lock-in where a provider could change.

* **Why React Native with Expo.** One TypeScript codebase for the app, fast iteration with Expo Go and EAS builds, and over-the-air updates for quick fixes. Android-first fits our users, and iOS stays possible later without a rewrite.  
* **Why Supabase.** It gives managed Postgres, Auth, Storage, Realtime and Edge Functions in one platform with a free tier, so two students run a full backend without operating servers. Row-level security enforces per-user data access in the database itself.  
* **Why SQL over NoSQL.** A complaint moves through a strict state machine (Drafted, Filing, Needs you, Filed, Failed) and links users, portals, accounts and steps, which is natural with foreign keys, joins and constraints. The complaint\_steps table doubles as an audit trail of what the agent did on the user's behalf.  
* **Why Firebase Phone Auth alongside Supabase.** It has a free SMS OTP quota that covers the hackathon, while Supabase phone auth needs a paid SMS provider. It is isolated to onboarding: the backend verifies the Firebase token and links the user to Supabase, so the provider can be swapped later without touching the rest of the app.  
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

* **In the MVP.** Agent scope: voice and text input, conversation to a structured complaint, and the filing worker filling the portal form on Karnataka iPGRS and Pune PMC. Steps gated by a CAPTCHA or a portal OTP are left for Phase 3\.  
* **UI.** The UI is built complete and at final quality, per section 4: home with mic and visible text input, conversation, location, photo upload, read-back, live progress, My complaints, profile and settings, multi-language UI, animations and transitions. It is not throwaway work.  
* **Onboarding is skipped in the MVP UI.** The onboarding screens are built, but the MVP skips them. A configuration flag sends the app straight to home with a default language and a development user (suggested: Supabase anonymous sign-in, so row-level security still applies). The language can still be changed in Profile and settings.

## 13.2 Phase 2: Remaining features

* Push notifications, automated emails through Resend, portal account creation and the encrypted credential store, state-change handling for all complaint states, security review, and the animation polish pass.

## 13.3 Phase 3: Last phase of development

* CAPTCHA solving by the agent on its own (section 7.4), and portal OTP handling (section 7.3).  
* Onboarding turned on: language picker, app demo, profile, consent, permissions, and the app's own phone OTP verification with Firebase Phone Authentication (section 5.2). Verification is built here along with the other OTP work.  
* Before public production, as before: replace agent-solved CAPTCHAs with the PRD's user-handover flow.

