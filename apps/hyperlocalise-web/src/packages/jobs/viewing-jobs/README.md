# Viewing jobs

The page of one job: its title and buttons, the work itself, and its details beside it.

- `job-detail-task-view.tsx`: `JobDetailTaskView`, the page with a description, and tabs for files, comments and a report
- `job-detail-view.tsx`: `JobDetailView`, the frame around that
- `job-detail-skeleton.tsx`: `JobDetailSkeleton`, the page while its job loads
- `job-detail-shared.tsx`: how the page shows an error and its link back

```tsx
<JobDetailTaskView
  jobId={job.id}
  title={job.title}
  properties={properties}
  isLoading={false}
  renderFilesSection={() => <JobFiles />}
/>
```

The package doesn't load the job. The app works out its details in words and passes in the parts that
need data, such as the files and the comments.
