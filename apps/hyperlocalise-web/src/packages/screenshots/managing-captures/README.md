# Managing captures

HTML previews and recordings of a project's screens. The gallery in `managing-screenshots` lists
them; here is what only they need.

- `capture-groups.ts`: groups the sizes, themes and languages of a screen
- `capture-bindings-dialog.tsx`: `CaptureBindingsDialog`, which string each part of a preview shows, and `StringSearch`, which finds a string by key or text
- `replace-capture-dialog.tsx` and `delete-capture-dialog.tsx`: a new version of one capture, and deleting one of several
- `capture-problems.tsx`: why an upload was refused

```tsx
<ReplaceCaptureDialog name={name} isVideo={false} onReplace={upload} onClose={close} />
```

The app loads, uploads and deletes the captures, and opens the dialogs.
