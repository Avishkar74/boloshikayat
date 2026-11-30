# Bolo Shikayat: Gaps and Improvements for the Scaler x Wispr Flow Hackathon

Source: five parallel read-only code audits of `Avishkar74/boloshikayat` (main @ a3aea5b), 30 Nov 2026.
Nothing was run or tested live; findings come from reading code and docs. File:line references are from that commit.
Effort: S = under half a day, M = 1-2 days, L = 3+ days. P0 = fix before demo, P1 = strongly recommended, P2 = nice to have.

## 0. Summary

The app already does more than the brief assumes: 23 languages, onboarding, Needs-You screen, Expo and Web Push, a
portal-OTP relay, an admin dashboard, and a dry-run filing worker. The real gaps are:

1. **Google Maps is not integrated.** Leaflet/OSM in a WebView; no address search; no ward detection; reverse geocoding is unreliable in India.
2. **App sign-in OTP does not exist.** Users are anonymous Supabase users. Only the *portal* OTP relay is built (practice mode).
3. **Portal OTP can be lost silently** and reported as sent.
4. **Push notifications are not production-wired** (no `expo-notifications` plugin, no projectId, no FCM, dead tokens never cleaned).
5. **No LLM/STT cost guard**, which is the most likely demo failure (free-tier quota).
6. **The UX is slow to first value** (about 14 taps of onboarding) and the voice flow has several dead ends.
7. **Filing is a dry run by design.** The demo must frame this clearly or it reads as fake.

## 1. Maps and location (Google Maps)

Current: Leaflet 1.9.4 + OSM tiles loaded from unpkg inside a WebView (native) or iframe (web) (`mapHtml.ts:8-12`, `MapPicker.tsx:19`, `MapPicker.web.tsx:26`).

Gaps
- Location fetch returns `null` on any failure; permission denial is silent; no retry, no Open Settings, no manual address entry (`location.ts:15-21`, `report.tsx:50,219`).
- `getLastKnownPositionAsync` with a 5 min max age can return a stale position (`location.ts:11`). No accuracy check.
- Reverse geocoding uses the platform geocoder: unavailable on web, unreliable in India, often returns Plus Codes (`location.ts:29`, `docs/AGENT.md:265`).
- No ward or district detection in the app. The worker matches ward by searching the address text (`form.ts:73-87`); a ward-less address fails with `ipgrs_ward_officer_not_found` (`filer.ts:89-90`) after the user already confirmed.
- Routing trusts the geocoder city, then a 30 km radius around Bengaluru (`portals.ts:28,44-45`). Hosur, Ramanagara and Anekal can misroute.
- Map start point is set once; if GPS arrives late the pin does not follow (`MapPicker.tsx:14`).
- Web iframe messaging posts to `'*'` and the listener does not check origin or source (`mapHtml.ts:15`, `MapPicker.web.tsx:14-19`).
- Blank map when offline; OSM public tile server is flagged in code as not launch-safe (`MapPicker.tsx:7-9`).
- PRD F4 already specifies Google reverse geocode to ward and pincode; the code does not do it.

Plan
- **Server proxy (recommended):** new Edge Function `geocode` calling Google Geocoding API and Places API (New) Autocomplete with a server key; cache by rounded lat/lng; return address, city, pincode, sublocality, ward. Keeps the key out of the bundle.
- **Map display:** `react-native-maps` with `PROVIDER_GOOGLE` on Android (key in `app.json` `android.config.googleMaps.apiKey`); Maps JavaScript API on web (referrer-restricted key); keep the `MapPicker` / `.web.tsx` split.
- **Needs a development build** (`eas build --profile development`): the Google key config is not applied in Expo Go. The current WebView map works in Expo Go, so this is a new requirement for the team.
- **Routing:** replace the 30 km radius with a BBMP/GBA polygon test in `shared/src/portals.ts`.

| Pri | Item | Files | Effort |
|---|---|---|---|
| P0 | Location failure states, retry, Open Settings, fresh fix with accuracy | `location.ts`, `report.tsx` | M |
| P0 | `geocode` Edge Function (Google, cached, auth + rate limit) | `supabase/functions/geocode/` | M |
| P0 | Polygon routing instead of 30 km radius, with tests (Hosur, Ramanagara, Anekal) | `shared/src/portals.ts` | M |
| P1 | Google map in `MapPicker` (native + web); fix start-point and origin checks | `MapPicker*.tsx`, `mapHtml.ts` | M-L |
| P1 | Address search (Places Autocomplete, session tokens, Bengaluru bias) | new `AddressSearch` | M |
| P1 | Maps keys in config, dev-client profile | `app.json`, `eas.json` | S |
| P1 | Add `pincode`, `ward`, `accuracyM` to `GeoLocation` plus migration | `shared/src/complaint.ts` | S |
| P2 | Worker uses stored ward and boundaries, not text matching | `form.ts`, `filer.ts` | M |
| P2 | Offline "map unavailable, address saved" state; update docs | various | S |

## 2. Notifications

Exists: Expo push (`push.ts`), Web Push with VAPID and service worker (`push.web.ts`, `sw.js`), in-app Needs-You banner (realtime). The worker sends needs-info, OTP, done and failed pushes (`notify.ts`, `runner.ts`).

Gaps
- Dead tokens are never removed (Expo `DeviceNotRegistered`, web 404/410). `push_tokens` has no `updated_at`, `last_seen` or `disabled` column; upsert uses `ignoreDuplicates` so stale rows never refresh; tokens are not bound to one user.
- Expo per-ticket errors and receipts are ignored (`notify.ts:141`), so FCM credential errors pass silently. `Promise.all` lets one bad web subscription fail the whole batch; `JSON.parse(t.token)` can throw.
- `app.json` has no `expo-notifications` plugin, no `extra.eas.projectId`, no `googleServicesFile`, no notification icon. `enablePush` returns `true` when there is no projectId, so the UI says notifications are on when no token exists (`push.ts:29-32`).
- A cold-start tap on a notification is lost (`getLastNotificationResponseAsync` is never called, `push.ts:43-57`).
- OTP push has no short TTL or high urgency (web TTL is 1 h).
- One Android channel only; web `tag` collapses an OTP push into a "needs info" push (`sw.js:107`); no `collapseId` on native.
- No push for "no answer, we stopped" or for a failure reason. Resend email fallback from TRD 8.1 is not built. No real "filed with ticket number" push (dry run).
- `notify.ts:182` reads i18n JSON via a relative path into the app folder; the worker Docker image must include it or messages fall back to English or the raw key.
- `VAPID_SUBJECT` defaults to `mailto:admin@bolo.test`, which push services may reject. `docker-compose.yml:14` hard-codes a default public key that only works with the matching private key.
- `sw.js` has no `pushsubscriptionchange` handler and no try/catch around `event.data.json()`.

| Pri | Item | Effort |
|---|---|---|
| P0 | Parse Expo tickets, delete dead tokens, `Promise.allSettled`, guard `JSON.parse` | S |
| P0 | Add `expo-notifications` plugin, `projectId`, `googleServicesFile`; make `enablePush` honest | S |
| P0 | Handle cold-start taps; short TTL and high urgency on OTP push | S |
| P1 | Token `updated_at`/`last_seen`, refresh on launch, remove on sign-out, bind to user | M |
| P1 | Separate Android channels (OTP vs status); distinct web tag per event; native `collapseId` | S |
| P1 | Failure-reason push and "no answer" push; Expo receipt polling; Settings deep link on denial | S-M |
| P2 | Resend email fallback; `notifications_log`; `pushsubscriptionchange`; iOS APNs | L |

## 3. OTP and authentication

There are two separate OTPs.

**App sign-in (not built).** Users are anonymous via `signInAnonymously()` (`supabase.ts:204-210`). No SMS provider is configured, no phone link, no login or recovery. Clearing app data loses the user and every complaint. TRD 5.2 plans Firebase Phone Auth as "Phase 3, not built".

**Portal OTP (built, practice only).** Worker opens a public Realtime channel `otp-<uuid>`, creates an info request, pushes, and polls. The app calls `send-otp`, which broadcasts the OTP and marks the request answered. A DB constraint keeps the OTP out of the database. Send OTP and Submit on the portal are never clicked.

Gaps
- **P0: lost OTP reported as success.** Realtime REST returns 2xx with zero subscribers, so `send-otp` marks the request answered even if the worker timed out or crashed. No worker ack. A second attempt returns 409, so there is no retry (`send-otp:46-56`).
- Stale `otp_channel` after a worker crash; re-claim leaves the old channel and open request, and a retry opens a duplicate request (`needs_you_requests.sql:106-109`).
- No wrong-OTP retry, no resend, no re-request on expiry (TRD.md:294 promises one). Only the first channel message is consumed (`citizen.ts:64`). Wait is 15 min (`main.ts:42`), longer than real portal OTP expiry.
- `send-otp` check-then-act is not atomic: a double tap sends two broadcasts. `NeedsYouCard` answers requests sequentially, leaving partial state on failure.
- No per-user rate limit on `send-otp` or on complaints per day.
- Public channel secrecy rests on the 122-bit name; `otp_channel` is readable by the owner and by admins (table-wide grant).
- Practice OTP accepts 4-8 digits while the copy says 5 (`^\d{4,8}$`).
- Mobile and father's-name answers are stored in plaintext and reused across complaints (`needs_you_requests.sql:122-125`).

| Pri | Item | Effort |
|---|---|---|
| P0 | Worker acks OTP receipt; `send-otp` reports success only after ack (or check presence and return 409/502) | M |
| P0 | Atomic `UPDATE ... WHERE status='open' RETURNING` before broadcast; expire stale channel on timeout; clear `request_closed` / `worker_unreachable` messages | S-M |
| P1 | Resend and wrong-OTP loop (reopen request, N attempts); per-user rate limits; align wait with portal expiry | M |
| P1 | **Phone sign-in:** Supabase Auth phone, upgrading the anonymous user in place with `updateUser({phone})`, plus a login/recovery flow | M-L |
| P2 | Realtime private channels with policies; column-level grant hiding `otp_channel`; send-otp race tests; minimize stored PII answers | M |

SMS provider options for sign-in: Twilio Verify (Account SID, Auth Token, Verify Service SID); MSG91 via a Supabase Send-SMS hook (needs DLT Principal Entity ID, sender ID, template ID, authkey); or Firebase Phone Auth as in the TRD (Blaze plan). For India, DLT registration can take days, so decide this first.

## 4. UI and UX flow

Flow: landing (web) or direct (native) -> onboarding (6 steps, about 14 taps) -> Report chat (mic or text) -> ReadBack card -> Confirm -> Done -> Complaint detail (live steps, Needs-You card).

Gaps
- Onboarding puts a required profile (name, mobile) and 4 permission screens before any value (`onboarding.tsx:199-200`). A judge arriving from the web landing page hits all of it (`Landing.tsx:23`).
- Voice: denied mic hides the button with no Open Settings or retry (`report.tsx:169-171`); no timer, level meter or cancel; silent auto-send at 28 s (`recorder.ts:11`); `onMic` has no try/catch (`report.tsx:96-110`); a failed voice send drops the audio with no Retry; no "Transcribing..." text; TTS is silent when the device has no voice for the language (`report.tsx:27-32`), which undercuts the voice-first claim.
- ReadBack fields are not editable (PRD:97 promises editable department); no "redo"; an out-of-area user only learns "not supported" after Confirm (`report.tsx:253`).
- The ticket number is not shown on the detail screen, no copy or share (`[id].tsx:357`). The activity log is a dot list, not a timeline.
- Done copy says "practice run: we stop before submitting" (`en.json:32`), which undersells the result.
- States: complaints list error has no retry (`complaints.tsx:32,39`); detail load errors are swallowed so a bad id spins forever (`[id].tsx:329`); no offline handling anywhere.
- Accessibility: most Pressables lack labels; fixed fonts, 13 px small text; 24 px remove-photo target (`PhotoPicker.tsx:54`); no live region for chat bubbles; reduced motion ignored.
- RTL: Urdu, Kashmiri and Sindhi render LTR (no `I18nManager`/`dir`; `onboarding.tsx:283` forces left alignment).
- i18n: 23 files are complete but machine-generated (`scripts/translate-i18n.ts`); consent, legal and error strings are not human-reviewed, riskiest for ks, sat, mni, brx, doi, sa, mai. `needsYou.option.<label>` keys depend on English portal labels (`NeedsYouCard.tsx:201`).
- Landing has no screenshots, video or demo link.

| Pri | Item | Effort |
|---|---|---|
| P0 | Large copyable ticket block on Done and detail, plus Share | S |
| P0 | "Try demo" fast path: skip onboarding, defer profile and permissions to just-in-time | S |
| P0 | Voice polish: timer, level meter, cancel, "Transcribing...", Retry, Open Settings, try/catch | M |
| P0 | Reword "practice run" copy as an outcome | S |
| P1 | Vertical status timeline with timestamps; scripted offline demo mode and "Watch a demo" on landing | M |
| P1 | RTL for ur, ks, sd; offline banner with retry; out-of-area pre-check before recording | S-M |
| P1 | Accessibility pass (labels, 44 px targets, large text, live regions) | M |
| P2 | Landing screenshots, GIF or video, QR to APK; native-speaker review of top-5 languages and label the rest beta; Sarvam server TTS; editable ReadBack | M-L |

## 5. Backend, worker, security, testing

Gaps
- **P0: no LLM/STT cost guard.** `verify_jwt` is satisfied by free anonymous sign-in. `converse` has no per-user or per-IP quota or daily cap (`converse/index.ts:27-43`); a turn can carry about 160 KB of history, plus a retry (`complaintAgent.ts:71`). Gemini free-tier exhaustion is the realistic demo failure, and it returns "not understood" instead of a 429.
- P1 stuck job: a job that crashes on its last attempt with an expired lease is never reclaimed and the complaint stays `filing` forever; no reaper (`core_schema.sql:304-324`). The lease is only renewed while waiting for the user.
- P1 cancel/release race: `worker_release_job` has no status guard (`core_schema.sql:363-366`), so a cancelled job can flip back to `queued`.
- P1 selector fragility: fixed sleeps and `networkidle` (`filer.ts:40,63,86,97`); live portal changes are only caught by re-recording, which must be done from an Indian IP. Worker runs on one machine, no health check.
- Single portal (Karnataka iPGRS). `confirm_complaint` rejects everywhere else, which is correct for a demo.
- Dry-run boundary is solid (three layers: `runner.ts:117`, `filer.ts:102`, `filing_jobs.mode` default).
- "Edit own drafts" RLS allows updating any column of a draft, including `ticket_number`, `failure_reason`, `portal_id`.
- Admin: SELECT-only but no audit log, no MFA, same auth pool as anonymous users; seed admin `admin@bolo.test` / `bolo-admin-local` is local-only, so confirm `seed.sql` never ran on the hosted project. All user PII and conversation text is readable by admins; mobile numbers are plaintext.
- `delete_my_data` does not delete the `auth.users` row, relies on the client to remove storage files, and there is no retention job. Consent text should mention third-party processing (Sarvam, Gemini).
- CORS is `*` on both functions (low risk with bearer JWTs). `send-otp` has no attempt limit.
- Tests: no tests for `send-otp`, `converse/index.ts`, `queue.ts`, `main.ts`, `notify.ts`; no pgTAP for `info_requests`, `answer_info_request` or the worker RPCs (verify); no concurrent-claim test (verify); no app UI tests. CI installs `vercel@latest` unpinned.
- Cannot be tested without keys or network: real LLM and STT quality, live iPGRS (India IP), push (VAPID, FCM), hosted Supabase and Vercel, the voice path on the emulator (needs the `injectAudio` hack, DEVELOPMENT.md section 7).
- Docs drift: Node 24 vs `>=22.18`; pgTAP count 20 vs `plan(28)`.

| Pri | Item | Effort |
|---|---|---|
| P0 | Per-user daily cap and size caps on `converse`; return 429 with a friendly message | S-M |
| P0 | Hosted-project checklist: anonymous sign-in on, both API keys set, admin row exists, both functions deployed | S |
| P0 | Pre-record or pre-fill a run as a fallback if iPGRS is slow or down; India laptop stays online | S |
| P1 | Reaper for expired leases; guard `worker_release_job`; pgTAP for both | M |
| P1 | pgTAP for needs-you RPCs; tests for `send-otp` and `converse`; attempt limit on `send-otp` | M |
| P1 | PII: delete `auth.users` and storage on delete, retention job, consent wording | M |
| P1 | Replace fixed sleeps with element waits | M |
| P2 | Column-level grants on drafts; admin MFA and audit log; narrow CORS; pin vercel; align docs; Windows setup script | M |

## 6. Requirements to start working

**Machine (Windows)**
- Node 24 (repo requires >=22.18), npm, Git
- Docker Desktop with WSL2, running
- Supabase CLI **2.106.0** (pinned; v3 breaks the config)
- Playwright Chromium for the worker: `npx --workspace worker playwright install chromium`
- An Indian IP or VPN to reach the live iPGRS portal (fixtures replay without it)
- Web-first is the pragmatic path. For an Android build you also need Android SDK, JDK 17+, an emulator image, Windows long paths enabled, and CMake 4.1.2 (`app/README.md:16-22`). Google Maps on native needs a development build.

**Accounts and keys**
| For | Needed |
|---|---|
| AI + voice (have) | `GEMINI_API_KEY`, `SARVAM_API_KEY` in `supabase/functions/.env` |
| Hosted Supabase | project access (URL, publishable key, service role), ability to deploy functions and set secrets, run migrations (`supabase migration repair` first; hosted version ids differ from the files) |
| Google Maps | Google Cloud project with billing and a budget alert; Maps SDK for Android key (package `com.boloshikayat.app` plus SHA-1 for debug, EAS and Play signing); Maps JavaScript API key (referrer-restricted); a server key for Geocoding and Places (stored as a Supabase secret) |
| Android push | Expo/EAS account (`eas init` for projectId); Firebase project with Android app `com.boloshikayat.app`, `google-services.json`, FCM V1 service-account key uploaded through `eas credentials`; optional `EXPO_ACCESS_TOKEN` |
| Web push | VAPID pair from `npx web-push generate-vapid-keys`; public key in `EXPO_PUBLIC_VAPID_PUBLIC_KEY`, both keys and a real `mailto:` in `worker/.env`; HTTPS (Vercel) |
| Phone sign-in OTP | Pick one: Twilio Verify, MSG91 (DLT registration needed for India), or Firebase Phone Auth (Blaze) |
| Worker | `WORKER_JWT` minted with `SUPABASE_JWT_SECRET` (`worker/scripts/mint-worker-token.ts`), publishable key |
| Deploy | Vercel project and token (web), GitHub secrets for `deploy-web.yml` |
| iOS (only if wanted) | Apple Developer account, APNs key; not planned today |

**Run sequence (PowerShell)**
1. `npm install`
2. `supabase start`
3. Env file is already at `supabase\functions\.env`
4. `npm run functions:serve`
5. Copy `worker\.env.example` to `worker\.env`, take the publishable key from `supabase status`, mint the worker JWT
6. `npm start --workspace worker` (or `docker compose --profile worker up --build`)
7. Web: `docker compose up --build` serves http://localhost:8080 but points at the **hosted** Supabase by default; set `EXPO_PUBLIC_SUPABASE_URL` and the key in `.env` to use the local stack. Or `npx expo start --web` in `app`.
8. Admin at `/admin` with the local seed admin after `supabase db reset`
- Worker container reaches local Supabase at `host.docker.internal:54321`; the Android emulator uses `10.0.2.2:54321`.

**Decisions for the team before building**
1. Is phone sign-in in scope? It is the largest item and needs an SMS provider (DLT lead time in India). If not, keep anonymous users and show the portal-OTP relay as the OTP story.
2. Google Maps provider split: server proxy for geocoding and search (recommended) vs client-side keys.
3. Android dev build vs web-only demo. Web-only skips the Maps SDK and FCM setup but cannot show native push.
4. Demo framing for the dry run: "prepared on the portal, stops before submit" must be stated up front.

## 7. Suggested build order (about 3 days of work for 2 people)

1. P0 cost guard, hosted checklist, demo fallback (same day).
2. Ticket block, demo fast path, voice polish, copy fix.
3. `geocode` function, polygon routing, location failure states, then Google map and address search.
4. Push config and token cleanup; OTP ack and atomic send.
5. Phone sign-in if approved; stuck-job reaper; tests; RTL and accessibility; landing demo video.

## 8. Handling notes

- The Gemini and Sarvam keys were pasted in plain chat. Rotate them after the hackathon, and never commit them. `supabase/functions/.env` is gitignored.
- Audit limits: no code was executed; some agents did not read every file (OTP and backend agents noted partial reads); claims marked "verify" need a quick check; Google Maps pricing and Expo Go behavior were not checked live.
