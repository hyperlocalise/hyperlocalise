# Tracking jobs

Where each job stands: a list by day, a board by status, the reader's own jobs, and how a job's status
and urgency look.

- `jobs-section.tsx`: `JobsSection`, the jobs of one source as a list or a board, or why there are none. `JobsLoadError` says that they didn't load
- `job-figures.tsx`: `JobFigures`, how much is open, waiting for review, due soon and late, above a list
- `job-list-controls.tsx`: `JobListControls`, list or board, the columns and the download, for a `JobToolbar`
- `job-list.tsx`: `JobList`, the jobs by the day they last changed, with checkboxes when it is given `selection`, and headings that sort when it is given `onSortChange`
- `job-sort.ts`: `sortJobs`, the order by a column. go-svc's `project-job-sort.go` has the same columns and picks which jobs come first when there are more than a list holds
- `job-number-columns.ts`: the columns Words, Progress and Open comments, which are off until somebody turns them on. The numbers are read only then
- `job-table.tsx`: `JobTable`, the jobs with a column for each of the workspace's own fields
- `jobs-download.tsx`: `JobsDownloadMenu`, the shown list as a CSV or Excel file. `job-spreadsheet.ts` has what each column says about a job there. The app reads the jobs and saves the file (`useJobsDownload`)
- `job-board.tsx`: `JobBoard`, one column for each status
- `my-jobs.tsx`: `MyJobs`, the reader's own jobs by what they ask for. The sorting is in `my-jobs-sections.ts`
- `job-toolbar.tsx`: `JobToolbar`, the search, filters and saved views above a list
- `job-plan-filter.ts`: which jobs a list shows by language, person, due date and progress, and `jobMatchesPlan` for jobs the service can't filter. `job-plan-categories.tsx` has their fields in the Filter menu
- `job-selection-bar.tsx`: `JobSelectionBar`, what to do with the selected jobs: assign, due date, urgent, cancel or delete
- `urgent-badge.tsx`: `JobUrgentBadge` for a job, `UrgentBadge` for a file in one
- `job-status.ts`: the statuses, and each one's icon and colour. The words are in `job-status.messages.ts`
- `job-order.ts`: urgent first, due soonest first and most recent first
- `tracked-job.ts`: `TrackedJob`, what the list and the board know about a job. Its `numbers` (words, progress and open comments) come from go-svc's `project-job-progress.go`, after the jobs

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
`TrackedJob`s with `useTrackedJobs`, which works out the names, labels and links. `WorkspaceMyJobs` does
the same for `MyJobs`, and `WorkspaceJobActions` makes the changes `JobSelectionBar` asks for.
