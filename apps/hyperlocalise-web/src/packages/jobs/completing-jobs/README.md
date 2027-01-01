# Completing jobs

What someone does on a job's page to move it along: take a task or turn it down, mark it done, cancel
it, and choose who does it.

- `job-actions.tsx`: `JobActions`, the buttons at the top of a job's page, with `RetryJobButton`. `jobStatusActions` gives the same changes to the menu on the status
- `job-status-control.tsx`: `JobStatusControl`, the job's status with a menu of ways to change it
- `job-status-dialogs.tsx`: `MarkTaskDoneDialog`, `ReopenTaskDialog`, `CancelJobDialog` and `MarkJobFailedDialog`, and `JobStatusChange`, which shows the status now and the next one in any other dialog
- `undo-translations-dialog.tsx`: `UndoTranslationsDialog`, which asks before the translations a job saved are undone, and in which language
- `task-answer-actions.tsx`: `TaskAnswerActions`, the buttons to accept, decline or give back a task, and the question why
- `task-declines.tsx`: `TaskDeclines`, who turned a task down and why
- `task-audience-field.tsx`: `TaskAudienceField`, who a task is for, on its page
- `task-audience-dialog.tsx`: `TaskAudienceDialog`, who a task is for: one person, whoever claims it first, or one of a group picked automatically
- `task-audience-list.tsx`: `TaskAudienceList`, the people and teams in that dialog, each with the roles it is narrowed to. Job templates use it too
- `task-assignment-options.tsx`: the ways to give out a task, with their icons and words
- `job-done-checks-group.tsx`: `JobDoneChecksGroup`, what Mark done stops on, in the side panel before anyone presses it: untranslated strings, must-fix QA issues and open queries
- `job-turn.ts`: `jobTurn`, whether the job waits for the person who reads it, or is ready to finish
- `job-open-queries-notice.tsx`: `JobOpenQueriesNotice`, the queries still open on a task's languages, for the person finishing it
- `job-properties-group.tsx`: `JobPropertiesGroup`, the job's status, assignee, due date and urgency at the top of its side panel

```tsx
<CancelJobDialog
  open={open}
  onOpenChange={setOpen}
  name="Proofread the checkout"
  change={{
    from: { status: "waiting_for_review", label: "To do" },
    to: { status: "cancelled", label: "Cancelled" },
  }}
  laterCount={2}
  pending={false}
  onCancelJob={({ cascade }) => cancelJob({ cascade })}
/>
```

The package doesn't save anything or know the app's addresses. The app's job page works out each status
in words, passes the links in, and saves. `WorkspaceTaskAnswerActions` and `WorkspaceTaskAudienceDialog`
do that for the last two.
