# Phase 3 debate: Agent 1 (visual) responds to Agent 2 (UX)

Read: /tmp/audit-ux-out/AGENT2_REPORT.md (+ its findings against my screenshots). Contrast re-run: /tmp/audit-ui-out/contrast.py (new pairs below all pass).

## Where Agent 2 is right and I concede

1. **Order of work.** Their C1/C2/C3 (who files, live status with actor/next/"nothing reached the government", in-flow specific banner) are the product. My visual system is only worth shipping if it carries that content. I rank their C1-C3 above all my colour/type work.
2. **Rehearsal honesty beats my "Stamp" motif.** I proposed a *neutral dashed* PRACTICE treatment. That is wrong: neutral = low importance, and a decorative dashed stamp is the kind of thing users skim. Their H0 stands: while `SUBMIT_MODE=rehearsal`, the label must be loud, textual and persistent. Revised: rehearsal uses the **attention** role (amber fill, ink text, amber edge), the words "Test mode: nothing is sent to the government", on landing/Saved/detail header/approval, and the terminal state is never called "Filed": it is "Test finished, not sent". The stamp is reserved for a *real* filing only.
3. **Disabled-button opacity is wrong** (their H8: 1.88:1, no reason given). I also used opacity-40 in my own Send proposal. Drop it: buttons stay enabled and validate on tap with an inline reason; the only "disabled" look is `sunk` fill + `#5E6763` text (4.64:1).
4. **Sticky action bars are good** (they asked for them on approval/read-back); I accept their constraints below.
5. **Emoji tab labels double-announce** (H6): another reason for an icon set, with `aria-hidden` icons.
6. **Translation coverage (H1)** is a bigger trust problem than my typography: a "Done, you can close the app" in 15 languages is worse than any font choice. Visual work must not add strings in a way that worsens it.
7. **Target size (H9), reduced motion (H7), 28 s countdown:** accepted. My pulse ring and stamp-in animation must honour reduced motion; recorder countdown only in the last 5 s.

## Where I push back on Agent 2

1. **"Show a stepper/status with heartbeat" can become visual noise.** A 7-step stepper on every list row is clutter. Keep the stepper on *detail* only; list rows show one sentence + StatusPill. Their M5 "tabs All/Active/Done" duplicates my sectioned list; pick sections (no extra tab control, fewer taps).
2. **Dense honesty copy vs hierarchy.** C1's "Who files this" panel plus "reason why not the agent" plus the rehearsal label plus the banner can stack four callouts. Rule: **max one callout above the fold per screen**, ranked: danger > needs-you > test-mode > info. Test-mode becomes a slim top strip (36px), not a card.
3. **Minimalism vs discoverability.** They want a collapsible full list on approval. I accept collapsing *screenshot* and long descriptions, but the **personal data block (name, mobile, father/spouse, anonymous flag) stays expanded**: it is what the user is legally approving. Collapse hides consent content.
4. **Desktop master/detail (M1).** Attractive but a second layout to maintain. For now: 560px centered column (one layout); master/detail only if analytics show desktop use. Honest note: the live site is web-first, so I keep a **2-pane at >=1100px as P3**, not P1.
5. **"Voice-first hero mic" (M7)** is agreed, but hiding the map until read-back removes the early location check they praised ("location denied handling is clear"). Compromise: compact location chip (address + "change") on Report; full map only in read-back and on "change".
6. **Keep disabled-with-reason out of onboarding but keep Continue visually primary** or users see two competing buttons.

## Where my own recommendations hurt usability (self-critique)

| My proposal | Risk | Decision |
|---|---|---|
| Sticky bottom bars | Cover content, collide with the Android keyboard and the tab bar, steal 72px on a 640px phone (their 360x640 tests) | Sticky only on approval and read-back; `position: sticky` inside the scroll with bottom safe-area padding; hidden while keyboard is open; the tab bar is hidden on those two screens |
| `react-native-svg` dependency | Native rebuild, +~150KB, version coupling to Expo SDK 58 | **Accept the dependency**: Android has not been rebuilt since the changes anyway, `npx expo install react-native-svg` pins the SDK-matched version, 16 icons as path constants in one file. Rejected alternatives: icon font (needs expo-font loading + a font build), emoji (inconsistent, double-announced), View-drawn icons (poor quality) |
| Bundled Noto fonts | Data cost on low-end connections; first paint FOUT in 23 scripts | **Web:** self-hosted `@font-face` with `unicode-range` subsets (Latin 400/600/700 variable, plus Devanagari; other scripts fall back to system until a subset is added). Browser downloads only the subsets the page uses; `font-display: swap`. **Android:** no bundled fonts, rely on system Roboto/Noto; bundle only Ol Chiki and Meetei Mayek if on-device test shows tofu (assumption, untested). Size figures are estimates to be measured. |
| Stamp as "Filed" signature | Decoration on a legal outcome; animated | Static, text-first ("Filed on 30 Nov 2026, 8:56 pm, ticket ...") with the stamp as border treatment only when a real portal ticket exists; no animation under reduced motion |
| Saffron/haldi everywhere | Contrast failures they computed | Haldi only as a *fill behind ink text* (8.49:1) or banner bar; never as text/border on white (2.17:1). Amber text `#7A4E00`, amber edge `#A86B00` (4.15:1 on paper) |
| 9-step type scale | More tokens than devs follow | Collapse to 7 tokens (below) |

## ROUND 5: one merged direction, "Civic Paper"

**Principle:** state first, one callout per screen, honest words, flat and light.

### Palette (final; one change from my Phase 1 palette)
| Token | HEX | Role |
|---|---|---|
| paper | `#FBF8F1` | page |
| sunk | `#F1EDE2` | wells, disabled fill `#E9E5DA` |
| surface | `#FFFFFF` | cards, fields |
| rule | `#E4DFD3` | decorative dividers only |
| edge | `#8C9692` | field/control borders (3.05:1) |
| ink | `#1B2321` | text (15.1:1) |
| muted | `#56605C` | secondary text (6.1:1 paper, 5.18 on `#E9E5DA`) |
| primary / pressed / soft | `#0F5C58` / `#0A4541` / `#E3F0EE` | actions, links, user bubble |
| haldi | `#F2B134` | attention fill with ink text |
| amber text / edge / soft | `#7A4E00` / `#A86B00` / `#FFF3D9` | needs-you, test-mode, warnings |
| progress / soft | `#33449B` / `#E8ECFA` | agent working |
| success / soft | `#1D6F37` / `#E2F3E7` | real filing only |
| danger / soft | `#B42318` / `#FDECEA` | failure, destructive |
| disabled text | `#5E6763` | on `#E9E5DA`, 4.64:1 |
Re-run results: ink on amberSoft 14.57; amberText on amberSoft 6.54; amberEdge on paper 4.15; primary on primarySoft 6.67; focus ring primary on paper 7.35; haldi focus ring on primary button 4.13 (>=3); inactive tab muted on white 6.51; success on soft 5.39; indigo on white 8.60. All pass. Android icon background -> `#0F5C58`, notification color `#0F5C58`.

### Type (7 tokens; Noto Sans, system fallback)
`display 32/40` (reference/hero) · `h1 26/34` · `h2 20/28` · `body 16/24` (Indic 16/28; `bodyStrong` = 600) · `label 14/20` (600) · `caption 14/20` · `tab 12/16`. Minimum 14px except tab labels; no uppercase/letter-spacing on Indic/Arabic; sizes in `rem` on web so browser text size works; tabular-nums for times/ticket.

### Spacing / shape
4px base: `4 8 12 16 24 32 48`. Gutter 16 (24 at >=600). App column max 560. Targets >=48 (44 floor), 8px gap. Radii: 8 fields, 12 cards/buttons, 16 sheets, pill only for StatusPill/language chips. One shadow token (banner only).

### Component list
- **Create (`app/src/ui/`):** `Button` (primary/secondary/ghost/danger, md 48/lg 56, `LinkButton` 44), `Field` (label above, helper, error+icon, focus ring), `Card`, `Callout` (variants attention/test/danger/info, in-flow, replaces `warning` blocks and the banner), `StatusPill` (icon+word), `FilingStatus` (Agent 2's component: phase, actor, next, "reached the government: no/yes", delayed state), `Icon` (16 paths), `Screen` (560 column, header, safe areas), `Sheet` (language picker), `StickyActions`, `ConfirmDialog` (replaces `window.confirm/alert`).
- **Redesign:** ReadBack (who-files panel first, sticky Confirm), Approval (summary-first, personal data expanded, screenshot as thumbnail, decline labelled "Cancel this complaint"), SavedView (three outcomes by actor), complaint detail (FilingStatus, then action, then content; reference demoted to a copy chip), ComplaintCard + list (sections: Needs you / In progress / Done / Not filed), tab bar (icons + badge), Composer (icon Send, `minWidth:0`), Landing (truth-aligned copy, flat hero, contained toast).
- **Reuse (restyle only):** ChatBubble shapes, RecordingBar, PortalHandoff content, TicketBlock logic, MapPicker, PhotoPicker, admin dashboard, LanguagePicker radiogroup semantics, Tour.
- **Consolidate:** ~12 duplicated button/primary styles, 5 `warning` panels, StateChip -> StatusPill, Landing/Onboarding private `Button`/`Primary`.
- **Remove:** emoji icons, NeedsYouBanner overlay, `window.alert/confirm`, hero blobs, uppercase section titles, opacity-based disabled.

### Dependencies
`react-native-svg` (via `expo install`). Web fonts: static `@font-face` files in `app/public/fonts` (OFL Noto Sans subsets), no JS font loader. No other new packages.

### Implementation plan (two engineers, disjoint files)

**Batch 0 (30 min, Engineer A, merge first):** `app/src/theme.ts` new tokens (keep old names as aliases so nothing breaks), `app/src/ui/*` kit skeleton with the agreed prop APIs (`Button`, `Callout`, `StatusPill`, `FilingStatus`, `Icon`, `Screen`). Engineer B codes against these APIs from the start.

**Batch 1, P0 (parallel):**
- **Engineer A (shell, entry, global):** `ui/*` implementation, `(tabs)/_layout.tsx` (icons, badge, 560 column), `Chat.tsx` (Send fix), `(tabs)/report.tsx` (compact location chip, voice-first), `NeedsYouBanner.tsx` -> in-flow `Callout` (specific text), `Landing.tsx`, `AuthScreen.tsx`, `onboarding.tsx`, `Tour.tsx`, `settings.tsx`, `LanguagePicker.tsx`, `lib/dialog.ts`, `app.json`, `public/` fonts and `app/+html`/index head.
- **Engineer B (filing journey):** `ReadBack.tsx`, `SavedView.tsx`, `PortalHandoff.tsx`, `TicketBlock.tsx`, `NeedsYouCard.tsx` (Approval + info forms), `complaint/[id].tsx`, `ComplaintCard.tsx`, `(tabs)/complaints.tsx`, `StateChip.tsx` -> `StatusPill`, test-mode wording (needs worker `submit_mode` readable by the app: coordinate with backend; until then derive from `preview.mode`).
- i18n: A owns keys under `landing.*`, `auth.*`, `onboarding.*`, `settings.*`, `ui.*`; B owns `readback.*`, `done.*`, `handoff.*`, `needsYou.*`, `approval.*`, `state.*`, `steps.*`. Append-only edits to `en.json` and all 22 other files (placeholder English until translated; do not run the Sarvam script); merge conflicts limited to appended blocks.

**Batch 2, P1:** A: 44px `LinkButton` everywhere, headings/landmarks/document titles, reduced-motion, desktop column polish, RTL bidi isolates, language-grid fix. B: failed-state recovery actions (edit address/pin, file-myself), Back fallback for deep links, OTP expiry/resend, per-field errors, "why not the agent" reason, worker heartbeat UI (needs backend).

**Batch 3, P2/P3:** translation CI guard and critical-string translation pass (both, split by namespace), 2-pane >=1100px, Android on-device font/tofu check, stamp for real filings, usability test of test-mode wording.

Rule for merges: neither engineer edits the other's list above; shared files (`theme.ts`, `ui/*`) are changed only by A, B requests changes via issue.
