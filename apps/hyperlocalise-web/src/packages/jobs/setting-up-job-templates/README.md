# Setting up job templates

Templates for new jobs: which steps the work goes through, and who does each one.

- `job-templates-page-view.tsx`: `JobTemplatesPageView`, the list, and `SavedJobTemplate`, how a save ended
- `job-template-dialog.tsx`: `JobTemplateDialog`, makes, changes or shows a template
- `job-template-form.ts`: the starting points, and checks what was filled in
- `step-assignment-fields.tsx`: `StepAssignmentFields`, who does a step, also used by New job

```tsx
<StepAssignmentFields
  value={draft}
  modes={["direct", "claim"]}
  options={options}
  onChange={setDraft}
/>
```

The package doesn't load or save. `JobTemplatesPageContent` and `useJobTemplateAssigneeOptions` in the app do.
