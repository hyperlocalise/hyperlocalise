# Showing files

Shows a file of the content editor and lays out its panes.

- `file-view-layout.tsx`: `FileViewHeader`, `FileViewWorkspace`, `FileViewPane` and their parts
- `image-file-viewer.tsx`, `video-file-viewer.tsx`, `pdf-file-viewer.tsx`: one file in a pane
- `string-file-viewer.tsx`: `ContentEditorStringFileViewerPane`, a file made of strings: a table,
  subtitles with their times, a drawing, an animation, a page to read, or its text. `string-file-content.ts` reads
  them, and `use-rows-in-view.ts` draws only the rows near the screen. Its story "Worst cases" has
  files made to break it
- `markup-document.ts`: `readMarkupDocument`, what a reader sees of an XML or XLIFF file, without its
  tags. `document-rows.tsx` draws it
- `image-preview.tsx`, `video-preview.tsx`: a picture or video in a row or a panel
- `file-viewer-id.ts`: the names of the viewers
- `file-view-source-pane.ts`: whether a viewer starts with the source beside it
