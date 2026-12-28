# Adding knowledge

The files an automation looks things up in.

- `knowledge-files.tsx`: `KnowledgeFiles`, the list with a button to add a file, and `KnowledgeFilesSaveFirst`, shown until the automation is saved

```tsx
<KnowledgeFiles
  files={files}
  status="ready"
  maxFiles={20}
  accept=".pdf,.md"
  problemOf={problemOf}
  onUpload={uploadFile}
  onRemove={removeFile}
/>
```

The app loads, uploads and removes the files, and checks their size. `problemOf` turns its error into
a reason that people can read.
