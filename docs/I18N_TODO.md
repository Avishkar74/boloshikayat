# Strings waiting for a human translator

Added with the filing visibility work (TRD decision 35). English and Hindi are written; the other 21 language
files hold the English text as a stand-in until a person translates them (the key and placeholder test passes
either way). Do not run the machine-translation script for these.

Also stale in the 21 other languages: `done.title` and `done.body` changed meaning in English and Hindi
("Saved. Here is where it stands." and a body that says the agent shows everything it filled and submits only
if the user allows it); those languages still carry the earlier wording.

Removed from every file: `readback.save`, `readback.handoff` (replaced by `plan.*`).

Keys to translate:

- `plan.agent.body`
- `plan.agent.title`
- `plan.nobody.body`
- `plan.nobody.title`
- `plan.reason.area`
- `plan.reason.category`
- `plan.you.body`
- `plan.you.title`
- `progress.actor.agent`
- `progress.actor.portal`
- `progress.actor.you`
- `progress.eta`
- `progress.goto`
- `progress.gov.maybe`
- `progress.gov.none`
- `progress.gov.pending`
- `progress.gov.practice`
- `progress.gov.yes`
- `progress.next`
- `progress.now`
- `progress.phase.approval.eta`
- `progress.phase.approval.next`
- `progress.phase.approval.title`
- `progress.phase.code.eta`
- `progress.phase.code.next`
- `progress.phase.code.title`
- `progress.phase.code_wait.eta`
- `progress.phase.code_wait.next`
- `progress.phase.code_wait.title`
- `progress.phase.details.eta`
- `progress.phase.details.next`
- `progress.phase.details.title`
- `progress.phase.failed.next`
- `progress.phase.failed.title`
- `progress.phase.filed.next`
- `progress.phase.filed.title`
- `progress.phase.filling.eta`
- `progress.phase.filling.next`
- `progress.phase.filling.title`
- `progress.phase.offline.next`
- `progress.phase.offline.title`
- `progress.phase.practice_done.next`
- `progress.phase.practice_done.title`
- `progress.phase.queued.eta`
- `progress.phase.queued.next`
- `progress.phase.queued.title`
- `progress.phase.ready.next`
- `progress.phase.ready.title`
- `progress.phase.submitting.eta`
- `progress.phase.submitting.next`
- `progress.phase.submitting.title`
- `progress.phase.unknown.next`
- `progress.phase.unknown.title`
- `progress.step.approval`
- `progress.step.code`
- `progress.step.done`
- `progress.step.filling`
- `progress.step.queued`
- `progress.step.submitting`
- `progress.stepState.done`
- `progress.stepState.later`
- `progress.stepState.now`
- `readback.fileForMe`
- `readback.portalYou`
- `readback.saveDraft`
- `readback.saveGoto`
## Design batch A (shell, Report, entry screens)

English and Hindi are written; the other 21 language files hold the English text as a stand-in. Do not run the machine-translation script.

Changed meaning, so the 21 stand-ins were reset to the new English (the old translations promised real filing or leaked the roadmap):

- `landing.body`
- `landing.finalBody`
- `landing.step3Body`
- `landing.step3Title`
- `landing.title`
- `onboarding.mobileNote`
- `onboarding.permissionNote`

Removed from every file: `landing.practice`, `landing.statLanguages`, `landing.statSteps`, `landing.statStored`.

New keys to translate:

- `a11y.conversation`
- `a11y.mainNav`
- `a11y.nudge.east`
- `a11y.nudge.north`
- `a11y.nudge.south`
- `a11y.nudge.west`
- `a11y.nudgeGroup`
- `a11y.nudgeHint`
- `a11y.tabWaiting`
- `auth.needEmail`
- `auth.needPassword`
- `auth.terms`
- `errors.backendTitle`
- `errors.offline`
- `errors.offlineTitle`
- `landing.coverage`
- `landing.languagesCount`
- `landing.sampleAgent`
- `landing.sampleUser`
- `landing.testBody`
- `language.change`
- `language.none`
- `language.search`
- `language.searchPlaceholder`
- `loc.searching`
- `onboarding.backToSetup`
- `onboarding.fatherNote`
- `onboarding.finish`
- `onboarding.permissionsTitle`
- `onboarding.tickFirst`
- `onboarding.watchDemo`
- `report.agent`
- `report.example`
- `report.lastSeconds`
- `report.limit`
- `report.loc.done`
- `report.loc.found`
- `report.loc.off`
- `report.loc.offHint`
- `report.loc.open`
- `report.loc.sheetTitle`
- `report.loc.useMine`
- `report.micIdle`
- `report.micOffTitle`
- `report.notSent`
- `report.orType`
- `report.readbackReady`
- `report.recording`
- `report.retry`
- `report.saveFailed`
- `report.sendFailed`
- `report.title`
- `report.typeFirst`
- `report.you`
- `shell.cancel`
- `shell.close`
- `shell.dismiss`
- `shell.home`
- `shell.needsYou.many`
- `shell.needsYou.one`
- `shell.needsYou.review`
- `shell.notFound.body`
- `shell.notFound.title`
- `shell.skip`
- `shell.testMode`
- `shell.title.complaint`
- `shell.title.landing`
- `shell.title.onboarding`
