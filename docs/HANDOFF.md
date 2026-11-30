# Handoff prompt (30 November 2026)

**How to use:** in the repository, tell Claude Code: `Read docs/HANDOFF.md completely and carry it out.`

---

You are taking over **Bolo Shikayat** (GitHub `Avishkar74/boloshikayat`). Your job is to finish it and make it work in production. Read this file, then `README.md`, `docs/TRD.md` (decisions table, especially 22 to 34) and `docs/DEVELOPMENT.md`. Verify claims against the code before relying on them.

## 1. The product
Citizens in India report a civic problem by voice or text in 23 languages. An LLM turns it into a complaint and reads it back with a map. For supported complaints an agent fills the official Karnataka iPGRS portal, shows the user every filled value, and submits only after the user allows it and enters an OTP. Other complaints are handed off to the right portal with prepared text.

Layout: `app/` (Expo / React Native + web, strings in `app/src/i18n`), `shared/` (domain rules, routing), `supabase/` (migrations, pgTAP tests, Edge Functions), `worker/` (Playwright filing agent).

## 2. Rules from the project owner (follow strictly)
- Never add Claude or any AI as co-author, or any AI reference, in commits, PRs or files.
- Short-lived `feat/ fix/ docs/ chore/` branches, Conventional Commits with a body saying why, merge `--no-ff` into `main` after tests pass. Record changed decisions in `docs/TRD.md`.
- SOLID; providers stay swappable by configuration.
- Use only the existing hosted Supabase project `bolo-shikayat` (ref `liuidllpsqzjxfbmdapl`). Do not create another.
- Sarvam credits are limited: at most one or two real API calls to test anything. Do not run the translation script (it uses Sarvam).
- Never submit to the government portal while developing or testing. Use rehearsal mode. Switching to live mode, or filing a real complaint, needs the owner's explicit go-ahead.
- Secrets are never committed or pasted into chat; a person types them.

## 3. What is built and working
- **Accounts:** Google or e-mail sign-in, required onboarding with a first-time demo built from real screens, one mobile number per account (mobile OTP verification is on hold).
- **Report:** voice or text conversation (`converse` Edge Function; Gemini for the conversation), location on an OpenStreetMap map, address search via Photon from the device, photos, read-back, confirm.
- **Speech:** Sarvam speech-to-text (`saaras:v4`, 23 languages) and Sarvam spoken replies (`bulbul:v3`, MP3 in `replyAudio`) for en, hi, bn, gu, kn, ml, mr, od, pa, ta, te; device voice otherwise (decision 34).
- **Routing:** 66 complaint channels from the owner's coverage sheet (decision 30). **The agent can file only `pothole` in Bengaluru** (`ASSISTED_CATEGORIES` in `shared/src/routing.ts`). Everything else is a manual hand-off.
- **Filing (decisions 24, 33):** the worker fills iPGRS, asks missing details, sends `submit_approval` with every filled value and a screenshot, then OTP, then Submit. Declining cancels. Once Submit may have been pressed the job is never retried or released; an unclear result becomes `submit_outcome_unknown`. The database enforces that no submit starts without the user's approval for that attempt.
- **Worker modes:** `SUBMIT_MODE=rehearsal` (default; recorded portal, stand-ins, nothing leaves the machine, no ticket) or `live` (real portal, stores the grievance number). The live path has only run against stand-ins, **never against the real portal**.
- **Newest change:** the worker handles `CONCURRENCY` (default 3) complaints at once, so one unanswered question no longer stalls others.
- Notifications (web push, Expo), "Needs you" banner, My complaints, settings, delete my data, read-only admin dashboard at `/admin`, landing page.

## 4. Production state
| Part | State |
|---|---|
| Web https://bolo-shikayat.vercel.app | Live, includes approval screen and spoken replies. Deployed by hand; the `deploy-web` GitHub workflow skips because Vercel secrets are not set. |
| Hosted database | Migrations applied up to `20261130240000_submit_after_approval`. |
| `converse` function | Deployed with Sarvam STT and TTS. Secrets set: Gemini key, new Sarvam key, `STT_PROVIDER=sarvam` (TTS follows it). |
| Google sign-in | Enabled; the owner confirmed it works. "Confirm email" is still on, and Supabase's built-in mailer will not reach most outside addresses. |
| Filing worker | **Not hosted.** Runs in a terminal on the owner's laptop against production, in rehearsal mode. The running process predates the concurrency change: restart it. |
| Android app | Not rebuilt since these changes. |
| Leftover | A stray Vercel project named `dist` should be deleted by the owner. |

Worker setup (needs the project's **legacy JWT secret**, typed by a person; writes the untracked `worker/.env.hosted`, token lasts 30 days):
```powershell
npm run connect:hosted --workspace worker
npm run start:hosted --workspace worker
```
Deploy (needs access to the Supabase and Vercel projects):
```powershell
supabase db push --dry-run
supabase db push
supabase functions deploy converse --project-ref liuidllpsqzjxfbmdapl --use-api
```
Web: in `app/`, set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` and `EXPO_PUBLIC_VAPID_PUBLIC_KEY` (public values listed in `.github/workflows/deploy-web.yml`), run `npx expo export --platform web --clear --output-dir <dir>`, then `npx vercel deploy <dir> --prod` against the `bolo-shikayat` Vercel project.

Tests (all passed at handoff: 244 unit, 130 database):
```powershell
npm test
npm run typecheck
supabase test db
```
For database tests and UI checks use a throwaway stack: copy `supabase/` (without `.env` files and `.temp`) elsewhere, set a new `project_id` and ports 5632x, plus `shared/src` if you serve functions.

## 5. The open task

### 5a. Filing must work, visibly, on the live site (highest priority)
The owner's words: "i clicked on file complaint and i dont know wheather the agent is filing the complain, the UI UX is confuzing. In the live site the agent should work and fill the complaint, show the user what it filled, ask the final permission to submit on the official portal, and if the user gives permission submit it. All this should work on the live website in production now."

Diagnosis: the complaint was **garbage**. The agent cannot file it, so it was saved as `drafted`, no filing job was created, and the screens did not make that clear (a small hint on the read-back, a "Save complaint" button, then "Saved. This one you file yourself" partly covered by the "Needs you" banner).

Needed:
1. Before confirming, say plainly who files: the agent, or the user (and why).
2. After confirming, show live progress: waiting to be picked up, filling, needs details, waiting for approval, code, submitting, result; who is acting, what comes next, by when, and whether anything reached the government.
3. A queued job with no worker currently shows only a spinner. Say so, and consider a worker heartbeat the app can read.
4. Host the worker somewhere always-on in India (decision 9 kept it on a laptop for the hackathon).
5. More categories: the iPGRS Bengaluru catalogue recorded on 29 November has **no garbage grievance** (see TRD Appendix A.2). Never guess a department; map a category only from verified portal menus.
6. Live mode: get the owner's explicit approval, confirm the portal's terms allow assisted filing, run the first genuine complaint supervised from India with `HEADLESS=false`, then set `SUBMIT_MODE=live`.

### 5b. Full product design pass
The brief is reproduced verbatim below. Status: two audit agents were started and **stopped before reporting**, so there are no findings yet. Start at Phase 1. The owner explicitly asks for two spawned agents. Preparation that worked: a throwaway Supabase stack seeded with a complaint in every state (using the `worker_*` database functions), a web export served locally, and Playwright screenshots at 390 and 1440 px with the `converse` and Photon requests stubbed so no paid service is called.

Constraints to respect: one codebase for web and Android; every UI string exists in all 23 language files (a test enforces keys and placeholders), including right-to-left Urdu, Kashmiri and Sindhi; no new dependency without good reason; keep all routes and features.

When finished: tests, merge, push, deploy, check the live site, restart the worker, and report honestly what was not tested.

---

## Appendix: the owner's design brief, verbatim

Act as a senior product design team responsible for transforming the current application's UI/UX into a polished, professional, production-ready product.

I do NOT want a college project UI.

I do NOT want a generic AI-generated dashboard.

I do NOT want superficial changes like randomly adding gradients, rounded cards, shadows, animations, or trendy colors.

I want the application to look and feel like a product built by an experienced product design team, with strong visual identity, intentional design decisions, excellent usability, consistency, and production-level polish.

Your job is to critically evaluate the existing application, debate design decisions, develop a strong design direction, and then implement the agreed improvements.

---

# PHASE 1: SPAWN TWO SPECIALIZED DESIGN AGENTS

Spawn exactly TWO specialized agents that work independently before entering the debate.

Both agents must inspect the ACTUAL application, its source code, existing components, styles, routes, and running UI.

If a local development server is already running, inspect the actual rendered application. If it isn't running, determine whether you can start it safely.

Do not make changes during the initial independent audit.

## AGENT 1: SENIOR UI DESIGNER & VISUAL DESIGN SPECIALIST

You are a senior product UI designer with expertise in:

- Product visual design
- Color theory
- Color psychology
- Brand identity
- Visual hierarchy
- Typography
- Layout composition
- Spacing systems
- Grid systems
- Component design
- Design systems
- Modern SaaS and consumer product design
- Premium visual interfaces
- Micro-interactions
- Visual consistency
- Responsive design

Your task is to critically examine the application's visual design.

Analyze:

### 1. Color System

- Current primary, secondary, accent, background, surface, text, border, and semantic colors
- Whether the colors are appropriate for the product's purpose and target audience
- Color psychology and the emotional response the current palette creates
- Whether the palette feels trustworthy, premium, modern, engaging, calm, energetic, professional, or generic
- Whether the color palette has a recognizable identity
- Whether colors are overused
- Whether the application has too many competing accent colors
- Whether colors have clear semantic roles
- Whether dark/light surfaces are properly differentiated
- Whether gradients are used intentionally or unnecessarily
- Whether color contrast is sufficient

Do not choose colors based solely on personal preference.

Consider the product, target user, usage context, user psychology, industry expectations, and the emotional experience the application should create.

If you recommend a completely different palette, explain WHY it is better for this product.

Provide specific HEX values for your proposed palette.

### 2. Typography

Audit:

- Font family
- Font pairing
- Font weights
- Font sizes
- Heading hierarchy
- Body readability
- Line height
- Letter spacing
- Text density
- Text contrast
- Typography consistency

Recommend a cohesive typography system instead of randomly changing fonts and sizes.

### 3. Layout & Composition

Analyze:

- Overall page composition
- Alignment
- Spacing
- Content density
- Visual balance
- Whitespace
- Grid structure
- Information hierarchy
- Positioning of major sections
- Sidebar/navbar layout
- Header
- Footer
- Main content width
- Responsive composition

Identify anything that looks amateurish, cluttered, visually inconsistent, outdated, template-like, or unnecessarily complicated.

### 4. Components

Inspect the existing components:

- Buttons
- Cards
- Navigation
- Tabs
- Inputs
- Search bars
- Dropdowns
- Dialogs
- Modals
- Tables
- Tooltips
- Badges
- Toasts
- Empty states
- Progress indicators
- Icons
- Charts, if applicable

Evaluate their visual quality, consistency, hierarchy, sizes, spacing, states, and behavior.

### 5. Visual Identity

Determine what makes this application visually recognizable.

Ask yourself:

"If I removed the logo, would this interface still have a recognizable identity?"

If not, propose a visual identity that is appropriate for this product.

Avoid blindly copying the appearance of Linear, Stripe, Apple, Notion, Vercel, or any other product.

Use inspiration from excellent products, but develop a visual language suited to this application.

### AGENT 1 OUTPUT

Produce:

1. Current visual design assessment
2. Most significant visual problems, ranked by severity
3. Proposed visual direction
4. Proposed color palette with HEX values and semantic roles
5. Typography system
6. Spacing system
7. Component design recommendations
8. Layout recommendations
9. Visual identity recommendations
10. Specific examples of what currently looks amateurish and how to fix it

Be specific.

Avoid generic statements such as "improve the UI" or "add more whitespace."

---

## AGENT 2: SENIOR UX DESIGNER, PRODUCT STRATEGIST & HUMAN FACTORS SPECIALIST

You are a senior UX designer and product strategist with experience designing real production applications.

Your expertise includes:

- User-centered design
- Interaction design
- Cognitive psychology
- Human-computer interaction
- Information architecture
- User behavior
- Usability testing
- User journeys
- Accessibility
- Design heuristics
- Product workflows
- Conversion and retention
- Responsive UX
- Error prevention
- Reducing cognitive load

Your responsibility is NOT to judge the application primarily by its visual appearance.

Your responsibility is to determine whether the application is intuitive, understandable, efficient, and enjoyable to use.

### 1. Understand the Product

First investigate:

- What is this application?
- Who are its intended users?
- What problem does it solve?
- What is the most important user goal?
- What are the primary user journeys?
- What will users use this application for most frequently?
- What actions should be effortless?
- What are the points where users may become confused?

Do not invent user research or personas.

Clearly distinguish actual evidence from assumptions.

### 2. User Journey Audit

Walk through the application as a real user.

Inspect:

- First-time experience
- Onboarding
- Main workflow
- Navigation
- Discoverability
- User decision-making
- Form flows
- Important actions
- Feedback
- Completion states
- Returning-user experience

Identify:

- Unnecessary steps
- Confusing flows
- Friction
- Redundant interactions
- Unclear labels
- Poorly positioned actions
- Unnecessary cognitive load
- Missing feedback
- Hidden functionality
- Poorly prioritized information
- Confusing navigation
- Features that are difficult to discover

### 3. Interaction Design

Evaluate every important interaction.

Ask:

- Does the user know what they can click?
- Is the action clear before clicking?
- Does the interaction provide immediate feedback?
- Is the result of the action predictable?
- Can the user recover from mistakes?
- Are destructive actions appropriately handled?
- Are interactions unnecessarily complicated?
- Are there too many steps?
- Are important actions visually and behaviorally prioritized correctly?

### 4. User Psychology

Analyze the application's interface from the user's psychological perspective.

Consider:

- Trust
- Motivation
- Cognitive load
- Decision fatigue
- Friction
- Anxiety
- User confidence
- Sense of control
- Clarity
- Perceived complexity
- Engagement

Recommend design decisions that improve the user's actual experience rather than merely making the interface visually attractive.

### 5. Accessibility & Usability

Audit:

- Keyboard navigation
- Focus states
- Contrast
- Labels
- Semantic structure
- Screen reader considerations
- Error messages
- Touch targets
- Responsive layouts
- Color dependence
- Motion sensitivity
- Readability

Consider WCAG 2.2 AA as a target where applicable.

### 6. Product Quality

Evaluate whether the application feels like:

- A real product
- A coherent experience
- Something users can trust
- Something users would return to
- A product that is easy to understand without explanation

Identify any aspects that make it feel like a prototype, demo, hackathon project, or college assignment.

### AGENT 2 OUTPUT

Produce:

1. Product and user understanding
2. UX assessment
3. Major user journey problems
4. Usability issues ranked by severity
5. Cognitive load problems
6. Navigation and information architecture recommendations
7. Interaction improvements
8. Accessibility issues
9. Missing states
10. Specific changes that would make the application feel production-ready

Be specific and practical.

---

# PHASE 2: INDEPENDENT AUDIT

Both agents must independently inspect the application before seeing each other's reports.

They must inspect the actual implementation and rendered interface wherever possible.

They must not simply infer the UI from the code.

For each finding, include:

- Issue
- Location
- Why it is a problem
- User impact
- Severity: Critical / High / Medium / Low
- Recommended solution
- Implementation priority

Prioritize issues based on real user impact rather than aesthetics alone.

---

# PHASE 3: DESIGN DEBATE

Once both agents finish their independent audits, bring them into a structured debate.

Agent 1 represents visual design, color theory, branding, component design, and visual quality.

Agent 2 represents usability, user psychology, interaction design, accessibility, and product experience.

They must challenge each other's recommendations.

The debate must include:

## Round 1: Design Direction

Debate:

- What should the application visually feel like?
- What emotion should it create?
- What design direction best fits its target users?
- What color palette is best?
- Should the application be light, dark, or hybrid?
- What typography should be used?
- What visual identity should it develop?
- What should differentiate it from generic applications?

Each agent must present its reasoning.

## Round 2: Color Theory

Debate the proposed palettes.

Evaluate:

- Emotional impact
- Brand fit
- User psychology
- Accessibility
- Visual hierarchy
- Readability
- Long-term scalability
- Light/dark surfaces
- Semantic color usage

Do not settle for a palette because it looks beautiful in isolation.

Evaluate the palette inside the actual application.

## Round 3: Components

Debate the existing components and proposed replacements.

Discuss:

- Buttons
- Cards
- Navigation
- Inputs
- Modals
- Tabs
- Dropdowns
- Badges
- Tables
- Icons
- Notifications
- Empty states
- Loading states

Determine which components should be redesigned, reused, consolidated, removed, or created.

Avoid introducing unnecessary components.

## Round 4: User Experience

Challenge each other's recommendations.

Agent 1 must explain how visual design decisions affect usability.

Agent 2 must explain where usability improvements can improve or negatively affect visual design.

Evaluate the trade-offs between:

- Beauty vs usability
- Simplicity vs functionality
- Information density vs whitespace
- Minimalism vs discoverability
- Consistency vs uniqueness
- Animations vs performance
- Visual emphasis vs accessibility

## Round 5: Final Decision

The agents must not endlessly debate.

They must converge on a final design direction.

For disagreements:

1. Present both perspectives.
2. Explain the trade-off.
3. Decide based on the product's actual goals and users.
4. Document the final decision.

The final output must NOT contain two conflicting design systems.

It must contain ONE cohesive design direction.

---

# PHASE 4: FINAL DESIGN SYSTEM

After the debate, create a unified design system.

Define:

## Color Tokens

Create semantic tokens such as:

- Primary
- Primary hover
- Primary active
- Secondary
- Accent
- Background
- Surface
- Surface elevated
- Surface muted
- Border
- Border subtle
- Text primary
- Text secondary
- Text muted
- Success
- Warning
- Error
- Info
- Focus ring

Provide HEX values.

Do not use colors directly throughout components if tokens can be used.

## Typography

Define:

- Font family
- Heading scale
- Body scale
- Caption scale
- Font weights
- Line heights
- Letter spacing

## Spacing

Define a consistent spacing scale.

Avoid arbitrary margins and paddings scattered throughout the application.

## Components

Establish consistent component rules for:

- Buttons and variants
- Inputs
- Cards
- Navigation
- Tabs
- Dialogs
- Dropdowns
- Badges
- Alerts
- Tables
- Tooltips
- Loading states
- Empty states

## Interaction States

For interactive components, consider:

- Default
- Hover
- Active
- Focus
- Disabled
- Loading
- Error
- Success

## Responsive Design

Define how the design behaves across:

- Mobile
- Tablet
- Desktop
- Large desktop

Do not merely shrink desktop layouts.

Reconsider layout, hierarchy, navigation, and component behavior at smaller widths.

---

# PHASE 5: IMPLEMENTATION

After the audit, debate, and design-system decisions are complete, implement the approved redesign.

IMPORTANT:

Do not stop after producing a report.

Do not stop after writing a design plan.

Do not stop after suggesting colors.

Actually modify the application.

## Implementation Rules

1. First understand the existing architecture.
2. Preserve existing functionality.
3. Do not break existing routes.
4. Do not rewrite the entire application unnecessarily.
5. Reuse existing components where appropriate.
6. Consolidate duplicate styles.
7. Establish design tokens.
8. Refactor components to use the design system.
9. Maintain consistent UI across the entire application.
10. Avoid unnecessary dependencies.
11. Avoid decorative UI that serves no purpose.
12. Avoid excessive gradients, glassmorphism, shadows, and animations.
13. Do not use emoji as replacements for professional icons.
14. Use a consistent icon library if one already exists.
15. Do not introduce random colors or inconsistent border radii.
16. Do not leave unfinished components.
17. Do not leave placeholder content.
18. Do not remove features just to simplify the design.
19. Do not sacrifice accessibility for visual appearance.
20. Do not make the application slower for visual effects.

If the application has multiple pages or routes, maintain a unified design system throughout.

The application should feel like ONE product, not a collection of separately designed pages.

---

# PHASE 6: PRODUCTION UI/UX QUALITY ASSURANCE

After implementation, inspect the actual rendered application again.

Do not assume the implementation looks good just because the code compiles.

Inspect every major route and screen.

Test the important interactions.

Check:

### Visual QA

- Consistent spacing
- Consistent typography
- Consistent colors
- Consistent component styling
- Alignment
- Responsive layout
- Overflow
- Text wrapping
- Contrast
- Visual hierarchy

### Functional QA

- Navigation works
- Buttons work
- Forms work
- Dropdowns work
- Modals work
- Interactions work
- Existing features remain functional
- No accidental regressions

### UX QA

- User understands what to do
- Primary actions are obvious
- Feedback is clear
- Errors are understandable
- Empty states are useful
- Loading states are designed
- Important actions are discoverable
- Flows are not unnecessarily complicated

### Accessibility QA

- Keyboard navigation
- Visible focus
- Semantic HTML
- Labels
- Appropriate contrast
- Screen-reader support
- Touch targets
- Color is not the sole information indicator

Fix the issues you discover.

If available, use automated accessibility tools such as axe or Lighthouse as an additional check, but do not rely on automated tools alone.

---

# PHASE 7: FINAL REVIEW

After implementation, have BOTH agents independently review the redesigned application.

They should review the actual final implementation, not their original recommendations.

Each agent must identify remaining issues.

The agents should then jointly determine whether the application meets the expected quality bar.

If significant issues remain, fix them.

---

# FINAL REPORT

When finished, provide a concise report containing:

## 1. Final Design Direction
Describe the design philosophy, visual identity, and reasoning.

## 2. Color System
Show the final palette with HEX values and semantic roles.

## 3. Major Improvements
List the significant UI and UX improvements implemented.

## 4. Components Redesigned
List the major components that were improved.

## 5. UX Improvements
Explain how the application became easier to use.

## 6. Accessibility
List accessibility improvements and any remaining limitations.

## 7. QA Results
Report what was actually tested.

Do not claim something was tested if it was not.

## 8. Remaining Issues
List any remaining problems honestly.

## 9. Files Changed
Summarize the important files changed.

## 10. Final Verdict

Answer honestly:

"Does this application now feel like a professional production-ready product rather than a college project?"

If not, explain what still prevents it from reaching that level.

---

# QUALITY BAR

The goal is NOT:

"Looks slightly better than before."

The goal is:

A cohesive, visually distinctive, intuitive, accessible, polished application with a strong design identity, excellent hierarchy, thoughtful interactions, consistent components, appropriate colors, responsive behavior, and the quality expectations of a real product.

Be critical.

Challenge weak design decisions.

Do not blindly agree with existing UI.

Do not blindly agree with each other.

Do not make changes just because they look trendy.

Make decisions based on the product, users, usability, visual quality, accessibility, and actual implementation evidence.

You have permission to make necessary UI/UX improvements throughout the application while preserving its core functionality.

Begin with the independent audits.
