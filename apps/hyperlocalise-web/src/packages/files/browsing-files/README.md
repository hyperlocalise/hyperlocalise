# Browsing files

The files of a project in their folders: what kind each one is, where it sits, how much work is left in
it, and what can be done with it.

- `project-files-header.tsx`: `ProjectFilesHeader`, how many files there are, and how much of all their work is done
- `project-files-list.tsx`: `ProjectFilesList`, the table with what goes around it: why a file did not open, the empty screen and the files not loaded yet
- `project-files-table.tsx`: `ProjectFilesTable`, the files with a column for each thing to know, or two lines each where it is narrow
- `project-files-tree.tsx`: `ProjectFilesTree`, the same files in two lines each, for a side panel or a dialog
- `files-to-finish.tsx`: `FilesToFinish`, the files with work left in one language, most work first, for a place beside other facts
- `project-file-tree-context-menu.tsx`: `ProjectFileTreeContextMenu`, the menu of a file, from a right-click on its row or its "..."
- `project-files-empty.tsx`: `ProjectFilesEmpty`, for a project without files
- `browsed-file.ts`: `BrowsedFile` and `FileProgress`, what the list knows about a file and its work
- `files-work.ts`: `addUpFilesWork`, the strings left, to review and approved in all files
- `files-list-mark.ts`: `filesListIn`, marks the list that travels between the Files page and the editor
- `file-actions.ts`: `FileActions`, what the menu offers, and `FileCapabilities`, which of it a file allows
- `sent-files.ts`: how a row says that a file was sent to another project, or came from one
- `files-by-path.ts`: `keepOneFilePerPath`, for a TMS that lists a path twice

```tsx
<ProjectFilesTable
  files={files}
  fileProgress={fileProgress}
  selectedSourcePath={selectedSourcePath}
  onOpenFile={openFile}
  onNearFile={prepareFile}
  fileActions={{ capabilitiesOf, onViewStrings: openEditor, onDownloadFile: download }}
/>
```

One click opens a file (`onOpenFile`), and Cmd, Ctrl or the middle button opens it in a new tab. In a
panel or a dialog a click only selects (`onSelectFile`).

The package doesn't load files or open pages. The app passes its own file records, which can have more
than a `BrowsedFile`, and gets the same records back in the callbacks. It also decides what each file
allows (`capabilitiesOf`) and wraps actions that use AI (`renderAiAction`).
