# Replacing text

Finds text in the entries of a translation memory, shows what would change, then changes all of them.

- `replace-in-memory-dialog.tsx`: `ReplaceInMemoryDialog`
- `memory-replace.ts`: `MemoryReplaceRequest`, `MemoryReplacePreview` and `MemoryReplaceResult`

```tsx
<ReplaceInMemoryDialog onFind={preview} onReplace={replaceInBatches} {...rest} />
```

`onReplace` runs in batches and can stop between two. `WorkspaceReplaceInMemoryDialog` in the app does both calls, and
knows the filters of the list.
