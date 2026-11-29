# Bolo Shikayat PRD

## Overview

Bolo Shikayat is an Android-first mobile app that lets a citizen describe a civic problem by voice, then files the complaint on the official government website for them, in the background, in their own name.

**Problem.** Reporting a pothole, a dead streetlight or a blocked drain means finding the right portal, passing an OTP, sometimes a CAPTCHA, and filling a form that is mostly in English. Residents also describe tickets being closed without the problem being fixed. Most people give up before they file.

**The national coverage map built for this product lists 66 complaint-filing channels across all 36 states and UTs and 20 major cities. The linked [coverage sheet](https://docs.google.com/spreadsheets/d/1HjyONwqspBY_ewuNWm67H51xTb4uqIugqFy8ZenGOV0/edit) summarizes the counts, portal names and URLs, verified official WhatsApp numbers, four channels flagged as unreachable or unresolved from offshore checks, and how each channel was verified. End-to-end filing was verified on Karnataka iPGRS and Pune PMC.**

**Product.** The user speaks the problem once and confirms a read-back. The agent then files it on the official portal using the user's own name, mobile number and email, while the user closes the app. When the portal needs the user, such as an OTP, the app sends a notification. When the complaint is filed, the app notifies the user again. If a portal requires an account, the agent creates one and hands the credentials to the user after the complaint is filed. A My complaints section lists every complaint and the website it was filed on.

**How it differs.** The government is building voice filing inside its own platforms: DARPG launched the Samadhan Didi voice bot for CPGRAMS on 30 May 2026, and BMC introduced the Hello A Ward WhatsApp assistant on 9 October 2026\. Bolo Shikayat works across cities and portals, files on the real portal as the user, and keeps the user in control of every step a portal reserves for a human.

## Goals

The product succeeds when a user can report a problem in under two minutes and have it filed on an official portal without staying in the app.

* A spoken report in the user's language becomes a confirmed, structured complaint in under two minutes.  
* After the user confirms, the agent files on the official portal on its own, and the user can close the app.  
* The complaint is filed in the user's real name with their own mobile number and email, unless the user asks to be anonymous and the portal allows it.  
* If a portal requires an account, the agent creates one with a unique username and password and gives the credentials to the user after the complaint is filed.  
* Every step a portal reserves for a human, such as an OTP, a CAPTCHA or an email verification, is done by the user, and the app asks for it by notification.  
* The user can always see what was filed, on which website, and what the agent did.

## Users and scenarios

The user is an urban resident on an Android phone who would rather speak than type, and who has either never filed a civic complaint or gave up partway. Officials are not users of the app: they receive complaints through the portal, as they do today.

| Scenario | What the user does | What the app does |
| :---- | :---- | :---- |
| Pothole on the way to work | Speaks the problem, adds a photo, confirms the read-back, closes the app | Files on the official portal in the background and notifies the user when it is filed |
| Portal sends OTP to the user's mobile while the app is closed | Replies with the OTP in the notification, opens the app's OTP screen, or uses Android SMS autofill with consent | Sends a push notification when the portal sends an OTP; the user can reply in the notification, open the app's OTP screen, or use SMS autofill with consent. Continues filing with the OTP and deletes it after use |
| Portal requires an account | Confirms the complaint as usual | Creates a username and password on the portal, files, then shows the login in the app |
| User asks to be anonymous and the portal allows it | Says so while reporting | Uses the portal's own anonymous option |
| User asks to be anonymous and the portal does not allow it | Chooses to file in their own name, or not to file | Tells the user it is not allowed, and files nothing until they choose |
| Checking later | Opens My complaints | Shows each complaint, the website it was filed on, the date, the ticket number if the portal gave one, and any portal login the agent created |

## User journey

1. The user speaks the problem.  
2. The agent writes up the complaint.  
3. The user confirms the read-back.  
4. The app says the user can close it.  
5. The agent fills the portal form, creating an account first if the portal requires one.  
6. If the portal sends an OTP to the user's mobile number, the app sends a push notification. The user can enter it as an inline notification reply or open the app's dedicated OTP screen; Android SMS autofill is available with the user's consent.  
7. The agent submits the form.  
8. The complaint is filed.  
9. A notification tells the user it is filed.  
10. My complaints shows the complaint, its website and any login the agent created.

The app is needed only up to the confirm step, and again when the portal asks for a human. A CAPTCHA follows the same notify-and-wait path as the OTP: the user reads an image CAPTCHA from a screenshot, or completes a reCAPTCHA in a live view of the session shown in an in-app webview. If the portal requires an account, the agent creates it during the fill step and the login appears in My complaints after filing.

## Scope

The product covers the full path from a spoken report to a filed complaint on an official portal, and adds portals only after each has been tested with a real filing. Two portals are verified end-to-end: Karnataka iPGRS and Pune PMC.

| Capability | What it covers |
| :---- | :---- |
| Voice report | Transcript, structured complaint and read-back in the user's language |
| Location and photo | GPS or map pin, and a photo attached to the complaint |
| User profile | Name, mobile number and email, stored with consent |
| Filing on the official portal | The agent files with the app closed. Karnataka iPGRS and Pune PMC are verified end-to-end with real filings: iPGRS needed one OTP from the user, PMC needed a one-time account creation and no OTP. Each further portal is added after its own test filing |
| Portal accounts | If a portal requires a username and password, the agent creates them and hands them to the user after filing |
| OTP | The portal sends the OTP to the user's mobile number; the app notifies them and they can reply in the notification, enter it on the app's dedicated OTP screen, or use Android SMS autofill with consent |
| CAPTCHA and email verification | Done by the user, who is notified when the portal needs it |
| Anonymous filing | Only where the portal allows it |
| My complaints | Website, date, ticket number, state and any portal login the agent created |

## User stories

These stories follow one citizen from the Play Store to a filed complaint they can see in the app. Each gives the goal, the steps and what the user sees on screen, so they can be used to build and test the screens. Names and places are examples. Karnataka iPGRS and Pune PMC are the two portals verified end-to-end; other portals behave the same way once added.

### Story 1: Installing the app and getting set up

**Who.** Priya, 29, works in Kothrud, Pune. A colleague tells her she can report a pothole by just speaking in Marathi or Hindi. She wants to be ready before she next sees one.  
**Goal.** Install the app and reach the voice screen with every permission she is comfortable giving.

1. She searches "Bolo Shikayat" on the Google Play Store, checks the listing (screenshots, a line saying it files on official government portals for the user) and taps Install, then Open.  
2. Welcome screen: the app name, one line ("Speak the problem. We file it on the official portal."), a language picker (Hindi, Marathi, English, and the other supported Indian languages) and a Continue button. The app speaks the greeting in the chosen language and shows it as text. She picks Marathi.  
3. Phone number screen: she enters her mobile number. Android shows its SMS consent prompt, she taps Allow and the code fills itself in. She does not type the OTP.  
4. Profile screen: full name, email and city (city pre-filled from her number or GPS, editable). A short line explains that complaints are filed in her real name and why.  
5. Consent screen, in plain language: the agent may act for her on government portals, may create a portal account in her name if a portal requires one, and will show her every step and every login. One checkbox and an Agree button; a link opens the full text.  
6. Permissions, one at a time with a reason each: microphone ("to hear your complaint"), location ("to mark where the problem is"), camera and photos ("to attach a photo"), notifications ("to tell you when a portal needs you or your complaint is filed"). If she skips one, the app shows a small warning on the home screen instead of blocking her. Skipping notifications gets the strongest warning, because the app relies on them.  
7. She lands on the home screen: a large microphone button, the line "Tap and tell us the problem", a Type instead link and a My complaints tab at the bottom.

**What the user sees.** Five short screens, then the home screen. No portal names or technical terms during onboarding. A denied microphone switches the home screen to text input.

### Story 2: First complaint, with a one-time portal account (Pune PMC)

**Who.** Priya sees a pothole near the Kothrud bus stop on her way to work.  
**Goal.** Report it by voice and have it filed on the PMC portal without staying in the app.

1. She stops at the kerb, opens the app and taps the microphone. The screen shows a live waveform and the transcript as she speaks: "Kothrud bus stop ke paas road pe bada khadda hai, bike slip ho rahi hai."  
2. The agent asks one follow-up in her language: "Is this near the bus stop on Karve Road?" She answers by voice. Location is filled from GPS and shown on a small map with an adjustable pin.  
3. She taps Add photo, the camera opens, she takes a photo and it appears as a thumbnail.  
4. Read-back screen: a card with category (Pothole), location, description, photo, department chosen by the agent (editable) and the portal it will be filed on (Pune PMC), with the agent reading it aloud. She taps Confirm. If she keeps the app open, a live text feed shows each step: "Opening Pune PMC", "Filling your details", and "Submitting complaint". If she closes it, filing continues in the background with no feed on screen. She puts the phone away and walks on.  
5. In the background the agent opens the PMC portal. PMC needs an account, so the agent creates one with her name, mobile number and email and a generated password. No OTP is needed on PMC. It fills the form and submits.  
6. About two minutes later a notification arrives: "Your pothole complaint was filed on Pune PMC. Ticket PMC-xxxxx." (ticket number as the portal gives it).

**What the user sees.** The read-back card is the only decision screen. The notification is the only thing she needs to notice after that. Opening the notification goes straight to the complaint detail (see Story 5), where the new PMC login is shown for her to copy.

### Story 3: Returning user files in under a minute (Karnataka iPGRS)

**Who.** Rohan, 34, lives in Indiranagar, Bengaluru. He has used the app twice. Garbage has not been collected on his street for three days.  
**Goal.** File a garbage complaint with the least possible effort.

1. He opens the app. It goes straight to the home screen in his language, with no login screen, since he is already signed in. He taps the microphone and says: "Hamare gali mein teen din se kachra nahi uthaya." GPS is filled automatically. He skips the photo. The read-back card shows Garbage, his location, the department and Karnataka iPGRS as the portal. He taps Confirm and file. If he keeps the app open, a live text feed shows the agent opening iPGRS and filling in his information. He locks his phone. iPGRS sends an OTP to his mobile number. The app sends a notification: "iPGRS sent an OTP to your number. Reply with the code or tap to open the app." He can reply with the code in the notification or tap through to a dedicated OTP screen in the app. Android SMS autofill is also available if he grants the SMS consent prompt. He enters the OTP and the agent continues.  
2. The agent submits. A notification says the complaint is filed.

**What the user sees.** One screen of input (read-back), one tap on the OTP notification, and a final notification. The OTP is used once and never stored. His profile, language and consent are not asked for again.

### Story 4: The portal needs a human (CAPTCHA)

**Who.** Priya reports a broken streetlight outside her building. The portal shows a CAPTCHA before it accepts the form.  
**Goal.** Complete the step the portal reserves for a human, quickly and without leaving the app.

1. She confirms the complaint as usual and closes the app.  
2. The agent reaches the CAPTCHA and stops. Notification: "The portal needs you to confirm you are human. Tap to continue." The complaint state in My complaints changes to Needs you.  
3. For an image CAPTCHA, a screen shows a clear screenshot of the CAPTCHA, a text box and a Submit button, with a Refresh link if it is unreadable. She types the characters. The agent never reads or solves a CAPTCHA on its own.  
4. For a reCAPTCHA, the screen shows the live portal session in an in-app webview, with only the challenge visible. She taps the checkbox or the pictures and taps Done.  
5. The agent continues and the state returns to Filing, then Filed. The usual notification follows.

**What the user sees.** A single focused screen, one task, and a clear Done. If she does not respond for 10 minutes the app sends one reminder, and after the portal times out the state becomes Failed with a Retry button. Her answers go straight to the portal session and are not saved.

### Story 5: Checking what was filed

**Who.** Two days later Priya wants to know what happened to her pothole complaint and needs her PMC login.  
**Goal.** See exactly what was filed, where, and with which login.

1. She taps My complaints. The list shows newest first. Each row has the summary, category icon, website name (Pune PMC), date and time, ticket number and a state chip: Drafted, Filing, Needs you, Filed or Failed.  
2. She taps the pothole row. The detail screen shows the full complaint text, the photo, the location on a map, the department, the exact details submitted, and an activity log (Confirmed 8:42 am, Account created on PMC 8:43 am, Submitted 8:45 am, Filed 8:45 am).  
3. Under Portal login she sees the PMC website, her username and password, each with a Copy button, and an Open website button. A note says the login is hers to keep and use directly on the portal.  
4. If a complaint is in Failed, the detail screen shows the reason in plain words and Retry and Cancel buttons.

**What the user sees.** One list, one detail screen, nothing hidden. Whatever the agent did on her behalf appears in the activity log.

### Story 6: When the portal does not allow what the user asked

**Who.** Rohan wants to report an illegal dumping spot without giving his name.  
**Goal.** Stay in control when the portal rules decide the outcome.

1. He says he wants to stay anonymous. The portal for his city does not allow anonymous complaints.  
2. The read-back card shows a notice: "This portal needs your name. We cannot file anonymously here." Two buttons: File in my name, Cancel. Nothing is filed yet.  
3. He taps File in my name and the flow continues as in Story 3\. If he taps Cancel, the complaint is kept as Drafted and nothing is sent.

**What the user sees.** A clear notice at the confirm step, never a surprise after filing. Where a portal does allow anonymous filing, the card shows "Filed anonymously" instead.

## Functional requirements

Each requirement has an acceptance test.

| ID | Requirement | Acceptance test |
| :---- | :---- | :---- |
| F1 | Push-to-talk voice capture from the phone microphone, with noise suppression, in the user's language, transcribed with the speech-to-text provider (Gemini in development, Sarvam in production) | A 20-second note in the supported languages produces a transcript the user can read and edit |
| F2 | Google Gemini (free tier) in development and the OpenAI API in production turn the transcript into a structured complaint: category, short summary, severity, location text, the user's own words | Output validates against a fixed schema every time |
| F3 | Read-back: the app speaks the complaint with the text-to-speech provider, and the user confirms or re-records | Nothing is filed before an explicit confirm |
| F4 | Location auto-filled from the phone GPS or a map pin, reverse geocoded to ward and pincode with Google Maps | The complaint carries a pin and an address |
| F5 | Photo taken with the phone camera or picked from the gallery, attached to the complaint and uploaded to the portal where the form accepts one | The portal receives the photo, or the user is told it was not accepted |
| F6 | User profile with name, mobile number and email, stored once with consent and used to fill portal forms | The user can view, edit and delete the profile |
| F7 | The app picks the official portal for the complaint's location and category and shows its name before the user confirms | The user sees the website name on the confirm screen |
| F8 | Identity: the user's real name by default. Anonymous only on request and only where the portal allows it | See Filing agent rules |
| F9 | Background filing: after confirm, the app says the user can close it, and the agent files with the app closed | A complaint reaches Filed with the app closed |
| F10 | OTP by notification: when a portal sends an OTP to the user's mobile number, the app sends a push notification. The user can reply with the OTP in the notification or open the app's dedicated OTP screen and enter it there. Android SMS autofill is a zero-tap option when the user grants its consent prompt. | The OTP is used once and is not stored |
| F11 | CAPTCHA by the user: the agent stops and notifies the user. For an image CAPTCHA the user sees a screenshot in the app and speaks or types the answer; for reCAPTCHA the user completes it in a live view of the session shown in an in-app webview | Every CAPTCHA answer comes from the user |
| F12 | Portal account creation: if the portal requires an account, the agent creates a unique username and a strong random password on its own, using the user's real name, mobile number and email | The account exists on the portal and the credentials are saved to the user's record |
| F13 | Credential handover: after filing, the user sees the portal website, username and password in the app. Notifications never contain the password | The user can copy the login from the app, and the notification says only that a login is waiting |
| F14 | Completion notification when the complaint is filed, with the ticket number if the portal shows one, or a failure notice with the reason | A notification arrives within one minute of the portal's confirmation |
| F15 | My complaints: each complaint with its website, date, ticket number and state | The list shows every complaint the user has confirmed |
| F16 | Activity log per complaint in plain language, with live step-by-step progress while the app is open | Each step appears in the activity log; show a live text feed while the app is open |

## Filing agent rules

The agent files only what the user confirmed, only with details the user gave it, and stops whenever a portal needs a human.

| Situation | Agent behaviour |
| :---- | :---- |
| The user did not ask for anonymity | Files with the user's real name, mobile number and email from their profile |
| The user asked for anonymity and the portal has an anonymous option | Uses the portal's own option |
| The user asked for anonymity and the portal has none, or requires an account to file | Tells the user it is not allowed, offers to file in their name or not at all, and files nothing until they choose. It never enters a made-up name, number or email |
| The portal requires an account | Creates a unique username and a strong random password that meet the portal's rules, using the user's real name, mobile number and email. A password is never reused on another portal |
| The portal asks for an OTP, including at account signup | Pauses, notifies the user, waits. The OTP is held in memory, used once and deleted |
| The OTP expires before the user answers | Requests a new OTP once. If that also lapses, marks the complaint Needs you and notifies the user |
| The portal shows a CAPTCHA | Stops and notifies the user. For an image CAPTCHA the agent shows a screenshot and the user speaks or types the answer. For reCAPTCHA the user completes it in a live view of the session shown in an in-app webview. The agent never solves a CAPTCHA itself. |
| The portal sends a verification link to the user's email | Stops and notifies the user to verify it, because the agent has no access to their email, then continues |
| The complaint is filed on a newly created account | Saves the credentials, encrypted, to the user's record and notifies the user that a login is waiting in the app. The password is not in the notification |
| A later complaint on the same portal | Logs in with the saved account. A CAPTCHA at login goes to the user |
| The portal is unreachable, rejects the session or its form has changed | Retries at most twice (proposed), then marks the complaint Failed with the reason and notifies the user |
| The portal asks for anything else only a person should do | Stops and notifies the user |

**Consent.** On first use the user agrees that the agent may act for them on named official portals with the details in their profile, including creating an account on a portal in their name. Each complaint is confirmed separately, and the confirm screen shows the name, mobile number and email that will be submitted.

**Department choice.** Some portals route unreliably: in testing on Karnataka iPGRS a pothole and a streetlight were routed to BDA, and a sewage complaint got the wrong sub-category. The agent chooses the department itself, shows the choice on the confirm screen, and lets the user change it.

## Notifications and My complaints

Notifications are how a user who has closed the app is brought back at the moments that need them, so the app asks for notification permission during onboarding and warns the user if it is off.

| Notification | When it is sent | What the user can do |
| :---- | :---- | :---- |
| OTP needed | The portal sent an OTP to the user's mobile number; the app sends a push notification | Reply with the OTP, use Android SMS autofill with consent, or open the app's OTP screen |
| CAPTCHA needed | The portal shows a CAPTCHA | Read the characters from a screenshot, or complete reCAPTCHA in the live view |
| Decision needed | The portal does not allow anonymous filing | File in their own name, or cancel |
| Complaint filed | The portal confirmed the complaint | Open My complaints to see the ticket number and any new portal login |
| Needs attention | Filing failed or timed out | Open the reason and retry or cancel |

Entering the OTP directly in the notification depends on Android's inline reply support in the notification library, which must be verified. If it does not work, the notification opens a short OTP screen.

**My complaints** lists every confirmed complaint, newest first. Each row shows the summary, category, the website it was filed on, date and time, ticket number if the portal gave one, and a state: Drafted, Filing, Needs you, Filed or Failed. Opening a row shows the full complaint, the photo, the details submitted, the activity log and, where the agent created a portal account, its website, username and password, which the user can copy.

## Privacy, legal and platform constraints

The product shares the user's real identity with authorities by design, so consent, minimal storage and deletion matter more than usual. This section is a design position, not legal advice, and a lawyer should review it before launch.

* **Identity and consent.** The user is told on first use, and again on each confirm screen, which name, mobile number and email will be submitted to the portal.  
* **Stored profile.** Name, mobile number and email are stored to fill forms, and the user can view, edit and delete them. Under the DPDP Rules 2025 the product acts as a data fiduciary: notice and consent, purpose limitation, and deletion on request.  
* **OTP.** Held in memory only, used once, never written to the database or logs.  
* **Portal sessions.** Each complaint runs in its own isolated browser session on the server, which is destroyed after filing. When a portal needs an account, the agent generates a unique username and a strong random password for it. They are stored encrypted, shown to the user only inside the app and never in a notification, and deleted when the user deletes the account or the profile.  
* **Audio, photos, location.** Audio is deleted after transcription unless the user keeps it. Photos are stored so the user can see them in My complaints. Location is used only for the complaint.  
* **Portal terms.** Not yet reviewed for any portal. A portal's terms may restrict automated filing, so each portal is reviewed before it is added.  
* **Server location. The national coverage map found 4 channels that block cloud or offshore automation. The filing worker is hosted in India, and each portal is tested from there.**  
* **Government approval. Launch needs no government approval: the agent files the user's own complaint as their authorized representative, with their consent. An official channel with an authority remains a later option.**  
* **Google Play.** The policies for apps that act on other websites, and the Data Safety form, are read before release.  
* **Keys. API keys for the LLM, speech and Maps providers never ship in the app.**

## Architecture and tech stack

The filing worker runs on the server so a complaint can finish after the user closes the app. If the user keeps it open, the app shows a live text feed of the agent's steps, such as opening the portal, filling in user information and submitting. When the agent needs the user, it writes a Needs you step to the log, and the backend sends the push notification. The phone holds no portal session.

| Component | Role |
| :---- | :---- |
| Expo app on the phone | Voice capture, confirm and read-back, OTP and notifications, My complaints |
| Supabase Edge Functions | TypeScript backend for app APIs, secure provider calls and push notifications |
| Supabase | Postgres, Auth and Storage for users, complaint photos and complaint/step records; Realtime updates |
| Filing agent worker | One browser per complaint; pauses for OTP or CAPTCHA |
| Speech provider | Gemini in dev, Sarvam in production |
| LLM provider | Google Gemini free tier in development; OpenAI API in production, behind the same provider adapter |
| Google Maps | Reverse geocode, map |
| Official portals | Karnataka iPGRS first, others after testing |

The stack, layer by layer.

| Layer | Choice | Note |
| :---- | :---- | :---- |
| App | Expo (React Native, TypeScript), built with EAS for Android | Native mic, camera, GPS, push notifications and Android SMS OTP autofill |
| Notifications | Expo Notifications, delivered through Firebase Cloud Messaging on Android | Inline reply support must be verified; the app also has a dedicated OTP screen |
| Speech | Speech-to-text and text-to-speech behind a provider adapter | Development uses Gemini (audio input) and on-device Android text-to-speech; production uses Sarvam (Saaras v4 \+ Bulbul), with Deepgram as fallback |
| LLM | Google Gemini free tier in development; OpenAI API in production, behind the same provider adapter | Output validated against a fixed schema |
| Data | Supabase Postgres, Auth, Storage and Realtime | Row-level security so each user sees only their complaints |
| Backend | Supabase Edge Functions (TypeScript) for the backend API | Holds all API keys |
| Filing worker | Node.js Playwright worker driving an isolated browser per complaint, cloud-hosted in India where possible | Use a hosted browser service such as Browserbase where its available region fits; otherwise run the worker in an India region. Live view for CAPTCHA is shown in the in-app webview |
| Maps | Google Maps SDK and geocoding | Key restricted to the app's package name |
| Credential store | Portal usernames and passwords encrypted with a key held outside the database | Shown to the user only inside the app; key management to be chosen |

## Success metrics

The first measure is speed to a confirmed complaint. The rest need a baseline from real filings before a target is meaningful.

| Measure | Target | How it is measured |
| :---- | :---- | :---- |
| Time from first word to confirmed complaint | Under 2 minutes (median) | App timestamps |
| Confirmed complaints that reach Filed | Set after the first 20 real filings | Complaint states |
| OTP entered within the portal's validity window | Set after the first 20 real filings | Time from OTP notification to entry |
| Complaints with a ticket number captured | Set after the first 20 real filings | Complaint records |
| Transcript usable without edits | 8 of 10 test notes per supported language (proposed) | Team test with recorded samples |
| Category matches a human label | 8 of 10 test complaints (proposed) | Team test against hand labels |

Later measures: complaints filed per active user, and the share of filed complaints the user marks as still not fixed.

## Risks and assumptions

The largest risk is that a portal blocks or restricts a server-side agent, so each portal is tested with a real filing before it is added.

| Risk | Effect | Mitigation |
| :---- | :---- | :---- |
| A portal's terms restrict automated filing | The portal cannot be supported | Review terms before adding a portal; seek an official channel with the authority later |
| The portal blocks the server's session or refuses foreign servers | Filing fails | Host in India, test per portal, notify the user of the failure |
| The portal changes its form | The portal script breaks | Per-portal scripts with a regular automated check |
| The OTP window is shorter than the user's response time | Filing times out | One re-request, then Needs you; clear notification |
| Notifications are off or delayed, for example by battery settings | The user misses an OTP | Permission check at onboarding, an in-app banner, and Needs you in My complaints |
| The user's real identity reaches the authority | Privacy exposure | Explicit consent, confirm screen shows what is submitted, deletion on request |
| Many near-identical reports from different users | A portal may treat them as duplicates or spam | Watch outcomes after the first real filings and revisit if portals flag them |
| The portal routes to the wrong department | The complaint reaches the wrong office | The agent chooses the department and the user can change it |
| Speech recognition fails on noisy audio or dialects | A wrong transcript | The user reads and edits the transcript before the complaint is built |
| Stored portal credentials are leaked | Someone gains access to the user's portal accounts | Encrypt with a key held outside the database, show only in the app, delete on request |
| A portal sends an email verification link | The agent cannot open the user's email, so filing stalls | Notify the user to verify, then continue; mark Needs you if it is not done |
| A portal limits or flags accounts created by an agent | Account creation fails or the account is blocked | One account per user per portal, reused for later complaints; review terms per portal |

- [ ] 