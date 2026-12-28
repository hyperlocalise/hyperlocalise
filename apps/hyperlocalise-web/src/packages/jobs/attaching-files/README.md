# Attaching files

The files that go with a job for people to read, such as a brief. They are not translated.

- `job-reference-files.tsx`: `JobReferenceFiles`, the files on a job's page, to download, add and remove
- `job-reference-file-opens.tsx`: `JobReferenceFileOpens`, who on the job opened a file, for managers
- `new-job-reference-files.tsx`: `NewJobReferenceFiles`, the files picked in New job
- `job-reference-file-limits.ts`: how many files a job can have, and how big one can be
- `reference-files-problem.ts`: `referenceFilesProblem`, what to say when some files were not added

```tsx
<JobReferenceFiles
  files={files}
  canAdd
  adding={null}
  onAdd={(picked) => upload(picked)}
  onDownload={download}
  onRemove={remove}
/>
```

The package doesn't upload anything. In the app, `WorkspaceJobReferenceFiles` and the New job dialog do.
