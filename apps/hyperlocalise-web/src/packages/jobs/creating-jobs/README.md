# Creating jobs

The New job dialog: pick the files, say what kind of work it is and who does it, and see how many jobs
that makes.

- `new-job-dialog.tsx`: `NewJobDialog`, the dialog, and `NewJobForm`, what people choose in it
- `job-file-tree.tsx`: `JobFileTree`, the project's files in folders, with string counts and which files are in an open job
- `job-properties.tsx`: `TaskTypeProperty`, `StringScopeProperty`, `SplitProperty` and `ReviewerProperty`, the pills under the text
- `job-template-property.tsx`: `JobTemplateProperty`, the pill that picks a job template
- `job-template-steps.tsx`: `JobTemplateSteps`, what the picked template does and how many jobs it makes
- `job-plan.ts`: `planJobGroups`, which shares the files between the assignees, and the counts of strings and jobs

```tsx
<JobFileTree
  files={files}
  selectedIds={selectedIds}
  onSelectedIdsChange={setSelectedIds}
  fileMeta={fileMeta}
/>
```

The package doesn't load files or create jobs. The app does both, in
`WorkspaceNewJobDialog`, and `WorkspaceJobTemplateSteps` asks what a template would make. `planJobGroups`
gives back the app's own file objects, so they can hold more than the plan needs.
