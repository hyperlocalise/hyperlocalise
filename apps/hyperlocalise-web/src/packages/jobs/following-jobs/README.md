# Following jobs

What an agent did on a job, and how far it is: a feed of runs and changes, each run's timeline, and why
a run failed.

- `job-activity.ts`: `buildJobActivity`, which turns a job's events into runs and actions, and the rules for when to keep looking for more
- `job-activity-view.tsx`: `JobActivityView`, the job's history as a `Timeline`, newest first, with a run at work on top. Each run opens its steps, which are in `inspecting-runs/`
- `undo-job-button.tsx`: `UndoJobButton`, which puts back what the job wrote, after a question. It goes in the `undo` of `JobActivityView`, on the last run
- `job-agent-status-panel.tsx`: `JobAgentStatusPanel`, the same run beside the page, under the fields people can change
- `job-next-steps.tsx`: `JobNextSteps`, the jobs right after this one and who has each, in the side panel of any job
- `job-failure-notice.tsx`: `JobFailureNotice`, why a job failed or what it left, with the next step
- `job-failure-code.ts`: the reason for each failure code. The words are in `job-failure-code.messages.ts`
- `job-event.ts`: `JobEventRecord`, one thing that happened on a job
- `job-inspector-host.ts`: `JobInspectorHost`, where the timeline shows an event that someone opened

```tsx
<JobActivityView
  items={buildJobActivity(events, { jobStatus: "running" })}
  createdAt={job.createdAt}
  createdByName="Ana Ruiz"
  resolveActorName={(userId) => names.get(userId) ?? null}
  renderJobLink={({ jobId, children }) => <a href={`/jobs/${jobId}`}>{children}</a>}
  loadFailed={false}
  now={Date.now()}
/>
```

The package doesn't load events or know the app's addresses. The app's `useJobActivity` loads and
refreshes them, and `workspaceJobLink` makes the links.
