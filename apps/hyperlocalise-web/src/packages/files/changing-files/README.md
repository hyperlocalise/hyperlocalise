# Changing files

What people do to one file of a project besides translating it: rename or move it, delete it, and set
how its strings are read.

- `file-move-dialog.tsx`: `FileMoveDialog`, a new path, typed or picked from the folders of the project
- `file-delete-dialog.tsx`: `FileDeleteDialog`, the question before a file is deleted
- `import-filters-dialog.tsx`: `ImportFiltersDialog`, which parts of an HTML, JSON or Excel file become strings
- `segmentation-dialog.tsx`: `SegmentationDialog`, whether strings are split into sentences, and by which rules
- `srx-editor.tsx`: `SrxEditor`, a file's own rules for that
- `placeholder-format-dialog.tsx`: `PlaceholderFormatDialog`, how placeholders are written in a file
- `placeholder-patterns-field.tsx`: `PlaceholderPatternsField`, what else counts as a placeholder, also for a whole project
- `file-settings-dialog-props.ts`: `FileSettingsDialogProps`, what the three dialogs with settings get from the app
- `import-filters-draft.ts`: the import filters as people type them, and what is wrong with them

```tsx
<SegmentationDialog
  open={open}
  onOpenChange={setOpen}
  settings={settings}
  loadFailure={loadFailure}
  saving={saving}
  failure={failure.notice}
  onSave={save}
/>
```

The package doesn't load or save. The app passes the settings of the file, or `null` until it has them,
and says in `failure` why they couldn't be saved. The dialog stays open then, with what people typed.
