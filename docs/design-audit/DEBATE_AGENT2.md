# Phase 3 debate, Agent 2 (usability / psychology / interaction / accessibility)

Read: /tmp/audit-ui-out/AGENT1_REPORT.md. Agent 1 and I independently found the same top defects (overlay banner, clipped Send, flat status, approval wall, 13px text, 1.27:1 borders, desktop stretch, emoji, translation gaps, same "Saved" tick for opposite outcomes). Agreement is strong; the debate is about solutions.

## Concessions (they are right)
- Status as a designed system with icon + word + colour, a sectioned list, in-flow banner, status-first detail header with the reference demoted: this is my C2/C3/M5, same fix.
- Colour roles: separating brand teal from success green and progress is correct; amber = "your turn" only is the single best colour idea (haldi never as text, never the CTA).
- Light only, no tricolour / gov-blue (impersonation risk, and a government look would raise false "official" expectations). Agree.
- Contrast palette (edge #8C9692 3:1, 14px minimum, no opacity-as-disabled), `ui/` kit to kill 12 duplicate button blocks, voice-first hero mic, 560px column, bottom-sheet language picker with search. Agree.
- Never green for rehearsal. Agree, and stronger: see below.

## Round 1: direction ("Civic Paper", stamped receipt)
Challenge: a metaphor must be understood by someone who has never seen the app. The *stamp* is only half-right.
- A stamp means "official, received by an authority". We are not the authority and, until live mode, nothing was received. Styling OUR confirmations as a stamp visually claims a government acknowledgement. Use the stamp look only for things that are factually true: "Portal ticket" (a real number from the portal) and nothing else. Our own reference becomes a plain small chip ("Bolo ref"), not a stamp.
- "PRACTICE / अभ्यास" diagonal overlay: bilingual hard-coded text is wrong for 23 languages and for Santali/Kashmiri readers; a diagonal rotated label is harder to read for low-literacy and dyslexic users and is cropped by screen readers' reading order. Keep the dashed-border idea (it is language-free) but carry the words through i18n and place them horizontally in a labelled panel: icon (flask) + "Test run" + sentence "Nothing is sent to the government". A rotated watermark may supplement, never replace.
- Metaphor "receipt" is unfamiliar to first-time smartphone users; what they know is a WhatsApp-style progress ("sent, delivered, read"). Show a 4-tick tracker (Spoken, Checked, Filling, Filed) before any stamp metaphor.
- Mood split (friendly Report vs ruled "record" screens): fine, but the switch must not change interaction rules (same button positions, same primary-action location).

## Round 2: colour inside the real app
- Trust: teal + paper is fine for first-time users; what builds trust is not hue but explicit "who is acting / nothing sent" wording (UX), so do not spend design effort on hue arguments.
- Indigo "in progress" vs teal brand: both dark cool; at 320px and in sunlight they are close. Require icon (hourglass/spinner) AND word AND position (section) so colour is never the only signal; test with a deuteranopia and greyscale filter. Success green #1D6F37 vs teal #0F5C58: close in hue; if kept, Filed must carry a check and the word "Filed", and brand teal must NOT be used for status fills.
- Haldi on paper is 1.6-1.9:1: the amber bar/border must use `amberEdge` #A86B00 (4.4) or an icon, never haldi alone for a boundary.
- Disabled = sunk fill + muted text: good, but must still state the reason in text ("Enter your mobile number to continue"), colour alone does not explain disabled.
- Focus ring: 2px primary + 2px offset is not visible on dark teal hero or on the primary button itself (teal on teal). Use a two-tone ring (white inner 2px + ink outer 2px), always.
- Dark mode: agree no, but respect forced-colors/high-contrast on web (use real borders, not shadow-only, so it survives).

## Round 3: components
- **StatusPill**: yes, but pill text is not the status component. Pill = label in lists. Detail uses FilingStatus (below). Pill needs a text label always (no icon-only), 14px min, and an accessible name that includes the phase and actor ("Needs you: father's name").
- **Sectioned list**: yes. Add counts, and pin "Needs you". Collapse "Done" by default after 5 rows. Section headers must be real headings.
- **In-flow banner**: yes. Make it specific (names the complaint and the question), dismiss-free (state-driven), polite live region, plus a numeric badge on the My complaints tab.
- **Grouped approval + sticky bar**: yes, with limits. Sticky bars break with the soft keyboard (Android `adjustResize` pushes the bar above the keyboard and can leave 100px of content at 320x568) and at 320px two stacked 48px buttons plus safe-area = ~130px, 23% of the screen. Rule: sticky bar only when keyboard is closed; approval has no text input, so safe. Info-request/OTP forms use an in-flow button (not sticky) and scroll the focused field into view. Sticky bar height cap 112px: one primary (48) + one text-style secondary (44).
- **Decline**: label states consequence ("Do not submit: cancel this complaint"); a separate "Keep as draft" is the safe path.
- **ui/ kit**: yes. Constraint: the kit must ship the focus ring, min 44px hit area (not only visual) and `accessibilityRole` mapping, so these cannot regress per screen. Do it first; it is the enabling batch.
- **SVG icons / react-native-svg**: accept, with conditions. Emoji fail me for a11y (doubled names) and on old Android (tofu). But react-native-svg adds ~150KB web and a native module (requires a dev-client rebuild; Android is not rebuilt since these changes). Alternative with zero dependency: ~16 icons as one small icon-font or as SVG paths via `react-native-web`'s `<svg>` only on web and an `Image` of data-URI SVG... not on native. My call: accept react-native-svg (Expo-standard, already tied to the next Android rebuild), icons are `aria-hidden` with the label on the parent, and keep text always present (no icon-only except mic, send, back, which get labels).
- **Chat avatar, skeletons, snackbar**: skeletons only for list rows; snackbars must be `role=status`, remain 6s and be hover/focus-pausable. Not P0.

## Round 4: trade-offs
- Beauty vs usability: the stamp-in animation and ring pulses must not delay content. Rule: no animation gates information.
- Minimalism vs discoverability: Agent 1 wants the map hidden until read-back for a hero mic. I agree for the empty state, with a condition: show a one-line location chip with its state (Locating / Found / Off) always, because location is a precondition for eligibility; and keep "change" reachable. Silent location was a source of the "file yourself" surprise (M6).
- Density vs whitespace: approval wants summary first (4 key facts) then collapsible full list; do not respond to "wall of rows" by adding whitespace between all 13 rows.
- Consistency vs uniqueness: allow uniqueness in identity (wordmark, stamp for portal ticket, voice ring); forbid it in interaction (button placement, focus, status vocabulary, banner behaviour).
- Fonts on 2G/3G: bundled Noto subsets of 250-400KB per language (Agent 1's own estimate) blocks first paint on 2G (about 50 kbps: 250KB is 40+ s). Position: system fonts by default, `font-display: swap`, NO webfont for the first screen; bundle only Ol Chiki / Meetei (not covered by Android system fonts), lazy, after the language is chosen. Ship Latin Inter-class variable font only if under 40KB subset; else system. Note: the current export loads zero fonts, a real strength; do not give it up for typographic harmony.
- Animation on low-end Android: only `transform`/`opacity` with native driver; no animation on lists; honour reduce-motion everywhere (the current mic pulse does not). Pulse = static ring when reduced.
- Emphasis vs accessibility: haldi emphasis fills carry ink text; never white on haldi; never colour-only.
- Dark/light: light only, agreed; but test at max screen brightness outdoors (contrast target 7:1 for primary text, as Agent 1 proposes).

## Round 5: ONE merged direction: "Civic Paper, status-first"
Keep Agent 1's palette, type scale (px), spacing, kit, layout (560 column, sectioned list, StatusHeader), with these UX constraints the visual system MUST satisfy:

### Hard constraints
1. Targets: 48px visual / 44px minimum real hit area for every control, 8px gap; text links get padding to 44px. Language button >=44.
2. Text: body 16px, nothing user-facing below 14px; tab labels 12px minimum; type in rem/scalable units on web so browser text size works; layouts must survive 200% text and 320px width without horizontal scroll or clipped action (test: Hindi, Tamil, Urdu at 320x568).
3. Focus: always-visible 2-tone ring (2px white + 2px ink), 3:1 against all surfaces including primary teal and hero. Logical order = visual order; roving tabindex for radio groups; maps not in tab order with a keyboard alternative (address search + nudge buttons).
4. Motion: duration <=200ms, transform/opacity only, `prefers-reduced-motion` and Android "remove animations" honoured by one shared hook; no motion conveys state alone.
5. Never colour-only: every state = colour + icon + word + position. Disabled/invalid states carry a text reason. Test greyscale.
6. Contrast: text 4.5:1 (primary text 7:1), control borders 3:1, state edges 3:1.
7. Semantics: real headings (h1 per screen, h2 sections), `main`, `nav`; chat is `role=log`, polite; status changes announced via one polite live region; page `<title>` per route; banner polite not assertive.
8. i18n/RTL: all status words are i18n keys (no baked-in English, no rotated English text); layouts use logical start/end; bidi isolates around portal names; icons that imply direction (back, arrow) mirror, icons that do not (check, bell) do not; pills must grow to 2 lines in Tamil/Malayalam without clipping; label length budget +50% vs English; numerals via locale.
9. Sticky bars: only on screens without text input; max 112px; respects safe area and keyboard.
10. Fonts: system stack first paint; lazy bundle only where Android lacks glyphs.
11. Language coverage gate: a build fails if a filing-critical key equals English in a shipped language (H1).

### Status vocabulary (must work in 23 languages; each = icon + word + colour)
Draft / Your turn (Needs you) / Waiting for agent (Queued) / Agent working (Filling) / Check and approve / Enter OTP / Submitting / Filed / Test run done (not sent) / Not filed (failed) / You file this (self-file). Short words, one clause each, no jargon; terms like "OTP" kept with a plain gloss in the first-use sentence.

### FilingStatus component: exact structure (top of detail, Saved screen, and compact on list rows)
1. Phase line (pill, word + icon).
2. **Right now:** `<actor> <doing>`  (actor in {You, Our agent, The portal}); e.g. "Our agent is filling the Karnataka form."
3. **Next:** one sentence (what happens or what you must do); e.g. "Next: you will check what we filled and approve."
4. **Time:** "Usually about 2 minutes" / "Waiting since 9:05 pm" / "No agent available right now: we will notify you when it starts. You can cancel or file it yourself."
5. **Reached the government?** fixed line, never omitted: "Not sent to the government yet." / "Sent. Portal ticket: X." / "Test run: nothing was sent."
6. Step rail: Spoken, Checked, Filling, Your approval, Submitted (5 nodes; current ring, done check, future hollow; each with a text label under it and `aria-current="step"`).
7. Action area (only if you must act): single primary button, then a text secondary with its consequence; below: collapsed "Why we ask".
Self-file variant: Phase "You file this", Right now "We cannot file this kind of complaint for you: <reason>", Next "Copy the text and submit it on <portal>", Government line "Not sent. We never send it for you." Primary "Open <portal>"; reference demoted to a copy chip.
Failed variant: reason in plain words plus the matching recovery action (edit address, file myself, try again).

### Pre-confirm panel ("Who files this") on the read-back, above the details: agent variant / self-file variant with reason; the confirm button names the action.

## Batches (parallel, disjoint files; 2 engineers)
**Batch 0 (1 engineer, first, ~half day): foundation.** `app/src/theme.ts` (tokens), new `app/src/ui/*` (Button, Field, Card, StatusPill, Banner, Screen, Icon, useReducedMotion, FocusRing), i18n key additions to `en.json` only (other languages fall back; flagged by the gate). No screen files touched.
**Batch A (engineer 1, owns report flow): ** `Chat.tsx` (Send clipped, composer), `ReadBack.tsx`, `SavedView.tsx`, `PortalHandoff.tsx`, `LocationCard.tsx`, `(tabs)/report.tsx`, `RecordingBar.tsx`. Items: C1, C5, H2, M7, H7 (partly), pre-confirm panel, role=log, headings.
**Batch B (engineer 2, owns tracking flow): ** new `FilingStatus.tsx`, `StateChip.tsx` -> StatusPill, `ComplaintCard.tsx`, `(tabs)/complaints.tsx`, `complaint/[id].tsx`, `NeedsYouCard.tsx` (approval, sticky bar, info/OTP), `NeedsYouBanner.tsx` + `(tabs)/_layout.tsx` (in-flow, tab badge, labels, Back fallback), `TicketBlock.tsx`. Items: C2, C3, H3, H4, H5, M5, M8.
**Batch C (after A and B merge, either engineer, disjoint): ** `Landing.tsx` (claims, remove blobs, 3 steps), `AuthScreen.tsx`, `onboarding.tsx`, `Tour.tsx`, `settings.tsx`, `LanguagePicker.tsx` (sheet, roving radios, search, label-in-name), `lib/dialog.ts` -> in-app dialog, `_layout.tsx`/`+not-found`, `app.json` (icon bg), desktop column wrapper (Screen).
**Batch D (parallel to all, owns i18n only):** translation guard script/test, critical-string translations, fix `done.title`, RTL bidi isolates helper in `i18n/index.ts` (touches no screen files). Mark partially translated languages.
**Batch E (later):** react-native-svg + icon replacement (needs Android rebuild), font strategy, skeletons, desktop 2-pane, snackbar, Android notification colour.
Order of merge: 0 -> (A, B, D in parallel) -> C -> E. Test gate each batch: 320/390/1440, en/hi/ta/ur, keyboard-only walk, axe, greyscale screenshot, reduced motion.

## Open items needing a decision from the owner
1. Is the public site allowed to show Report while the worker is in rehearsal? If yes, a persistent "Test run" label is mandatory.
2. Stamp usage: only for a real portal ticket (my position) or also for our reference (Agent 1)?
3. react-native-svg dependency approval and the Android rebuild.
