# Tracking jobs

Where each job stands: a list by day, a board by status, and how a job's status and urgency look.

- `job-list.tsx`: `JobList`, the jobs by the day they last changed, with checkboxes when it is given `selection`
- `job-board.tsx`: `JobBoard`, one column for each status
- `urgent-badge.tsx`: `JobUrgentBadge` for a job, `UrgentBadge` for a file in one
- `job-status.ts`: the statuses, and each one's icon and colour. The words are in `job-status.messages.ts`
- `job-order.ts`: urgent first, due soonest first and most recent first
- `tracked-job.ts`: `TrackedJob`, what the list and the board know about a job

```tsx
<JobBoard
  jobs={jobs}
  renderJobLink={renderJobLink}
  showProject
  isLoading={false}
  emptyLabel="No jobs yet"
/>
```

The package doesn't load jobs or know the app's addresses. The app turns its own jobs into
`TrackedJob`s with `useTrackedJobs`, which works out the names, labels and links.
