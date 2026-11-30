# AGENT 1 REPORT: Visual design audit (Phase 1, independent, no repo changes)

Target: `main` @ ebed06b, web export rendered in Chromium (Playwright) at 390x844 and 1440x900, languages en, hi, ur (RTL). All network (Supabase, Photon, OSM tiles, Sarvam, Gemini) was stubbed through `page.route`; nothing left the machine. Harness: `/tmp/audit-ui-out/harness.mjs`, `s1.mjs`, `s2.mjs`. Screenshots: `/tmp/audit-ui-out/shots/` (75 PNGs). Contrast script: `/tmp/audit-ui-out/contrast.py`.

Evidence labels: **[E]** = seen in a screenshot or measured by script/code. **[A]** = assumption (not verified on a real device or with real users). No user research exists; none is invented.

Not tested (be honest): real Android device rendering (fonts, notch, 1080x2400 density), real-time updates (websocket refused), real map tiles, real voice recording content (a fake mic device only proved the recording bar), the native tab bar and native `Modal`. The stub portal screenshot did not render inside the approval/detail cards (blank grey box), so the real screenshot's look is unverified, only its 360px/420px-tall reserved box.

---

## 1. Current visual design assessment

**What it is.** A clean, competent, token-driven UI: one `theme.ts` (ivory `#FAF8F2`, teal `#176B5B`, saffron `#E8A23A`, charcoal `#252B2A`), 8-point-ish spacing, 3 radii, one type scale of 4 sizes. It is not a "college project" in craft terms: tokens are respected, contrast of text is mostly good, touch targets are at least 44-48px, and the landing page is well composed. **[E]**

**What it is not: a product with an identity.** Strip the "बो" logo tile and the interface is a generic Tailwind-era "rounded white card on warm background, pill buttons, green primary" kit. Nothing is specific to filing a grievance with an Indian government body. **[E]**

**The core problem is structural, not cosmetic.** The product's value is a *chain of custody* (you spoke -> we read it back -> the agent filled the form -> you approved -> the government received it). The visual language gives every step the same white rounded card, the same teal outline pill, and the same tiny grey label. Progress, success, "needs you" and failure are barely distinguishable at a glance. **[E]** (complaints list, detail screens).

Scorecard (my judgement, evidence in findings below):

| Area | Rating | One-line reason |
|---|---|---|
| Color tokens / discipline | Good | Single source of truth; few stray hexes (Leaflet/gradient blobs, `#E8890C` in map offline note, `#E8590C` Android notification color) |
| Color semantics | Weak | Brand teal == success green == progress teal; saffron means both "attention" and "primary CTA" |
| Typography | Weak | No font loaded at all (system default); 4-size scale cannot express hierarchy; multi-script mismatch |
| Layout (mobile) | Fair | Good rhythm, but overlay banner and composer overflow bugs |
| Layout (desktop) | Poor | In-app screens stretch to 1440px (no max-width); landing is fine |
| Components | Fair | Consistent but repetitive, emoji as icons, no real status component, duplicated button styles in 12+ files |
| Identity | Poor | See section 9 |
| RTL / multi-script | Fair | Mirrors correctly overall; bidi and small-script legibility problems |

---

## 2. Most significant visual problems, ranked by severity

Per-finding format: Issue / Location / Why / User impact / Severity / Recommended solution / Priority.

### F1. "Needs you" banner covers real content on every tab
- **Issue:** `NeedsYouBanner` is `position:absolute` at `top: insets.top + 8`, over the screen header. With any open request it hides the "Bolo Shikayat" title and the language button on Report, the "My complaints" title and the first card on the list, and the "Language" label on Settings. **[E]** `banner-complaints-m.png`, `report-empty-en-m.png`, `settings-en-m.png`.
- **Location:** `app/src/components/NeedsYouBanner.tsx:31`, mounted in `app/src/app/(tabs)/_layout.tsx`.
- **Why:** An overlay sitting on top of scrollable content with no reserved space. The code comment says "at the bottom it would cover the Report composer", which is true, but the fix moved the problem rather than solving it.
- **User impact:** The most urgent state ("the agent is waiting for you") is the one that damages the layout. The first complaint on My complaints is unreadable until the user scrolls. On the exact screen where the user must tap the language button, it is covered. **[E]**
- **Severity:** High.
- **Solution:** Make it an in-flow element at the top of the tab scene (push content down), not an overlay. One banner, one line, 56px, left border in attention amber, text in ink (not saffron fill). A saffron fill is also a loud decorative color that competes with the primary CTA.
- **Priority:** P0.

### F2. Composer "Send" button is clipped and nearly invisible at 390px
- **Issue:** In `Composer` the input is `flex:1` with `minHeight` only; at 390px the Send button is pushed past the right edge: "Se" (en), "भेज" (hi) and an RTL-mirrored cut-off in ur. It is saffron at 40% opacity when disabled, which reads as a pale peach blob (2.17:1 on white). **[E]** `report-empty-en-m.png`, `report-readback-assisted-hi-m.png`, `report-readback-assisted-ur-m.png`.
- **Location:** `app/src/components/Chat.tsx:25-31, styles.bar/input/send`.
- **Why:** The input has no `minWidth:0`, the mic is 56px, and the Send label is a text pill rather than an icon.
- **User impact:** On the single most-used screen, text entry cannot be submitted by tapping (keyboard Enter works). For users who cannot or will not use voice, the primary path looks broken. **[E]**
- **Severity:** High.
- **Solution:** Replace Send with a 48x48 icon button (arrow) with an accessible label; input `minWidth:0`; disabled state = surface-sunk fill with muted icon, not 40% opacity of the CTA color.
- **Priority:** P0.

### F3. Status is not a designed system: five states, one visual
- **Issue:** `StateChip` uses white pill + 1px border for 4 of 5 states (drafted grey, filing teal, needs_you saffron, failed red); only Filed has a fill. The saffron border is 2.17:1 on white (fails non-text 3:1). "Filing" (in progress) and "Filed" (done) differ by one fill; both are teal/green family. "Test run: not sent to the government" is a *green* success chip on a list where it is functionally the opposite of filed. **[E]** `complaints-en-m.png`.
- **Location:** `StateChip.tsx`, `ComplaintCard.tsx`; detail screens reuse it for the header.
- **Why:** Status is the product's primary information, yet it is a 13px text label in a small outline.
- **User impact:** A first-time user scanning "My complaints" cannot tell in a second which complaints need her, which are done and which are not actually filed. This is the same confusion the owner described ("i dont know whether the agent is filing"). **[E]**
- **Severity:** High.
- **Solution:** A status system with a color + icon + words, and a left status bar on each card (4px). Section the list: "Needs you" (pinned top, amber), "In progress" (indigo), "Done" (green), "Not filed" (neutral/red). See section 7. Rehearsal ("test run") gets its own neutral dashed-outline treatment and never green.
- **Priority:** P0.

### F4. Desktop in-app screens are unconstrained (stretched to 1440px)
- **Issue:** Report, Settings, My complaints and Complaint detail have no max-width; the map is 1374px wide, bubbles span the screen, the Send button sits 1300px from the input's start, tabs are spread across 1440px. Only the landing, auth and admin are constrained. **[E]** `report-readback-assisted-en-d.png`, `complaints-en-d.png`.
- **Location:** `(tabs)/report.tsx`, `complaints.tsx`, `settings.tsx`, `complaint/[id].tsx`; `_layout.tsx` tabs.
- **Why:** One codebase for web+Android with no web shell.
- **User impact:** The web is the primary acquisition surface (landing page, a link in WhatsApp). A desktop visitor who clicks "Report a problem" lands on a visually broken, template-looking stretch. **[E]**
- **Severity:** Medium (High for credibility on the web).
- **Solution:** A single `Screen` wrapper: content column max 560px, centered, on a paper background; at >=900px optionally a 2-column (conversation left, live map/readback right). Tab bar max 560px.
- **Priority:** P1.

### F5. Approval screen is the product's most important moment and the least designed
- **Issue:** "Check before we submit" is a 13-row key/value wall (label 13px muted, value 16px) followed by a 360px screenshot box, then a text link, then the Submit button far below the fold at 390x844. The mode notice ("Test run: this is a saved copy...") is a grey box that looks like helper text. Submit and "Do not submit" are visually equal weight in size, and Submit is the same teal as every other button. **[E]** `detail-approval-en-m.png`.
- **Location:** `NeedsYouCard.tsx` `Approval`, lines ~100-125.
- **Why:** It reuses the generic card pattern for an irreversible, legally meaningful action.
- **User impact:** The user is asked to approve a government submission in her name (father's name, mobile, anonymous flag) by scrolling ~2500px. Many will tap the first thing they see or abandon. **[A]** about behavior, **[E]** about the layout.
- **Severity:** High.
- **Solution:** Group into 3 blocks (Your complaint / Where / Who it is filed as). Sticky bottom action bar with "Submit to government" and "Do not submit" always visible. Live mode: a distinct full-width red-bordered "This will be sent to the government" header with a lock icon; rehearsal: a dashed neutral "Practice run" header. Screenshot as a collapsed thumbnail "See the filled form".
- **Priority:** P0.

### F6. Typography: no typeface is chosen, no multi-script plan
- **Issue:** No `fontFamily` anywhere in `app/src` (grep returned none); `app.json` and the export load no fonts. The web uses the browser's system stack (rendered as Inter-like in this Linux Chromium; Roboto on Android; Segoe UI on Windows). Latin and Indic text come from different fallback fonts at the same size, so bold Devanagari looks heavier and taller than adjacent Latin (`report-readback-assisted-hi-m.png`). Urdu labels at 13px are small and dense (`report-readback-assisted-ur-m.png`). Santali (Ol Chiki) and Meetei render as thin/garbled glyphs in the language grid (`onb-1-language.png`). **[E]** for this browser; Android coverage of Ol Chiki/Meetei Mayek on low-end devices **[A]**, but it is a known risk on Android < 10 and OEM builds.
- **Location:** `theme.ts` type scale (`small 13, body 16, title 20, hero 26`); raw sizes 12/14/15/17/18/19/22/24/30/32/34/52/56 scattered across 20+ files (121 `fontSize:` occurrences).
- **Why:** A 4-step scale plus ad hoc sizes; no line-height tokens; Indic scripts need more line-height (1.5-1.6) than Latin (1.4).
- **User impact:** Legibility for first-time smartphone users, particularly in Hindi/Urdu at 13px, and an unrecognizable text voice.
- **Severity:** Medium-High.
- **Solution:** Section 5: Noto Sans family (matched metrics across scripts, free, bundled subsets) + a defined 9-step scale with script-specific line heights, 14px minimum for any text and 16px minimum for anything the user must read to decide.
- **Priority:** P1 (P0 for the 13px minimum).

### F7. Semantic color collisions
- **Issue:** Brand teal (`#176B5B`) = buttons = links = the user's chat bubble = "Filing" chip = progress dots = success icon backgrounds (`#DDF3E5` tint) = map pin. Saffron = "Report a problem" CTA, "Needs you" banner, "Needs you" chip border, warning edge, kicker pill, the "Filed" donate-style final CTA, and the Saved-checkmark for a hand-off. The same amber check icon shown for "Saved. This one you file yourself" implies success when the system did *not* file. **[E]** `report-saved-handoff-en-m.png`, `landing-en-d-full.png`.
- **Location:** `theme.ts` + `SavedView.tsx`, `StateChip.tsx`, `Landing.tsx`.
- **User impact:** Color cannot carry meaning, so users depend on reading small text (hard in a second language).
- **Severity:** Medium-High.
- **Solution:** Section 4 (separate brand, progress, success, attention, danger).
- **Priority:** P0 for status semantics, P1 for the rest.

### F8. Emoji as the icon system
- **Issue:** Tab icons (🎤📋⚙️), mic, camera, gallery, map pin, bell, landing step icons and feature icons are Unicode emoji, with opacity 0.55 for the inactive tab. **[E]** Rendering differs per OS/vendor (Noto Color on Android, Segoe on Windows, Apple elsewhere) and the 🗺️ / 🏛️ / 🗣️ glyphs on the landing page look like clip art next to the typography. A bold red-orange 🎤 on a teal circle is unthemed.
- **Location:** `(tabs)/_layout.tsx`, `Chat.tsx`, `Landing.tsx`, `PhotoPicker.tsx`, `NeedsYouBanner.tsx`, `LocationCard.tsx`, `Tour.tsx`.
- **User impact:** Unpolished first impression; inconsistent size/baseline; poor on low-end devices that lack recent emoji fonts (shows tofu boxes) **[A]**.
- **Severity:** Medium.
- **Solution:** One 24px stroke icon set (2px stroke, rounded caps, no fills), drawn as inline SVG components (no dependency): mic, pin, list, settings, camera, image, bell, check, lock, send, chevron, arrow-up-right, alert, hourglass, copy, share, globe. About 16 icons; the `react-native-svg` dependency can be avoided with `react-native-web` SVG on web and `react-native-svg` only if already available (not in `package.json`; a small `Icon` using `Text` glyphs would be inferior). Justify one dependency (`react-native-svg`, standard with Expo) or define icons as image assets. Decision is for the debate.
- **Priority:** P1.

### F9. "Saved" success screen oversells and uses a reference that looks like a ticket
- **Issue:** `SavedView` shows a giant 112px check and "BS-XXXXXXXX" in 32px/800 weight "BOLO REFERENCE", styled like a receipt number, for both the agent-files and the you-file-yourself cases. For hand-off the check is amber with a saffron ring, still a check. **[E]**
- **User impact:** The check + large reference imply "complaint submitted", while nothing has reached the government. The owner's complaint is exactly this ambiguity. **[E]**
- **Severity:** High (trust).
- **Solution:** Three distinct end screens by who-acts-next: (a) "Agent is filling it" = indigo hourglass + 3-step tracker; (b) "You must file this" = amber arrow-up-right icon, no check, the primary button is "Open portal"; (c) "Filed" = green check + stamp. The reference moves to a small copy chip, not a hero.
- **Priority:** P0.

### F10. Contrast and non-text contrast failures (measured)
From `contrast.py` (WCAG 2.x):
- Input and card borders `#E8E4DB` on white/ivory: **1.27:1 / 1.19:1**, fail 1.4.11 (3:1) for form fields (inputs have no other boundary). **[E]**
- Saffron `#E8A23A` as border/icon on white: **2.17:1**, fails 3:1 (Needs-you chip, Saved checkmark, warning edge, decline outline). **[E]**
- White text on saffron: 2.17:1 (code correctly avoids it).
- Saffron stat numerals on teal hero: 2.94:1 (30px bold is large text, threshold 3:1, so **fails at 2.94**).
- Hero small text `#BFE3D8` on teal: 4.62:1 (pass by 0.12).
- Text pairs pass: ink on ivory 13.57, muted on ivory 5.54, white on teal 6.38, danger on white 6.54. **[E]**
- Severity: Medium. Solution: palette in section 4, all text >=4.5:1 (primary text >=7:1), inputs >=3:1 border.
- Priority: P1.

### F11. Landing page: good bones, template tells, and claims that need care
- **Issue (visual):** 4 equal cards, emoji icons, tinted trust band, saffron final CTA slab with 28px radius; the hero decorative circles (`#1E7C69`, `#12584A`) are the "AI dashboard" gradient-blob trope; the phone mock has a toast hanging off it that clips the Confirm button on desktop (`landing-en-d-top.png`, toast covers "Confirm"). Stat triple "23 / ~1 / 0 OTPs stored" is cute but the label "OTPs stored" is jargon to the target user. **[E]**
- **Issue (trust):** The page promises "We file it on the official portal", yet only `pothole` in Bengaluru is agent-filed (HANDOFF section 3). A first-time user reading the hero will expect all complaints filed for her. This is Agent 2's domain but visually the hero image reinforces it. **[E]** (code facts from HANDOFF.)
- **Severity:** Medium. **Priority:** P2.
- **Solution:** Replace blobs with one flat teal field plus a subtle printed-paper texture or a rule-based motif (section 9); replace emoji with the icon set; re-point the final CTA to a calm paper card; fix the toast overlap.

### F12. RTL and mixed-direction issues (Urdu)
- **Evidence ur:** The layout mirrors correctly (tabs, header, chat bubble side, back chevron). Problems: (1) Mixed-direction strings garble: "Karnataka iPGRS کھولا جا رہا ہے" step lines show the Latin token mid-sentence with broken ordering (`detail-needs-info-ur-m.png`); (2) the meta line "Karnataka iPGRS · زیادہ · گڑھا" reverses the information order; (3) English strings still appear in the ur UI (`landing-ur-m.png`: "You confirm every complaint and allow every submit..." and "We fill the official portal form..." are English; `readback` values from the LLM stay in English because my stub replied in English, so that one is not a UI bug); (4) the row values (e.g., "Large pothole...") are left-aligned under right-aligned labels (`Row` has no `textAlign`/`writingDirection`); (5) the step timestamps use Arabic-Indic digits "٨:٠٠" fine but ambiguity with English times in the same list. **[E]**
- Hindi: no layout breakage; the long Hindi tab labels (e.g. "मेरी शिकायतें") shrink to ~10px in a 130px tab (`report-readback-assisted-hi-m.png`). **[E]**
- **Severity:** Medium. **Priority:** P1.
- **Solution:** wrap embedded Latin tokens (portal names) in LRM/RLM isolates (`⁨..⁩`) at the `t()` call; `textAlign:'auto'` with `writingDirection` on all `Text`; icon+label tabs at >=12px with labels shortened per language.

### F13. Tab bar labels clip at the bottom edge; tab touch zones
- **Issue:** In every mobile screenshot the tab labels ("Report", "My complaints", "Settings") sit on the very last pixel row, descenders cut (e.g. "My complaints" 'p', 'g'). **[E]** at 390x844 in headless Chromium without browser chrome or safe-area; may be an artifact of the viewport **[A]**. The tab bar is default React Navigation chrome with 20px emoji at 55% opacity for inactive.
- **Severity:** Low-Medium. **Priority:** P2 (verify on device).

### F14. Language picker grid is ragged
- **Issue:** `flexGrow:1` + `minWidth:104` produces tiles of 8 different widths in the same row (`onb-1-language.png`, `settings-en-m.png`); the selected tile is solid teal and heavier than the rest, fine; the RTL scripts (Kashmiri, Sindhi, Urdu) are right-aligned inside left-aligned tiles. **[E]**
- **Severity:** Low. **Solution:** 2-column fixed grid on mobile, 3-column at >=600px, `alignItems:center`; native name 18px and English 13px; search field when the list is long (23 items). **Priority:** P2.

### F15. Component duplication and inconsistent button styles
- **Issue:** Primary/secondary/danger buttons are redefined in at least 12 style blocks (Landing, AuthScreen, Onboarding, NeedsYouCard, SavedView, PortalHandoff, TicketBlock, complaint detail, settings, ReadBack, admin...). Heights are 40/44/48/52/56; radii alternate `radius.md` (14) on app buttons and `pill` (999) on landing buttons; the same "secondary" is `borderColor: primary`. Inputs use white on auth/settings but `bg` ivory inside NeedsYouCard. **[E]** (screens + `StyleSheet` blocks).
- **Severity:** Medium (maintainability and visual drift). **Priority:** P1. **Solution:** `ui/` kit: `Button` (primary, secondary, ghost, danger; sizes md=48, lg=56), `Field`, `Card`, `StatusPill`, `Banner`, `Sheet`, `Screen`, `Icon`.

### F16. Smaller visual issues (each verified in screenshots)
- Map: default OSM look (beige/white) plus a Ukrainian-flag Leaflet attribution prefix; the 180px map is a good size but looks foreign; consider hiding the Leaflet flag prefix (allowed: keep OSM attribution). `report-readback-assisted-en-m.png`.
- Read-back card: 9 key/value rows at identical weight; the thing the user must verify (Where and What will be filed) is not emphasized over "Urgency" or "Ward". `report-readback-*`.
- Large "BS-XXXXXXXX" reference block appears at the top of every detail screen, pushing the status-specific card (needs-you, failed) down 150px. **[E]** `detail-*`.
- `Photos` label has no field, just two outline buttons; no empty-state affordance (dashed drop-box).
- Filed-with-ticket and rehearsal "Filed" look the same except the chip text; the ticket never gets visual primacy.
- Failure message shows `reasons.*` or the raw failure code when no translation exists (`defaultValue: c.failure_reason`) = latent raw codes in UI (my stub code triggered it; real codes have keys). Low.
- Admin is a clean read-only table, appropriate; it reuses the citizen's pill chips and card rows. Low priority; keep.
- Auth screen: 440px card floating on ivory with 120px dead space above on 844px height; the "G" mark in teal is not Google's mark (brand-guideline risk for Google sign-in). `signup-en-m.png`. **[E]**
- Android icon background is `#E6F4FE` (Expo default light-blue) and the notification color is `#E8590C` (orange): neither belongs to the palette. **[E]** (`app.json`).
- Recording bar: functional and well-sized (timer + meter + cancel), danger red bar; the pulsing mic turns red and square, acceptable. `report-recording-m.png`.

---

## 3. Proposed visual direction

**Name: "Civic Paper".** Calm, warm, official-grade but not governmental. The metaphor is the *stamped, acknowledged receipt*: a paper form, an ink mark, a clearly dated stamp. This fits the product's actual promise (a record you can trust and carry) and the user's anxiety ("did it really go?").

Principles (each tied to a real constraint):
1. **State first, decoration never.** Every screen answers "who is acting now and what is next" in the top 120px (the owner's own diagnosis in HANDOFF 5a).
2. **Do not imitate the government.** The footer states it is independent; imitating `.gov.in` navy + chakra blue or the tricolour would imply official status and could be an emblem/impersonation issue **[A]** (check with counsel before any tricolour use). Warm paper + ink-teal + turmeric reads Indian without being the flag.
3. **Low-end, multilingual first.** Flat colors, no blur/shadow dependence, one weight pair per script, 16px minimum body, 48px minimum targets, no emoji, no gradients; works at 2x on 720p Android Go devices **[A]** (assumption: many users on low-end Android; nothing in the repo measures it).
4. **Light only.** Outdoor sun, low-end LCDs, and the "official paper" metaphor all favor light; `userInterfaceStyle: "light"` already set. Dark mode is out of scope (debate point; low priority).
5. **Two moods, strictly separated.** Conversational (warm, round, friendly: Report) vs. record (precise, ruled, stamped: detail/approval/tickets).

---

## 4. Proposed color palette (HEX, semantic roles, measured contrast)

I keep the existing deep teal family as the brand (already deployed, associated with the "बो" mark) but make it deeper and bluer to separate it from success green, and give each semantic role its own hue. Saffron becomes "Haldi" (turmeric), used only for attention fills, never as text and never as the primary CTA.

| Role | Token | HEX | Notes |
|---|---|---|---|
| Page | `paper` | `#FBF8F1` | Slightly lighter/cooler than `#FAF8F2` is unnecessary; keep warm |
| Sunken / inset | `sunk` | `#F1EDE2` | Input wells, code/read-back blocks |
| Surface (cards) | `surface` | `#FFFFFF` | |
| Hairline (decorative) | `rule` | `#E4DFD3` | Dividers only, never as the only boundary |
| Field/control border | `edge` | `#8C9692` | 3.05:1 on white, passes 1.4.11 |
| Text | `ink` | `#1B2321` | 15.1:1 on paper |
| Secondary text | `muted` | `#56605C` | 6.1:1 on paper, 5.6:1 on sunk |
| Brand / primary | `primary` | `#0F5C58` | White on it 7.80:1 |
| Primary pressed | `primaryDeep` | `#0A4541` | 10.8:1 white |
| Primary tint | `primarySoft` | `#E3F0EE` | Selected tile, user bubble tint |
| On-dark text | `onDark` | `#E6F2EF` | 6.8:1 on primary |
| Attention fill (Haldi) | `haldi` | `#F2B134` | Ink on it 8.49:1; badge fills, banner bar |
| Attention text/edge | `amberText` / `amberEdge` | `#7A4E00` / `#A86B00` | 7.2:1 on white; edge 4.4:1 (>=3:1) |
| Attention tint | `amberSoft` | `#FFF3D9` | amberText on it 6.54:1 |
| In progress | `progress` | `#33449B` (indigo) | 8.6:1 on white; tint `#E8ECFA` |
| Success | `success` | `#1D6F37` | 6.2:1 on white; tint `#E2F3E7` 5.4:1 |
| Danger | `danger` | `#B42318` | 6.57:1 on white; tint `#FDECEA` 5.75:1 |
| Practice run (neutral) | `practice` | ink on `sunk` with dashed `edge` | Never green |

Why this palette (not just preference):
- **Trust in a government-adjacent interaction:** deep, desaturated teal + paper + ink reads steady and institutional without borrowing the gov-blue; warm paper lowers glare and "tech-startup" coldness.
- **Colour-blind and low-literacy safety:** progress (indigo), success (green), danger (red) differ in lightness and are always paired with an icon + word; "needs you" (amber) is distinct from all three. Indigo vs teal avoids the red/green-only reliance that affects roughly 1 in 12 men (generic statistic, not from this project) **[A]**.
- **One loud color:** amber attracts attention only for "your turn". Today saffron also decorates the hero kicker and the CTA, so users cannot learn that amber = "act".
- **Gradients:** the only gradients/blobs (landing hero blobs, toast shadows) are decorative. Remove; use flat fills. Keep one soft shadow token only for the floating banner.

Numerical check: all 24 proposed pairs listed in `/tmp/audit-ui-out/contrast.py` pass their required ratio (text >=4.5, large/UI >=3, primary actions >=7) except the originally drafted amber edge `#C98A12` (2.95), replaced by `#A86B00` (4.40 on white, 4.15 on paper).

Current palette results (same script): the failures listed in F10.

---

## 5. Typography system

**Family:** Noto Sans (Latin + Devanagari + Bengali + Gujarati + Gurmukhi + Kannada + Malayalam + Odia + Tamil + Telugu + Arabic via Noto Naskh for ur/ks/sd) as bundled WOFF2 subsets for web and system fallback to the same names on Android (Android ships Noto for most Indic scripts; Ol Chiki and Meetei need an explicit bundled subset **[A]** for older devices). Rationale: one family designed for visual consistency across scripts avoids the heavy-Devanagari-next-to-light-Latin effect seen in `report-readback-assisted-hi-m.png`. Latin display option for the wordmark only: a sturdy humanist semi-bold (Noto Sans 700) is enough; no second family.

Cost caveat: 3 Latin weights (400/600/700) + Devanagari + Naskh subsets is roughly 250-400 KB; lazy-load per language **[A]** (sizes are estimates; measure at build).

**Scale (px / line-height / weight), 4 sizes become 9:**

| Token | Latin | Indic/Arabic line-height | Weight | Use |
|---|---|---|---|---|
| `display` | 32/40 | 32/48 | 700 | Landing hero (mobile), reference stamp |
| `h1` | 26/34 | 26/40 | 700 | Screen titles |
| `h2` | 20/28 | 20/32 | 700 | Card titles, "Check before we submit" |
| `lead` | 18/28 | 18/30 | 400 | Chat bubbles, key sentence |
| `body` | 16/24 | 16/28 | 400 | Default |
| `bodyStrong` | 16/24 | 16/28 | 600 | Values the user must verify |
| `label` | 14/20 | 14/24 | 600 | Field labels, chip text |
| `caption` | 14/20 | 14/22 | 400 | Hints (replaces 12/13px) |
| `micro` | 12/16 | 12/18 | 600 | Tab labels only, never body |

Rules: no text under 14px except tab labels; no uppercase transforms in Indic scripts (current `textTransform: uppercase` on "WHAT WE DID" is meaningless in Devanagari/Arabic and used on detail section titles; replace with label style + a leading rule); no letter-spacing on Indic scripts (current ref has `letterSpacing: 2` on Latin digits only, acceptable); numerals: use `fontVariant: tabular-nums` for times and the reference; negative letter-spacing (-0.3 on brand, -1 on h1) only on Latin display, and never on Indic.

Evidence for the current state: 7x `fontSize: 13` and several 12/14/15 are scattered; heading hierarchy on detail = 20 title / 13 meta / 13 section label / 16 body, so section labels and meta lines are the same size as hint text. **[E]**

---

## 6. Spacing system

Current: `xs4 sm8 md12 lg16 xl24 xxl32`, plus magic numbers (72px section padding, 56, 52, 34, 26, 36...). Proposed **4px base, 8-step**:

`space: 0, 4, 8, 12, 16, 24, 32, 48, 64` (names `0,1,2,3,4,6,8,12,16` x4).

Rules:
- Screen gutter 16px (mobile), 24px (>=600px); content column max 560px (app), 1120px (landing).
- Card padding 16px (compact) / 24px (hero cards); vertical rhythm between cards 12px; between sections 24px.
- Form: label-to-field 6px (use 8), field-to-field 16px, group-to-group 24px.
- Touch: minimum target 48x48 (44 hard floor), min gap between adjacent targets 8px (currently Copy/Share are 44px with 8px gap, fine).
- Radii: 8 (inputs, chips-square), 12 (cards, buttons), 16 (sheets/modals), pill only for status pills and language chips. The current `radius.lg=20` on every card plus `radius.md=14` buttons plus pill landing buttons yields three button shapes; use 12 everywhere in the app and pill nowhere on buttons.

---

## 7. Component design recommendations

Build a small `ui/` kit (no new dependency besides optional svg icons). Names and rules:

1. **Button**: `primary` (fill `primary`, text white, 48px, radius 12, 600 weight), `secondary` (white fill, 1.5px `primary` border), `ghost` (text only, 44px min), `danger` (white, `danger` border and text), `attention` NEVER. One primary button per screen state. Pressed = `primaryDeep`; disabled = `sunk` fill + `muted` text (not opacity). Remove the pill buttons on the landing page so brand shape is consistent. Landing hero CTA: primary on dark = `haldi` fill with ink text is acceptable (one deliberate exception, 8.5:1).
2. **StatusPill** (replaces `StateChip`): 28px high, icon 16px + label 14/600, fill tint + dark text (all >=4.5:1): Needs you = amberSoft/amberText + bell; In progress = indigo tint + hourglass; Filed = successSoft + check; Failed = dangerSoft + alert; Draft = sunk + pencil; Practice done = dashed outline + flask/“test”. Cards also get a 4px left status bar in the role color.
3. **ComplaintCard**: title (summary) first at `lead`/600, category and place as `caption`, date right-aligned; "what happens next" line in the card (e.g., "Waiting for your OTP"), which today is only on the detail page. Group the list under sticky headers: *Needs you*, *In progress*, *Done*, *Not filed*.
4. **StatusHeader (detail)**: replaces the oversized reference block at top: a full-width "now" panel: icon, one sentence (who acts), one line (what next / by when), then the action. The reference becomes a 40px copy chip near the header. Timeline below uses a vertical rail with node icons (done = filled check, current = indigo ring pulse, future = hollow), not identical dots.
5. **Approval**: see F5; grouped definition list, sticky action bar; the mode banner is a bordered panel with an icon and bold first line.
6. **Field**: 52px height, 1px `edge` border, label above at 14/600 `ink` (not muted), helper in `caption`, error with icon, focus ring 2px `primary` + 2px offset (none visible today on web; **[E]** inputs show no focus style in screenshots). Placeholder `muted`.
7. **Banner (Needs you)**: in-flow, 56px, left bar `haldi`, bell icon, 16/600 ink, chevron; not saffron fill.
8. **Chat**: user bubble `primary` (keep), agent bubble white with `rule` border; max width 80%; add the agent avatar (the "बो" mark 28px) so the agent reads as a person-like system; a "listening" waveform as the existing meter; mic button 64px with ring `primarySoft`.
9. **Composer**: mic 56px left, text field flexible with `minWidth:0`, send icon button 48px; on <360px width hide the text field behind a keyboard icon (voice-first users).
10. **Tab bar**: icon (24px stroke) + 12/600 label, active = `primary` + 3px top indicator, inactive `muted` at full opacity (no 55% opacity: the inactive tab icon/label is dimmed, which lowers contrast; not measured).
11. **Sheet/Modal** (language picker): bottom sheet on mobile (radius 16 top), centered 560px dialog on desktop; add a search field; focus trap on web. Currently a centered 85%-height `Modal`; fine functionally. **[E]** (could not capture the picker in the web run; assumption on its desktop look from code only).
12. **Empty states**: illustration-free, icon + one line + one action ("You have no complaints yet" -> "Report a problem"). Current `complaints.empty` is centered muted text with no action. **[E]** (not captured because stub always returned rows; from code).
13. **Loading**: skeletons for cards (2 rows), spinner only inside buttons. Current: a bare `ActivityIndicator` in the center, and the detail "filing" state shows a tiny spinner below the timeline (`detail-filing-en-m.png`): replace with a "Waiting to be picked up" row with the hourglass and a progress rail.
14. **Toasts**: none exist (uses `notify()` dialog); define a bottom snackbar for copy/saved confirmations.
15. **Icons**: see F8.
16. **Maps**: keep Leaflet; hide the flag prefix, tint pin `primary` with white halo (already), add a "Re-centre on me" control; 180px -> 200px.

Reuse as is: bubble shapes, `RecordingBar` structure (timer + meter + cancel), `LanguagePicker` radiogroup semantics, `PortalHandoff` content structure (restyle only), admin dashboard layout.

Remove/consolidate: five duplicate button style blocks, `Landing`'s own `Button`, `onboarding` `Primary`, the `warning` left-border panel duplicated in 5 files -> `Banner` variant `attention`.

---

## 8. Layout recommendations

1. **App shell:** centered column (max 560px), paper background, top app bar 56px (wordmark left, language right) *inside the column*, banner in-flow beneath it, bottom tab bar within the column. On >=900px add a 2-pane: left = conversation, right = read-back/map; same components.
2. **Report empty state:** the location card (map) currently dominates before the user has said anything (`report-empty-en-m.png`: 320px of map above the prompt). Make voice the hero: large mic (88px) centered with the prompt "Tap and tell us the problem", a one-line location chip ("100 Feet Road, Domlur · change") instead of a full map; the map appears in the read-back where it is verified. Evidence: the prompt text sits below the fold on a 667px-tall phone **[A: 667px viewport not rendered; at 844px it is 440px down]**.
3. **Read-back:** reorder to Where (map) and What (description) first, with "Who files this" as a labelled panel (agent vs you) directly above Confirm. Make the page one decision: a sticky Confirm bar.
4. **Detail:** StatusHeader -> action card -> timeline -> what will be filed -> where -> photos -> reference chip. (Today: reference -> action -> timeline -> screenshot -> description -> map.)
5. **List:** sectioned by status (F3), sticky headers.
6. **Settings:** the language grid occupies 800px of the first screen on mobile (`settings-en-m.png`); collapse to a single row "Language: English >" opening the sheet; group Profile / Permissions / Account / About.
7. **Landing:** keep the structure (hero, how it works, trust, languages, CTA, footer) but: reduce to 3 steps (record, check, we file / you approve), remove the stats row or relabel ("23 languages", "About 1 minute", "You approve before anything is sent"), set the phone mock toast inside the frame, and replace the saffron slab with a paper card with a primary button.
8. **Footer:** add language selector, privacy, terms and "not a government service" (exists as text); at >=900px a 3-column footer.

---

## 9. Visual identity recommendations

Test requested: "If I removed the logo, would this interface still have a recognizable identity?" **No. [E]** The shape language (white cards, 14-20px radii, pills), the green primary, and the warm background are interchangeable with hundreds of consumer apps.

Proposed identity elements (each earns its place):
1. **The Stamp.** A rounded-rectangle stamp mark with the date and the BS reference, used (a) as the reference chip, (b) as the "Filed" confirmation (stamp-in animation 200ms, reduced-motion = static), (c) as the Practice-run mark, dashed, diagonal "PRACTICE / अभ्यास" (reads as "not real" instantly, any language via bilingual label). This is the single most ownable visual and is directly tied to the trust story.
2. **The Form Rule.** A 1px ruled-line motif (like a printed form's field lines) used for detail definition lists and as the section divider; replaces gratuitous cards inside cards. Cheap, flat, works on low-end screens.
3. **Wordmark:** "बो" in a rounded-square (existing) kept as the app mark, but set Bolo Shikayat in Noto Sans 700 with the Devanagari "बोलो शिकायत" in the same lockup as a secondary line, so the logo works in the user's own script. Colors: mark fill `primary`, glyph white (current) with a `haldi` dot (a bindi / voice-dot) at the top-right: a recognizable, small asymmetry. Provide Android adaptive icon background `#0F5C58` (today `#E6F4FE`).
4. **The Voice Ring.** Mic button with concentric `primarySoft` rings (static; animate only while recording): the one place for motion, as already implemented with a scale pulse.
5. **Haldi as signal.** The turmeric color appears only where the user must act, so users learn "yellow = my turn".
6. **Copy tone in UI:** short, second-person, no jargon ("Your turn", "We are filling the form", "Nothing has reached the government yet"). Out of scope for Agent 1 beyond layout, noted for the debate.

What not to do: tricolour gradients, Ashoka-chakra blues, mandala or Madhubani patterns (decorative, culturally loaded, add file weight), glassmorphism, neon accents, dark purple/indigo "AI" gradients, illustrated characters.

---

## 10. Specific examples of what currently looks amateurish, and how to fix it

| # | Where (screenshot) | What looks amateurish **[E]** | Fix |
|---|---|---|---|
| 1 | `report-empty-en-m.png` | Saffron banner covers the title and language button; the "Send" button is cut ("Se") and pale | In-flow banner; icon Send button, `minWidth:0` input |
| 2 | `complaints-en-m.png` | Every row is the same white card; chips are tiny outlines; banner hides the first row; green "Test run: not sent to the government" chip | Sectioned list with status bars and StatusPill; practice = dashed neutral |
| 3 | `detail-approval-en-m.png` | 13-row wall, 360px empty screenshot box, Submit far below | Grouped list, sticky action bar, collapsed thumbnail |
| 4 | `report-saved-assisted-en-m.png` | 112px check + 32px "BS-00000000" for something not yet filed | "We are filing" state with tracker; reference as chip |
| 5 | `report-saved-handoff-en-m.png` | Amber check for "You must file this yourself" | Arrow-up-right icon, no check, primary = Open portal |
| 6 | `landing-en-d-top.png` | Toast overlapping the mock's Confirm button; blob circles | Contain the toast; flat hero |
| 7 | `settings-en-m.png`, `onb-1-language.png` | 23 ragged tiles of varying width | Fixed 2-col grid, sheet picker in Settings |
| 8 | `report-readback-assisted-en-d.png` | 1374px map, Send 1300px from the field | 560px column / 2-pane |
| 9 | All tab bars | Emoji icons at 55% opacity | Stroke icons, full-opacity inactive |
| 10 | `detail-needs-info-ur-m.png` | Latin and Urdu mix with wrong order; tiny labels | Bidi isolates, 14px minimum, `writingDirection` |
| 11 | `signup-en-m.png` | "G" in brand teal as Google button; 120px empty top | Use Google's official mark; align card to top third |
| 12 | `app.json` | Android icon bg `#E6F4FE`, notification color `#E8590C` | Use `#0F5C58`; `#0F5C58` notification tint |

---

## Open points for the Phase 3 debate (where I expect Agent 2 to push back)

- Icon dependency (`react-native-svg`) vs. emoji: I argue for SVG; cost is one well-known dependency and ~16 icons.
- Bundled Noto fonts add weight on low-end data connections; I argue for subsetting and lazy per-language load; Agent 2 may prefer system fonts for speed. A compromise: system fonts for body, bundled Noto only where Android lacks coverage (Ol Chiki, Meetei) **[A]**.
- Sticky action bars vs. screen space on small phones.
- Voice-first empty Report screen: hide the map until read-back. Agent 2 should confirm whether location-first is intentional for accuracy.
- The Stamp motif and "PRACTICE" overlay: does it reduce or add confusion for first-time users **[A]** (needs a usability test; none exists).
- Do not make "Filed" green for rehearsal runs under any option.

## Files
- Report: `/tmp/audit-ui-out/AGENT1_REPORT.md`
- Screenshots: `/tmp/audit-ui-out/shots/`
- Harness and scripts: `/tmp/audit-ui-out/harness.mjs`, `s1.mjs`, `s2.mjs`, `contrast.py`
- Worktree (detached at main, untouched working repo): `/tmp/audit-ui`
