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