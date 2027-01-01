# Reading updates

What opens next to the Inbox list for a notification, with a button to what it is about.

- `job-update-panel.tsx`: `JobUpdatePanel`, a task and what happened to it before
- `source-changed-panel.tsx`, `comment-panel.tsx`: strings to look at again, and a comment on a
  string or a job
- `glossary-review-panel.tsx`, `glossary-proposal-panel.tsx`: terms that wait for a review, and what became of a proposal
- `approval-panel.tsx`, `approval-request.tsx`: a workflow that waits for a decision, and the buttons to decide
- `qa-update-panel.tsx`, `run-failed-panel.tsx`, `guideline-source-failed-panel.tsx`: something went wrong
- `workspace-update-panel.tsx`: `WorkspaceUpdatePanel`, news about a whole project or the workspace: due dates, AI credit,
  a webhook that was switched off, a content sync that failed
- `notification-unavailable-panel.tsx`: `NotificationUnavailablePanel`, when there is nothing to open

```tsx
<RunFailedPanel notification={notification} link={<Link href={runPath} />} />
```

The package doesn't know the app's addresses. `InboxNotificationPanel` in the app picks the panel and its link. Queries
open in the app's own query panel.
