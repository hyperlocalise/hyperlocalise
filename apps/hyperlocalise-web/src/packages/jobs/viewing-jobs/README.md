# Viewing jobs

The page of one job: its title and buttons, the work itself, and its details beside it.

- `job-detail-task-view.tsx`: `JobDetailTaskView`, the page with a description, and tabs for files, comments and a report
- `job-detail-view.tsx`: `JobDetailView`, the frame around that
- `job-detail-skeleton.tsx`: `JobDetailSkeleton`, the page while its job loads
- `job-source-files.tsx`: `JobSourceFiles`, the files a job translates, with the way into the editor
- `job-files.tsx`: `JobFiles`, the files that the chosen strings of a job are in, urgent ones first
- `job-tms-comments.tsx`: `JobTmsComments`, the comments on a job in a connected TMS
- `job-detail-shared.tsx`: how the page shows an error and its link back

```tsx
<JobDetailTaskView
  jobId={job.id}
  title={job.title}
  properties={properties}
  isLoading={false}
  renderFilesSection={() => <JobFiles files={files} showUrgent />}
/>
```

The package doesn't load the job. The app works out its details in words and passes in the parts that
need data, such as the files and the comments.
