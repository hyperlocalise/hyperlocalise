# Editing projects

The dialogs and fields that make, copy, change and delete a project.

- `project-dialog.tsx`: `ProjectDialog`, a new project, a copy or an edit
- `delete-project-dialog.tsx`: `DeleteProjectDialog`, which asks for the project's name first
- `save-as-template-dialog.tsx`: `SaveAsTemplateDialog`, which names a template made from a project
- `project-locale-picker.tsx`: `ProjectSourceLocalePicker` and `ProjectTargetLocalesPicker`
- `default-job-template-select.tsx`: `DefaultJobTemplateSelect`, the template new jobs start from
- `project-form.ts`: `ProjectFormValues`, with its rules, whether it changed, and `toProjectPayload` for what to save

```tsx
<ProjectDialog
  open={open}
  mode="create"
  title="Create project"
  description="Add a project."
  initialValues={createEmptyProjectForm()}
  isSaving={isSaving}
  onOpenChange={setOpen}
  onSubmit={save}
/>
```

The app loads the templates and saves.
