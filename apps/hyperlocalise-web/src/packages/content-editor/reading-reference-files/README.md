# Reading reference files

The files that go with a job, such as a brief, to read beside its strings. They are not translated.

- `reference-files-panel.tsx`: `ReferenceFilesPanel`, the list of files, and the open one in place of it
- `reference-file-viewer-pane.tsx`: `ReferenceFileViewerPane`, one file: PDF, image, video, Word, Excel, PowerPoint, Markdown or text
- `reference-file-kind.ts`: `referenceFileViewer`, which viewer a file name gets. Null means download only
- `reference-file-content.ts`: `readReferenceFile` and `releaseReferenceFile`, which make and free what a viewer shows

```tsx
<ReferenceFilesPanel
  files={files}
  open={open}
  onOpen={openFile}
  onClose={close}
  onDownload={download}
/>
```

The viewer follows the file's name and never the type its uploader sent, so a web page can't run in our address.

The package loads nothing. In the app, `ContentEditorReferenceFilesPanel` does, and `OpenReferenceFileStore` keeps the open file while its panel is hidden. People add and remove files on the job's page, with `packages/jobs/attaching-files`.
