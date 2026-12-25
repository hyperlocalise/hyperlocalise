# Connecting Google Drive

Google Drive on the Integrations page, and choosing its folders and files.

- `google-drive-connection-panel.tsx`: `GoogleDriveConnectionPanel`, the row
- `google-drive-folder-management.tsx`: `GoogleDriveFolderManagement`, adds and removes folders
- `google-drive-folder-tree.tsx`: `GoogleDriveFolderTree`, which automations use too

```tsx
<GoogleDriveFolderTree
  drives={drives}
  isLoading={false}
  loadError={null}
  selectedDriveIds={selected}
  onLoadFolder={loadFolder}
  onToggle={toggle}
/>
```

`workspace-google-drive-connection-panel.tsx`, `workspace-google-drive-folder-management.tsx` and `workspace-google-drive-folder-tree.tsx` in the app load and save.
