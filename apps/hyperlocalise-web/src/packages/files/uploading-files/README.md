# Uploading files

Picking source files for a project, and what an upload does with them.

- `add-files-button.tsx`: `AddFilesButton`, which opens the file picker
- `files-to-upload.tsx`: `FilesToUpload`, the picked files with the options of the upload, its progress and what failed
- `file-sending.ts`: `FileSending`, how far one file is, `fileProgress` for its icon, and `bytesToSend` for all of them
- `picked-files.ts`: `addPickedFiles`, `filesOverLimit`, `fileKey` and `sourcePathForFile`, and how many files one upload takes
- `translated-upload.ts`: `translatedUpload`, which translations a picked XLIFF file or String Catalog brings along

```tsx
<AddFilesButton accept={accept} onAddFiles={(added) => setFiles(addPickedFiles(files, added))} />;
{
  files.length > 0 ? (
    <FilesToUpload files={files} projectSourceLocale="en" onRemoveFile={remove} onUpload={upload} />
  ) : null;
}
```

The app reads the files, sends them and says how it went. An option that it leaves out isn't shown. A
file whose source language isn't the project's blocks the upload until it is removed. A file that failed keeps its reason under its name until the next
upload.
