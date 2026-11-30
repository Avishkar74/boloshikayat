# Bolo Shikayat: Agent 2 (UX / product / human factors) independent audit, Phase 1

Branch audited: `main` @ ebed06b (worktree `/tmp/audit-ux`, nothing in `/home/claude/bsrev` touched).
Method: web export served statically; Chromium (Playwright 1.65) at 390x844, 360x640, 320x568 and 1440x900; every network call stubbed (Supabase auth/REST/functions/realtime, Photon, tiles, storage). Fixtures: a signed-in email user and complaints in every state (drafted unsupported, drafted supported, queued filing, filing, needs_you info / otp / submit_approval, filed rehearsal, filed live, failed, submit_outcome_unknown). Shots in `/tmp/audit-ux-out/shots/` (165 files; contact sheets `sheet-*.png`). Scripts and raw JSON (a11y trees, tab walks, target sizes) are in `/tmp/audit-ux-out/*.mjs` and `*.json`.

## 0. Evidence vs assumption

**Observed (rendered, with the stubs above):** all layout, copy, state, focus, target-size, accessibility-tree, RTL, reduced-motion, offline and error findings below.
**Computed:** contrast ratios from the token palette; translation staleness by diffing `app/src/i18n/*.json` against `en.json`.
**Not observed (assumption):** real Android build, real screen-reader speech, real Sarvam/Gemini/worker behaviour, real map tiles (my tile stub is a fake image, so the map pictures in the shots are not what users see), the live production site, whether the production worker is in rehearsal mode (taken from `docs/HANDOFF.md`; the UI strings confirm rehearsal is a real, user-visible mode). No users or personas were invented; I only reason about the user described in the PRD (urban Android user who prefers speaking).
Harness notes: the app treats anonymous Supabase sessions as "guest" (`lib/account.ts`), so I used an email user. One of my test coordinates (12.9719, 77.6412) fell in a gap of the ward polygons and was treated as "not Bengaluru"; I moved the test point to 12.9784, 77.6408 (finding M6).

---

## 1. Product and user understanding

- **What it is (evidence: PRD, README, landing):** a voice/text civic-complaint assistant for India. An LLM drafts the complaint, the user checks it on a read-back with a map, and for exactly one case (pothole in Bengaluru, `ASSISTED_CATEGORIES = ["pothole"]`) a Playwright agent fills the Karnataka iPGRS form, shows every filled value, asks permission, takes an OTP, and submits. Everything else (garbage included) is saved and handed off: the user files it themselves on a portal.
- **Intended user (PRD, stated):** urban Android user who would rather speak than type and has never filed, or gave up. The deployed surface today is the web build; Android has not been rebuilt.
- **Most important goal:** "report a problem in under two minutes and know it is filed." The thing the user must be able to answer at every moment is: *who is acting right now (me / the agent / the portal), what happens next, and has anything reached the government?* The product's core trust promise rests on that, and it is the weakest part of the UI.
- **Frequent use:** Report (rare, event-driven), then coming back via notification or My complaints to answer questions and give the OTP (the high-stakes, repeated interaction).
- **Where confusion happens (all reproduced, see section 3):** the confirm step; the saved screens; the "Needs you" banner; queued-with-no-worker; unsupported categories; the failed state; the language coverage.

## 2. UX assessment (overall)

Strengths I verified (keep these): a consistent token set and 44px-ish buttons on most screens; "Why we ask" reasons on every info request (`NeedsYouCard`); the approval screen lists every filled value plus the portal screenshot and states rehearsal vs real in plain words; the product never invents a portal ticket (reference is clearly "Bolo reference" vs "Portal ticket"); location-denied and outside-India handling is clear and offers address search; the language picker shows native scripts; RTL really flips (`dir=rtl`, header, composer, tabs).

Overall: the *mechanics* are sound and honest, but the *story* is not told. The UI is a set of correct components with no single source of truth for "where is my complaint and who is on the hook." It reads as a well-built hackathon prototype: strong plumbing, thin experience design.

## 3. Major user-journey problems (landing, onboarding, report, read-back, confirm, saved, track)

Journey as rendered:
1. Landing (promises "We file it on the official portal") -> Sign up (email/Google) -> 12 further screens before the first complaint: language, 5 demo screens, details, consent, 4 one-at-a-time permission screens.
2. Report: location card and map first, prompt below, tiny mic in the bottom bar (the Send button is clipped, F-H2). Read-back card, long, button at the bottom ("Confirm" for pothole/Bengaluru, "Save complaint" otherwise).
3. Saved screen: two different outcomes that look almost identical (a tick and the word "Saved").
4. Tracking: My complaints (list of chips) -> detail (huge reference number, tiny chip, spinner).
5. Needs you: banner over the screen + an inline card in the detail; approval, OTP, result.

Shots: `sheet-c1/c2/c3.png` (report to saved), `sheet-d1..d4.png` (list and detail states), `sheet-appr.png`, `sheet-i.png`.

---

## 4. Findings, ranked (Issue / Location / Why / User impact / Severity / Recommended solution / Priority)

### CRITICAL

**C1. The read-back never says plainly who files, and for unsupported complaints it contradicts itself**
- Location: `components/ReadBack.tsx`; strings `readback.portal`, `readback.handoff`, `readback.confirm/save`. Shots `c-m-7-garbage-readback-bottom.png`, `c-m-4-readback-bottom.png`.
- Why: for garbage the card shows "Will be filed on: Karnataka iPGRS" (a statement that the app will file it) and, in 13px muted grey, "You file this one yourself. We prepare the text." Two conflicting claims, the true one in the smallest type. The button changes label ("Confirm" vs "Save complaint") with no explanation. For the supported pothole the card says only "Will be filed on Karnataka iPGRS" (not by whom, not that the user will be asked again, not that a worker may be offline). Nothing says *why* a complaint is unsupported (not a pothole / not in Bengaluru).
- User impact: this is the owner's reported failure ("I clicked file complaint and I don't know whether the agent is filing"). The user cannot predict the outcome of the one button that matters.
- Severity: Critical.
- Fix: put a "Who files this" panel at the top of the read-back, before the details, with two fixed variants. Agent: "We will file this for you on Karnataka iPGRS. You will see everything we fill and approve before it is submitted. Takes about X minutes." Self-file: "We cannot file garbage complaints for you yet (reason). We will save it and prepare the text. You submit it on the official portal." Make the button say the action: "Confirm: we file it" / "Save and show me the portal." Replace "Will be filed on" with "Portal:" for self-file. Never show the "filing on <portal>" phrase unless the agent files.
- Priority: P0.

**C2. After confirm, nothing tells the user who is acting, what is next, by when, or whether anything reached the government; a queued job with no worker looks identical to a working one**
- Location: `components/SavedView.tsx` (`done.body`), `app/complaint/[id].tsx`, `components/TicketBlock.tsx`, `StateChip.tsx`. Shots `d-m-detail-queued-1.png` vs `d-m-detail-filling-1.png`, `c-m-5-saved-supported.png`.
- Why: SavedView asserts "We are filling your complaint on Karnataka iPGRS" at the moment of queueing. The detail screen leads with a 32px "BOLO REFERENCE BS-D0000000" block (invented by the app, no government meaning) that is larger than the status, then a 13px "Filing" chip, then an activity list; for a queued job the whole progress UI is "Confirmed" plus a spinner. There is no step indicator (queued / filling / needs you / approval / OTP / submitting / result), no actor, no ETA, no "nothing has been sent to the government yet" line, and no heartbeat, so "no worker" is indistinguishable from "worker busy." HANDOFF 5a items 2 and 3 describe exactly these gaps.
- User impact: users wait, re-submit, or abandon; trust collapses at the moment of highest anxiety (government identity, OTP).
- Severity: Critical.
- Fix: replace the top of the detail with one **Filing status** component: stepper (Queued / Filling form / Needs you / Check and approve / OTP / Submitting / Done), a single sentence "Right now: <actor> is <doing X>. Next: <Y>. Nothing has reached the government yet." Show worker liveness (heartbeat: "Agent online" / "Agent not picking up jobs, we will notify you when it does"; after N minutes show a calm "delayed" state with Cancel / "I will file it myself"). Demote the reference number to a small copy row under the status. Make the chip carry the phase, not just the DB state.
- Priority: P0.

**C3. The "Needs you" banner is an unlabelled overlay that covers content and misleads on unrelated screens**
- Location: `components/NeedsYouBanner.tsx`, mounted over all tabs in `(tabs)/_layout.tsx`. Shots `c-m-10-banner-saved.png`, `g-small-saved.png`, `d-m-list-top.png`, `sheet-desk2.png`.
- Why: absolutely positioned at top (8..64px). Measured: it hides the "My complaints" page title and the Report header (app name and language button); on the Saved screen it covers the top of the status badge (heading starts at y=152 here; the owner's phone/font scale evidently puts it on the heading). The text "We need something from you to continue your complaint." never names the complaint. When the user has *just* saved an unsupported complaint, they read it as being about *that* one. With several, "Answer" opens only the first. At 1440px it is a full-bleed 1440px strip. It is a button (role=button) with `accessibilityLiveRegion="assertive"`, so it interrupts screen-reader users on every page.
- User impact: the exact "banner partially covering 'Saved. This one you file yourself'" confusion; misattributed urgency; lost header controls.
- Severity: Critical.
- Fix: make it in-flow (reserve its height, push content down) and specific: "Reply needed: pothole on 12th Main, Indiranagar. Father's or spouse's name. [Answer]"; with several, "2 complaints need you: [Review]" opening My complaints filtered to Needs you. Suppress it on the complaint's own detail screen and on the Saved view of a different complaint, or label it. Use polite, not assertive, live region.
- Priority: P0.

### HIGH

**H0 (trust). The marketing and saved copy promise real filing while the production worker is in rehearsal mode; the disclosure appears only on the approval card**
- Location: `Landing.tsx` ("We file it on the official portal"), `done.body`, `approval.rehearsal`, `state.dryRunDone`; HANDOFF section 3/4 (worker default `SUBMIT_MODE=rehearsal`).
- Why: a rehearsal ends in state Filed with "Test run: not sent to the government" as the chip, after the user has typed an OTP stand-in. A real citizen is promised a government filing and receives a simulation.
- Impact: false belief that a grievance exists; loss of trust, possibly real-world harm if they wait for an action.
- Severity: High (Critical if the site is public in this state).
- Fix: a persistent "Test mode" label on the Saved view, status header and landing until live mode is on, or do not show Report publicly in rehearsal. Align landing claims with ASSISTED_CATEGORIES ("Pothole complaints in Bengaluru: we file for you. Other problems: we prepare the text and take you to the right portal").
- Priority: P0.

**H1. Fifteen of 23 languages show about half the interface in English, including 10 of 12 critical filing strings, and the stale "Done. You can close the app." is still the Saved title**
- Location: `app/src/i18n/*.json` (computed): as, brx, doi, gu, kok, ks, mai, ml, mni, ne, od, pa, sa, sat, sd, ur have 209-213 of 417 keys byte-identical to English (hi 7, bn 81, kn/mr/ta/te 79). Of 12 keys I checked (`readback.handoff`, `readback.save`, `handoff.saved`, `done.title`, `done.body`, `approval.*`, `needsYou.banner`, `state.dryRunDone`, `detail.unknown`) 10 are English in those 15. `done.title` there is the OLD meaning ("Done. You can close the app."), contradicting the new flow in which the user must come back for approval and OTP. Urdu shots `f-ur-2/3-*.png` show "Ward: ..." and "Accurate to about 25 m" in English inside an RTL layout.
- Why: the key-parity test checks key presence, not translation. The headline claim is 23 languages.
- Impact: a Kannada-excluded speaker of Odia/Punjabi/Urdu is told "you can close the app" and then misses the approval and OTP steps, or cannot read the approval consent.
- Severity: High.
- Fix: add a CI check that fails when a key equals English (allow-list for names), translate the filing-critical namespaces first (readback, done, handoff, needsYou, approval, state, steps, reasons), and ship an explicit "partially translated" notice in a language until coverage passes. Fix the `done.title` meaning in all languages.
- Priority: P0 for critical strings, P1 for the rest.

**H2. The Send button in the composer is cut off on a 390px phone, in every language (and at 320px)**
- Location: `components/Chat.tsx` Composer (`input` has `flex:1` but no `minWidth:0`, the row overflows). Shots `c-m-2-typed.png`, `sheet-c1.png`; measured: Hindi "भेजें" and Tamil "அனுப்பு" off-screen, English "Send" at x 374..409 on a 320 viewport.
- Why/impact: primary text-entry action partly invisible; on 320px it is off-screen. Pressing Enter works, but touch users on soft keyboards can lose the action. Also appears in the onboarding demo (`sheet-onb1.png`).
- Severity: High. Fix: `minWidth:0` on the input and flexShrink on mic/send, or an icon send. Priority: P0 (one-line fix).

**H3. The approval screen buries the decision and weakens the commit action**
- Location: `NeedsYouCard.tsx` `Approval`; `sheet-appr.png`. Measured: 2918px scroll height at 390 px; "Submit complaint" is about 1.4 screens down (after 13 fields and a 360px screenshot), then the same screenshot and the same description are repeated lower in "Prepared portal form" and "What will be filed".
- Why: "Do not submit" does not say that it cancels the whole complaint (`cancelComplaint`). After Submit the card is replaced by "Thank you. We are continuing." with no hint that an OTP will be asked next (`sheet-i.png`); the chip still says "Needs you". "Prepared portal form ... This is where the portal form stopped us" is alarming wording while nothing is wrong.
- Impact: a user at the moment of a legally meaningful action can miss or mis-tap; the decline is destructive without saying so.
- Severity: High. Fix: summary first (the 4 things that matter: what, where, your name and number, department), full list collapsible, sticky bottom action bar ("Submit to government" / "Not now, keep as draft"), label the decline with its consequence, hide the duplicate screenshot and description once approval is open, after Submit show "Approved. Next: the portal will send an OTP to ****3210." Priority: P0/P1.

**H4. Failed state is a dead end: it tells the user to fix the address but gives no way to**
- Location: `complaint/[id].tsx`; string `reasons.ipgrs_ward_officer_not_found` ("Add the area name and try again"). Shot `sheet-d3.png`. The only actions are Try again (re-runs the same data) and Cancel; there is no edit for address/location in detail. Same for `ipgrs_category_not_mapped`.
- Impact: user presses Try again, fails again, abandons. Severity: High. Fix: contextual action per failure code (Edit address / Move pin on this screen; "File it yourself" handoff for category not mapped, which already exists as PortalHandoff). Also add "Copy text and file myself" to every failed state. Priority: P1.

**H5. Entering from a notification leaves a dead Back button and no navigation**
- Location: `complaint/[id].tsx` (router.back, no fallback), tabs not shown on this stack screen. Verified: opening `/complaint/<id>` directly, "Back" does nothing (URL unchanged, `l-after-back` shot). Unknown route shows Expo's stock "Unmatched Route / Sitemap" page (`l-404.png`).
- Impact: the main re-entry path (push notification, shared link) strands the user. Severity: High. Fix: `router.canGoBack() ? back() : replace('/complaints')`; a branded not-found. Priority: P1.

**H6. Screen-reader semantics: the key updates are silent and the structure is flat**
- Location: Chat/Report (`Chat.tsx`, `report.tsx`), all screens, tab bar. From the Playwright accessibility tree:
  - Agent replies and the arrival of the read-back are not in any live region; the only live regions are the spinner and banner. Focus does not move to the read-back or the Confirm button when it appears.
  - Zero headings on Report, read-back, Saved, My complaints, Settings; on Detail only the approval card has one. Where they exist they are all level 1 (landing has four `h1`s). No `main`/`nav` landmarks anywhere. Section titles in detail/settings are plain text.
  - Tab bar names are doubled emoji: "tab '🎤 🎤 Report'".
  - `document.title` is "Bolo Shikayat" on every route (WCAG 2.4.2).
  - Three map `iframe`s (no names in the tree) are tab stops and keyboard users cannot move the pin; each language `radio` is its own tab stop (23 stops in the picker; no arrow-key group).
  - Language radios are named in English only ("Hindi") while the visible text is "हिन्दी Hindi" (WCAG 2.5.3 label in name for voice control).
  - Onboarding progress dots carry an `aria-label` on a plain View (no role), so it is not announced.
  - Landing phone mock is read as real content.
- Severity: High (WCAG 1.3.1, 2.4.2, 2.4.6, 4.1.3, 2.1.1, 2.5.3). Fix: heading roles with proper levels and a `main`; `role=log aria-live=polite` on the chat; focus the read-back title when it appears; `Stack.Screen` titles to `document.title`; hide the decorative mock; tab icons `aria-hidden` (emoji replaced by an icon set, see L1); a roving-tabindex radiogroup; mark the map `tabindex=-1` and provide an address/nudge control as the keyboard path. Priority: P1.

**H7. Motion and time pressure: reduced-motion ignored; a 28 second hard cap on a voice complaint**
- Location: `Chat.tsx` MicButton (scale loop 1.0 to 1.15), `RecordingBar.tsx`, `lib/recorder.ts` (`MAX_RECORDING_MS`), navigation `slide_from_right`. Measured with `prefers-reduced-motion: reduce`: the mic still pulses (`h.json`). The recorder shows "0:02 · 0:26 left" and auto-sends at the limit (`h-recording-normal.png`).
- Impact: vestibular discomfort (2.3.3 is AAA, but the platform setting is standard on Android); a rushed, countdown-driven first interaction for users who may be describing a complex problem in a second language (cognitive load and anxiety, not a hard failure).
- Severity: Medium/High. Fix: honour `AccessibilityInfo.isReduceMotionEnabled` (static ring instead of pulse); soften the cap: allow a longer clip chunked on the server or auto-send with a "continue speaking" option; show the limit once, not as a ticking countdown until the last 5 s. Priority: P2.

**H8. Non-text contrast and disabled-state explanations fail**
- Location: `theme.ts`. Computed: input and card border `#E8E4DB` is 1.27:1 on white and 1.19:1 on ivory (WCAG 1.4.11 needs 3:1 for input boundaries); saffron on ivory/white 2.05/2.17 (the "!" badge, the Needs you chip border, the hero "23" is 2.94 on teal); disabled primary (opacity 0.4) is 1.88:1 and the signup/consent buttons are disabled with no stated reason (`a-signup-m-invalid.png`, `b-4-consent.png`). Text contrast is otherwise good (body 13.6, muted 5.5, teal 6.0, white on teal 6.4, danger 6.2).
- Impact: low-vision and bright-sunlight users (an outdoors, phone-on-street product) cannot find form fields; users do not know why Continue is dead.
- Severity: High for inputs, Medium for the rest. Fix: border `#8A918E` or darker for inputs (about 3.2:1), a darker saffron for state edges, keep the button enabled and validate on tap with an inline reason. Priority: P1.

**H9. Touch targets and type size below standard in important controls**
- Location: measured on rendered DOM (`*.json` audits): Language button 87x35 (on every screen), landing nav links 19px high ("Sign in", "How it works", "Languages", "Source code"), consent "Read the full text" 20px, onboarding "Not now" 20px, Settings "Open phone settings" / "Show the introduction again" / "Notifications: Allow" 20px, detail "Back" 20px (hitSlop only). Tab labels are 10px; hints 13px (`k.mjs`: sizes 10/13/14/16/20/24/26 px only); all sizes are fixed px so browser text-size settings are ignored.
- WCAG 2.5.8 (24px minimum) passes only where hitSlop applies; 44px is the stated target in the code and is not met.
- Severity: Medium. Fix: a shared `LinkButton` with minHeight 44 and `Pressable` padding; tab labels at 12px min; rem-based type. Priority: P2.

### MEDIUM

**M1. The web app is a stretched phone layout on desktop.** `c-d-3-readback-top.png`, `d-d-list-top.png`: read-back card and map 1400px wide; banner full-bleed; bottom tab bar at 1440px; no max-width on app screens (auth and onboarding do have one). The live site is web-first today. Fix: 720px content column (or master/detail on wide screens: list left, detail right), a top nav on wide screens. P2.

**M2. Onboarding length and leakage.** 5-step flow plus a 5-card demo plus 4 permission screens (12 screens before the first complaint). Copy leaks the roadmap ("We will verify this number with an OTP in a later version"). Validation message reuses the field label mid-sentence ("Please check your Mobile number"). "Father's or spouse's name" and "Home address" are optional here but asked later as mandatory by the portal ("Needs you"), so the first complaint will likely stall on it. Demo screen 4 hides its "New complaint" button under the bottom bar (`sheet-onb2.png`). Fix: collapse the demo into the real first report, ask permissions in context, collect father/spouse name at onboarding with the portal reason. P2.

**M3. Missing and generic states.** (a) Any failure is "Something went wrong. Please try again." (`g-converse-503.png`, `g-offline-confirm.png`). (b) A failed *text* send shows the bubble and the error but no Retry (only voice has "Try sending again") and clears the input. (c) Offline is not detected: My complaints shows a spinner for about 5 s, then the same generic error (`g2`). (d) Loading is a bare spinner everywhere; (e) empty My complaints is text only, no "Report a problem" button (`g-list-empty.png`); (f) no "agent offline"/delayed state (C2); (g) no expiry/resend for the OTP; (h) stock 404. Fix: typed errors with cause and next step, offline banner, retry on text, empty-state CTA, skeleton rows. P1/P2.

**M4. Browser-native dialogs.** `lib/dialog.ts` uses `window.alert` for validation/save errors and `window.confirm` for "Delete my data" (unstyled, not translated chrome, can be suppressed). Fix: an in-app dialog component. P2.

**M5. My complaints and detail information hierarchy.** Rows show category + chip + summary + portal/date; they never say what the user must do or who is acting; states are not filterable; "Needs you" items are not pinned. The reference number (BS-XXXXXXXX) is the visually dominant element on every detail screen though it has no external meaning, while the portal ticket (the real one) is smaller. Fix: status-first rows ("Waiting for you: father's name"), pin Needs you, tabs All / Active / Done, demote the reference. P1.

**M6. Eligibility is silent and edge-brittle.** The routing says "pothole in Bengaluru", but the UI never says that; a point inside the Indiranagar area that fell in a polygon gap (12.9719, 77.6412) rendered "You file this one yourself" with no reason (`sheet`-based, my earlier shot). Whatever the cause, the user sees a downgrade without an explanation or a "move the pin" hint. Fix: always show "Why not the agent: outside Bengaluru ward boundary / category not supported yet", plus a pin nudge. P1.

**M7. First screen is not voice-first.** The location card and map (about 300px) lead; the actual prompt "Tap and tell us the problem" sits below it; the mic is a 56px circle in a bottom bar next to a text field (PRD promised a large mic). Fix: hero mic with a short example line ("Say: big pothole near the metro station"), location as a compact chip. P2.

**M8. Info-request fields lack affordances.** Text fields have no format hint or `autoFocus`; "OTP" placeholder with letter-spacing looks like a typed value (`sheet-d2.png`); one shared "Please check this answer." appears twice and names neither field; no countdown or "Resend" for the OTP; one Send for several questions. Fix: per-field helper and error text, hint the portal's rule, expiry timer, resend. P2.

### LOW

**L1. Emoji are used as the icon system** (tabs, mic, photo, bell, location pin, language flags...). They render differently per Android vendor, double-announce, and read as prototype (Agent 1 territory; the a11y impact is H6). P3.
**L2. Browser default focus ring only** (`1px auto`, white/black, adequate contrast on all backgrounds I looked at, `j-focus-landing-m.png`); consistent but unbranded. Check on native. P3.
**L3. Landing:** "Report a problem" is a `button` that navigates (should be a link); `~1 minute to report` and `0 OTPs stored` read as marketing numbers without evidence; "Source code" link in a consumer footer. P3.
**L4. Hindi tab label** "मेरी शिकायते" looks mistyped (शिकायतें) (not verified against a reference). P3.

---

## 5. Cognitive-load problems
- Read-back: 9 fields, a map and photos in one card; the decision (who files) is not on it (C1).
- Approval: 13 values plus a screenshot, scrolled; duplicated lower (H3).
- Banner plus inline card plus chip plus activity log can each say a different thing about the same complaint (C3, C2).
- A voice user is on a 28 s countdown (H7).
- The word "Saved" is used for both "the agent is filing" and "you must file this yourself" (C1, C5).

**C5 (promoted from the above): the unsupported outcome looks like success and hides the real next action**
- Location: `SavedView.tsx` + `PortalHandoff.tsx` (`c-m-8-garbage-saved.png`). A tick, "Saved. This one you file yourself." (in a saffron "!" badge variant), then the huge reference number, then the handoff card ("We cannot fill this portal for you yet" in 16px body), then, below the fold, "See complaint". "Open the portal" (the only useful action) is at the bottom of a long card. It routes garbage to "iPGRS / Praja Seve" which, per HANDOFF 5a.5, has no garbage category.
- Severity: High. Fix: one headline "Not filed yet: you need to submit this" with the portal name, "Open portal" as the primary button above the text blob, a note that nothing was sent, and a plain statement when the portal cannot take that category. Priority: P0/P1.

## 6. Navigation and information architecture recommendations
- Make **status** the spine: My complaints rows and the detail header share one `FilingStatus` component (phase, actor, next, government-reached yes/no).
- Tabs: keep Report / My complaints / Settings. Add a badge count on My complaints for Needs you (replaces the overlay banner).
- Detail: order = status, action card (if any), what was filed, activity (collapsed), reference. Do not repeat screenshot/description.
- Settings: move the 23-tile language grid behind a row ("Language: English >") so Details/Permissions/Delete are not 700px down; group Account / Privacy.
- Provide a "File it myself" path for every non-assisted or failed state with the same copy-text and open-portal block.
- Always provide a way home from a deep link (H5).

## 7. Interaction improvements
Disabled buttons with a reason; text-send retry; resend/expiry on OTP; after Submit show the next step; undo-ish "Keep as draft" next to "Do not submit"; keep the primary action in a sticky bar on long screens (read-back Confirm, approval Submit); confirm destructive "Delete my data" in-app with typed confirmation; map: add a +/- nudge control for keyboard and precision.

## 8. Accessibility issues (WCAG 2.2 AA summary)
Fail or at risk: 1.1.1 (decorative mock, emoji), 1.3.1 (no headings/landmarks, levels all 1, progress dots), 1.4.11 (input and state borders), 2.1.1 (map pin, radio tab stops), 2.4.2 (single page title), 2.4.6, 2.5.3 (language radios), 2.5.8 (several 20px controls, hitSlop only), 4.1.3 (agent replies, read-back arrival silent), 1.4.4/1.4.10 (px fonts; reflow at 320 is ok apart from the Send overflow). Passing or good: contrast of text, visible default focus, error `role=alert`, form labels on inputs (via aria-label), `dir=rtl` and `lang` switch, radio group semantics for gender/choice, modal as `dialog` with Esc.
Reduced motion: ignored (H7).

## 9. Missing states (observed)
Queued-no-worker / delayed; offline; typed network errors; text-send retry; OTP expired/resend; "failed, fix address" action; 404 branded; skeleton loading; empty with CTA; mic-denied on web (no recovery path other than typing); partial-translation notice; test-mode flag; approval-after-submit confirmation.

## 10. Specific changes that would make it feel production-ready (ordered)
1. "Who files this" panel + honest button labels on the read-back (C1).
2. One FilingStatus component on Saved, detail and list rows, with actor / next / government-reached; worker heartbeat and delayed state (C2).
3. Replace the overlay banner with an in-flow, specific callout and a tab badge (C3).
4. Test-mode labelling and landing claims aligned to real coverage (H0).
5. Fix the clipped Send button (H2).
6. Translation guard plus critical-string pass; fix the stale "close the app" message (H1).
7. Approval screen: summary-first, sticky action bar, decline consequence, post-submit next step (H3).
8. Contextual recovery on failed states and a safe Back from deep links (H4, H5).
9. Accessibility pass: headings/landmarks/live regions/page titles, 44px targets, 3:1 borders, reduced motion (H6-H9).
10. Desktop layout, in-app dialogs, branded 404, icon set (M1, M4, L1).

### What makes it feel like a hackathon prototype (evidence-based)
Emoji as icons; stock Expo 404 page and a "Sitemap" link; `alert()`/`confirm()` dialogs; roadmap text in the UI ("in a later version"); an invented "BS-xxxx" reference shown larger than the status; a landing page that promises more than the coverage (one category, one city); half-translated languages; clipped Send button; a desktop layout that is a phone column stretched to 1440px; the same word "Saved" for opposite outcomes; the only "live state" feedback being a spinner.

## 11. Notes for the Phase 3 debate (where UX and visual design pull against each other)
- Status-first hierarchy will want the saffron/amber "needs you" colour to stay but at 3:1 or darker; amber is also the CTA colour on the landing (competing meanings: "act" vs "caution"). Pick semantics: teal = go, amber = needs you, red = stop/failed, grey = waiting.
- Larger touch targets, a taller composer and a sticky approval bar will reduce whitespace; accept it on mobile.
- Dropping emoji for a real icon set is a visual win and an a11y win (names stop doubling).
- Border darkening for inputs (3:1) will make the soft ivory/white card style look heavier; solve with filled input backgrounds rather than lighter borders.

## 12. Limitations
Web build only; map pictures in the shots are my stub; screen-reader speech not run (accessibility tree only); keyboard walk done in Chromium; the 28 s recorder limit, rehearsal mode and the worker are described from code and docs; no analytics or user research exists in the repo, so no behavioural claims are made about real users.
