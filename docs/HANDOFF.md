# Handoff prompt (30 November 2026, evening)

**How to use:** on the team laptop, in the repository: `git pull`, then tell Claude Code: `Read docs/HANDOFF.md completely and carry it out.`
The deadline is tight: the plan in section 4 is sized for about 30 minutes. Do it in order and stop at the first thing that needs the owner.

You are taking over **Bolo Shikayat** (GitHub `Avishkar74/boloshikayat`). Product, layout, owner rules and the production table are in `docs/HANDOFF_PREVIOUS.md` (the morning handoff, which also holds the owner's verbatim design brief). Read its sections 1 to 4 first. Rules from the owner still apply unchanged; the important ones:
- Never add Claude or any AI as co-author or mention AI in commits, PRs or files. Commit as the owner (Aryan-Bhendarkar); if you do not know the identity, ask.
- Short-lived `feat/ fix/ docs/ chore/` branches, Conventional Commits with a body saying why, merge `--no-ff` into `main` after tests pass. Record changed decisions in `docs/TRD.md`.
- Only the hosted Supabase project `bolo-shikayat` (ref `liuidllpsqzjxfbmdapl`). Do not create another.
- Sarvam credits are limited: at most one or two real calls; never run the translation script.
- Never submit to the government portal while developing or testing. Live mode needs the owner's explicit go-ahead.
- Secrets are never committed or pasted into chat; a person types them.

## 1. What changed today (all on `main`, pushed)
1. **Filing visibility (task 5a), done.** Before confirming, the read-back says who files (Bolo, or you on the portal) and why. After confirming there is a live progress view with 15 phases (`shared/src/progress.ts` maps complaint and job state to phase, step, actor, next step, time window and "has anything reached the government"). New worker heartbeat: migration `20261130250000_worker_heartbeat.sql` (`worker_beat`, `filing_agent_age_seconds`), the worker beats every 15 s, and the app says "our filing agent is offline" only when a job is queued and the last beat is older than 60 s. TRD decision 35.
2. **Design audit and debate (task 5b phases 1 to 3), done.** Two independent agents audited the rendered app, then debated. The single outcome is `docs/DESIGN.md` ("Civic Paper, status-first": tokens, type, spacing, status vocabulary, accessibility rules, kit API). Full reports and the Playwright harness scripts are in `docs/design-audit/`.
3. **Design system and redesign (phases 4 and 5), implemented but not yet verified as a whole.**
   - Batch 0: `app/src/theme.ts` (new tokens, old names kept as aliases) and the kit `app/src/ui/` (Button, Field, Card, Callout, StatusPill, Screen, Sheet, StickyActions, ConfirmDialog, Icon, Heading ...). Contrast of every token pair is enforced by `app/test/contrast.test.ts`. `react-native-svg` was added (needs an Android rebuild).
   - Batch A (shell and entry): page shell with per-route titles, skip link, branded 404, in-app dialogs instead of `window.alert/confirm`, in-flow attention callout and tab badge, voice-first Report, searchable language list, restyled landing, auth, onboarding, settings and admin.
   - Batch B (filing journey): read-back with a "who files" panel, saved screen with three outcomes by actor, status-first complaint detail with a step rail, sectioned My complaints, reworked approval and code entry, failure recovery, ward-gap reason.
   - Both batches were merged into `main` and conflicts were resolved by hand (i18n JSON merged by key, `filingMode.ts` combined, admin kept from batch A). The engineers were stopped before sending their final reports, so their QA evidence (screenshots in `/tmp`) is lost; only the commits remain.
4. A stray `app/node_modules` symlink committed by batch A was removed and `.gitignore` now ignores `node_modules` as a symlink too.

## 2. Verified, and not verified
Verified on the merged `main` (in a Linux container): `npm run typecheck` clean; `npm test` passes (shared 75, app 70, worker 90, functions 77); pgTAP (12 files) passed locally on the feature branch before the design merge (the design merge changed no SQL); `npx expo export --platform web` succeeds.
**Not verified:**
- The merged UI has not been looked at in a browser after the merge. Each batch was checked by its own engineer, but their evidence is gone and the two were never seen together.
- GitHub CI (`CI / check`, `database`, `worker-image`) has not been checked on the latest `main`.
- Nothing ran on Android or iOS. The icon library needs an Android rebuild.
- 21 of 23 languages show English for all new strings (list in `docs/I18N_TODO.md`; only English and Hindi are written). Translations need a human or a Sarvam run the owner approves.
- Production is not updated: the heartbeat migration is not applied, the worker predates it, the web site predates all of this.
- The final review by both design agents (phase 7) was not done.

## 3. Open decisions for the owner (assumed answers in brackets)
1. The public site shows Report while the worker runs in rehearsal, with a permanent "Test mode: nothing is sent to the government" label. [yes]
2. The stamp style is only for a real portal ticket; our own reference is a plain "Bolo ref" chip. [yes]
3. `react-native-svg` and an Android rebuild. [yes]
4. Garbage complaints in Bengaluru route to iPGRS as a hand-off although the portal has no garbage grievance (TRD Appendix A.2). Review whether hand-off is the right wording.

## 4. The 30-minute plan
1. **(3 min)** `git pull`, `npm ci`, `npm run typecheck`, `npm test`. Fix anything red.
2. **(10 min)** Look at the merged app. Export the web build and drive it with the scripts in `docs/design-audit/harness/` (`lib.mjs` and `serve.mjs` stub all network with `page.route`; copy one script, point it at your export). Check at 390 and 1440 px in en, hi and ur: landing, auth, onboarding, Report with read-back, saved screen, My complaints, a complaint in every phase, approval, code entry, settings, 404. Fix overlap, clipping, wrong colours (rehearsal must never be green or say "Filed"), missing keys.
3. **(5 min)** Optional, if time: spawn the two design agents again for the phase 7 review of the final screens (read-only), fix only critical findings.
4. **(5 min)** Check GitHub CI on `main` and fix red jobs.
5. **(7 min, owner present)** Deploy in this order, because the app code needs the new RPCs:
   ```powershell
   supabase db push --dry-run
   supabase db push                      # applies 20261130250000_worker_heartbeat
   npm run connect:hosted --workspace worker   # owner types the legacy JWT secret
   npm run start:hosted --workspace worker     # restart: only the new worker beats
   ```
   Then the web build (steps in `docs/HANDOFF_PREVIOUS.md` section 4) to the `bolo-shikayat` Vercel project, and open https://bolo-shikayat.vercel.app to check the live site: pothole in Bengaluru, confirm, watch the progress view reach "waiting for your approval", approve, enter the rehearsal code, see "Test finished, not sent".
6. **Do not** switch `SUBMIT_MODE` to `live` and do not file a real complaint without the owner's explicit go-ahead.
7. Report honestly what was and was not tested.

## 5. Not started
Hosting the worker always-on in India; more categories (only `pothole` in Bengaluru is agent-filed, never guess a department); live mode; the translation guard that fails the build when filing-critical keys are still English; a two-pane desktop layout; Android font check for Ol Chiki and Meetei; rotating the Gemini and Sarvam keys that were pasted into chat earlier in the project.
