# Creating jobs

The parts of the New job dialog: pick the files, say what kind of work it is, and see how many jobs
that makes.

- `job-file-tree.tsx`: `JobFileTree`, the project's files in folders, with string counts and which files are in an open job
- `job-properties.tsx`: `TaskTypeProperty`, `StringScopeProperty`, `SplitProperty` and `ReviewerProperty`, the pills under the text
- `job-plan.ts`: `planJobGroups`, which shares the files between the assignees, and the counts of strings and jobs

```tsx
<JobFileTree
  files={files}
  selectedIds={selectedIds}
  onSelectedIdsChange={setSelectedIds}
  fileMeta={fileMeta}
/>
```

The package doesn't load files or create jobs. The app's `CreateJobDialog` does both. `planJobGroups`
gives back the app's own file objects, so they can hold more than the plan needs.
