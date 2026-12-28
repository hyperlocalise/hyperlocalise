# Editing Office files

Shows and edits Word, Excel and PowerPoint files in the browser.

- `office-file-viewer.tsx`: `ContentEditorOfficeFileViewerPane`, one file in a pane
- `office-file-pages.tsx`: `OfficeFilePages`, the pages, slides or sheets of a file to look at, with
  everything that is in it. The viewer uses it for a file that nobody edits there
- `office-segment-fields-pane.tsx`: `ContentEditorOfficeSegmentFieldsPane`, one field for each
  paragraph or cell, for files written from their strings. PDF files use it too
- `office-mime.ts`: file types for uploads
- `converting/`: reads the files into the editor and writes them back. Only for this package

Load the viewer with a dynamic import: it brings a large editor with it.
