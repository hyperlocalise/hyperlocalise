# Choosing source files

Which uploaded files start a workflow.

- `source-upload-fields.tsx`: `SourceUploadFields`, new files or updates too, and which paths
- `source-file-picker-dialog.tsx`: `SourceFilePickerDialog`, a project's folders and files to check
- `source-paths.ts`: `SourcePaths`, the files as the app loads them

```tsx
<SourceUploadFields
  config={config}
  onChangeConfig={change}
  projects={projects}
  browsing={browsing}
/>
```

The package doesn't load files. The app does that in `workspace-source-upload-fields.tsx`.
