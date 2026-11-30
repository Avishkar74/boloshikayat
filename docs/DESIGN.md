# Bolo Shikayat design system (decided 30 November 2026)

One direction, reached after two independent audits and a debate (visual design vs usability and accessibility). Light mode only.

## Direction: "Civic Paper, status-first"
Warm paper, ink and teal, turmeric only where the user must act. It must never look like an official government product: no tricolour, no government blue, no state emblem.

Decisions where the two views disagreed:
| Question | Decision | Why |
|---|---|---|
| Stamp metaphor | A stamp is used only for a real portal ticket. Our own reference is a plain "Bolo ref" chip. | A stamp means "received by an authority"; we are not one. |
| Rehearsal (test mode) marking | Amber attention fill with ink text and the i18n text "Test mode: nothing is sent to the government", horizontal. Never green, never "Filed". End state is "Test finished, not sent". | Hard-coded rotated bilingual text fails in 23 languages; green oversells. |
| Status presentation | Every status is icon + word + colour, tested in greyscale. Stepper only on the detail screen; list rows show one sentence and a status pill. | Colour alone fails; steppers in lists are noise. |
| Complaint list | Sectioned (Needs you, In progress, Done), replacing filter tabs. | Matches the user's question "what do I need to do". |
| Banner | In-flow, names the complaint, at most one callout above the fold (danger > needs you > test mode > info). The overlay banner is removed. | It covered titles and content. |
| Disabled buttons | Buttons stay enabled; on tap they say why something is missing. | Disabled saffron measured 2.17:1 and hides the reason. |
| Sticky action bar | Only on approval and read-back; hidden when the keyboard is open; capped at 112px. | Keyboard and 320px screens. |
| Approval screen | Personal-data block stays expanded; screenshot and long text collapse. Decline says it cancels the complaint, with a separate "Keep as draft". | Submit was 1.4 screens down; decline had no stated consequence. |
| Report screen | Voice-first; compact location chip (Locating / Found / Off) instead of a permanent map. | Location drives eligibility. |
| Fonts | System fonts first. On web, per-script `@font-face` Noto subsets with `unicode-range`, so a page downloads only the scripts it uses. Bundle Ol Chiki and Meetei only if an on-device check shows missing glyphs. | Zero fonts today is a strength on 2G/3G. |
| Icons | `react-native-svg`, about 16 path icons, `aria-hidden` with text always present. Replaces emoji. Needs an Android rebuild. | Emoji render differently per device. |
| Desktop | 560px centred column first. Two-pane master/detail later (P3). | Scope. |
| Haldi (turmeric) | Fill behind ink text only; never text or a border on white. Boundaries use amber edge. | 1.6-1.9:1 on paper. |

## Tokens
| Token | HEX | Role |
|---|---|---|
| paper | #FBF8F1 | page background |
| sunk | #F1EDE2 (disabled fill #E9E5DA) | recessed areas |
| surface | #FFFFFF | cards, inputs |
| edge | #8C9692 | control borders (3:1) |
| ink | #1B2321 | primary text |
| muted | #56605C | secondary text |
| disabledText | #5E6763 | disabled labels |
| primary / pressed / soft | #0F5C58 / #0A4541 / #E3F0EE | brand and main action |
| haldi | #F2B134 | "your turn" fill |
| amber text / edge / soft | #7A4E00 / #A86B00 / #FFF3D9 | attention, test mode |
| progress / soft | #33449B / #E8ECFA | agent working |
| success / soft | #1D6F37 / #E2F3E7 | really filed |
| danger / soft | #B42318 / #FDECEA | failure |
Focus ring: two-tone (white inner, ink outer) so it shows on teal. Android icon background and notification colour: #0F5C58. Status fills never use the brand teal.

## Type, spacing, shape
- Type tokens: display 32/40, h1 26/34, h2 20/28, body 16/24 (Indic scripts 28), label 14, caption 14, tab 12. Minimum 14px except tab labels. No uppercase or letter-spacing on Indic scripts. Scalable units; survive 200% text.
- Spacing: 4px base scale. App column max 560px. Hit targets 48px, 44px floor.
- Radii: 8 fields, 12 cards and buttons, 16 sheets.
- Motion: transform and opacity only, 200ms or less, reduced-motion honoured everywhere (the mic pulse included), nothing gates information.

## Status vocabulary (must work in 23 languages)
Draft, Your turn, Waiting for agent, Agent working, Check and approve, Enter OTP, Submitting, Filed, Test finished (not sent), Not filed, You file this.
FilingStatus shows: phase pill; "Right now: who + what"; "Next"; time estimate (including "no agent available" with cancel or file-yourself); a fixed "Reached the government?" line; a labelled 5-step rail with `aria-current`; one action area.

## Accessibility rules the visuals must satisfy
Text 4.5:1 (primary text 7:1), borders and non-text 3:1; real headings, landmarks and a per-route title; chat as `role=log` and one polite live region; roving radio groups and keyboard alternatives for the map; logical start/end for RTL, bidi isolates around Latin tokens, +50% label budget; nothing colour-only.

## Components (new `app/src/ui/` kit)
Create: Button/LinkButton, Field, Card, Callout, StatusPill, FilingStatus, Icon, Screen, Sheet, StickyActions, ConfirmDialog.
Redesign: ReadBack (who-files panel first), Approval, SavedView (three outcomes by actor), complaint detail, ComplaintCard and sectioned list, tab bar, composer, Landing.
Restyle only: chat bubbles, RecordingBar, PortalHandoff, TicketBlock, MapPicker, admin.
Consolidate: about 12 duplicated button styles, 5 warning panels, StateChip into StatusPill.
Remove: emoji icons, overlay banner, `window.alert`/`confirm`, hero blobs, uppercase section titles.

## Plan
0. Tokens (old names kept as aliases) and the `ui/` kit skeleton.
1. In parallel: (A) shell and entry screens; (B) filing journey screens. Disjoint files; only A edits `theme.ts` and `ui/*`.
2. Accessibility pass, failed-state recovery, deep-link Back fallback, OTP resend.
3. Translation guard for filing-critical strings, two-pane desktop, real-filing stamp.

## Open owner decisions
1. The public site may show Report while the worker runs in test mode, with a permanent "Test mode" label. (Assumed yes.)
2. The `react-native-svg` dependency and the Android rebuild it needs. (Assumed yes.)
