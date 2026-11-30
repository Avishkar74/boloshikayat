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

## Design batch B (status-first filing screens)

English and Hindi are written; the other 21 language files hold the English text as a stand-in. Do not run the
machine-translation script for these.

Wording that changed meaning in English and Hindi only, so the other 21 files still carry the old wording and must be
re-translated: `approval.picture`, `approval.rehearsal`, `approval.submit`, `done.title`, `needsYou.open`, `plan.agent.body`, `plan.reason.area`, `plan.reason.category`, `plan.you.body`, `progress.phase.failed.next`, `readback.fileForMe`, `readback.saveGoto`, `reasons.otp_rejected`, `state.dryRunDone`; also `complaints.empty` and `approval.otpNextRehearsal`
(English only).

Removed from every file: `handoff.saved`, `approval.decline` (the first became `handoff.notFiled`, which needs the portal name; the second became `approval.keepDraft` and `approval.cancel`).

The status words and the reached-the-government line decide whether a citizen believes a complaint was filed, so translate
`status.*`, `list.line.*`, `progress.reached.*`, `progress.gov.*`, `progress.rail.*`, `approval.*` and `needsYou.*` first.

Keys to translate:

- `approval.cancel`
- `approval.cancelBody`
- `approval.cancelHint`
- `approval.cancelNo`
- `approval.cancelTitle`
- `approval.cancelYes`
- `approval.group.portal`
- `approval.group.problem`
- `approval.group.you`
- `approval.keepDraft`
- `approval.keepDraftHint`
- `approval.liveTitle`
- `approval.pictureAlt`
- `approval.pictureOpen`
- `approval.submitTest`
- `approval.testModeTitle`
- `approval.youNote`
- `detail.addressHelp`
- `detail.addressNew`
- `detail.addressNow`
- `detail.addressOutside`
- `detail.close`
- `detail.deleteDraft`
- `detail.deleteDraftBody`
- `detail.deleteDraftTitle`
- `detail.documentTitle`
- `detail.failedTitle`
- `detail.fileYourself`
- `detail.fixAddress`
- `detail.hide`
- `detail.saveAddress`
- `detail.saveAndRetry`
- `detail.show`
- `detail.showLess`
- `detail.showMore`
- `detail.unknownTitle`
- `detail.whatFiled`
- `done.testModeBody`
- `handoff.notFiled`
- `handoff.nothingSent`
- `handoff.nothingSentTitle`
- `handoff.opensNew`
- `list.emptyAction`
- `list.emptyTitle`
- `list.line.approval`
- `list.line.code`
- `list.line.code_wait`
- `list.line.details`
- `list.line.failed`
- `list.line.filed`
- `list.line.filling`
- `list.line.handoff`
- `list.line.offline`
- `list.line.practice_done`
- `list.line.queued`
- `list.line.ready`
- `list.line.submitting`
- `list.line.unknown`
- `list.loadError`
- `list.loading`
- `list.nothingNeedsYou`
- `list.section.done`
- `list.section.inProgress`
- `list.section.needsYou`
- `needsYou.bannerAnswer`
- `needsYou.bannerApproval`
- `needsYou.bannerCode`
- `needsYou.bannerManyTitle`
- `needsYou.bannerThis`
- `needsYou.bannerTitle`
- `needsYou.closingIn`
- `needsYou.expiredTitle`
- `needsYou.mayHaveClosed`
- `needsYou.noCodeBody`
- `needsYou.noCodeTitle`
- `needsYou.offlineTitle`
- `needsYou.openUntil`
- `needsYou.otpHint`
- `needsYou.otpInvalid`
- `needsYou.otpSent`
- `needsYou.restart`
- `needsYou.restartBody`
- `needsYou.restartTitle`
- `needsYou.restartYes`
- `needsYou.review`
- `needsYou.sendAgain`
- `needsYou.sendCode`
- `needsYou.sentApproval`
- `plan.adjustPin`
- `plan.heading`
- `plan.reason.gap`
- `progress.answerNow`
- `progress.gov.testMode`
- `progress.gov.testSubmitting`
- `progress.rail.approval`
- `progress.rail.code`
- `progress.rail.fill`
- `progress.rail.result`
- `progress.rail.resultTest`
- `progress.rail.submit`
- `progress.railTitle`
- `progress.reached.maybe`
- `progress.reached.none`
- `progress.reached.pending`
- `progress.reached.practice`
- `progress.reached.test`
- `progress.reached.yes`
- `progress.reachedLabel`
- `progress.updating`
- `readback.movePinNudge`
- `readback.testModeNote`
- `status.approval`
- `status.code`
- `status.code_wait`
- `status.details`
- `status.failed`
- `status.filed`
- `status.filling`
- `status.handoff`
- `status.offline`
- `status.practice_done`
- `status.queued`
- `status.ready`
- `status.submitting`
- `status.unknown`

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
