# Editing workspace

The general settings of a workspace.

- `general-settings-view.tsx`: `GeneralSettingsView`, the page, with a place for each part
- `workspace-settings-form-view.tsx`: `WorkspaceSettingsFormView`, the name and address
- `sample-workspace.tsx`: `SampleWorkspace`, adds and removes the sample projects, step by step
- `sample-workspace-row.tsx`: `SampleWorkspaceRow`, the row it is in

```tsx
<GeneralSettingsView
  workspace={<WorkspaceSettingsFormView name={name} slug={slug} onSave={save} {...rest} />}
  sampleData={<SampleWorkspace projects={projects} onAdd={add} onRemove={remove} {...rest} />}
/>
```

The package doesn't load or save. `WorkspaceSettingsForm` and `SampleWorkspaceSection` in the app do.
