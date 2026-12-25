# Working together

What an editor shows about the other people in a file, and what happens when two of them change the
same string.

- `presence-field.tsx`: `ContentEditorPresenceField`, which goes around every translation input. It
  tells the others when this person is in it, and shows who else is
- `presence-marker.tsx`, `presence-blocks.tsx`, `presence-avatars.tsx`: who is on a row, in a
  paragraph of a document, and in the file
- `person-avatar.tsx`: a person's initials and color. The same person always has the same color
- `conflict-notice.tsx`: `ContentEditorConflictNotice`, both texts of a string that someone else saved
  first. `stale-file-notice.tsx` is the same for a whole file
- `live-editing.ts`: `ContentEditorLiveEditing`, what the app's live connection has to do for this
  package, and the context that carries it
- `presence-store.ts`, `conflicts-store.ts`, `refused-saves.ts`: who is where, and which saves were
  refused. The app writes them
- `file-save.ts`: what saving a whole file takes and answers

```tsx
<ContentEditorLiveEditingContext value={liveEditing}>
  <ContentEditorPresenceField segmentIds={[segment.id]} targetLocale="de">
    <Textarea aria-label="Translation" />
  </ContentEditorPresenceField>
</ContentEditorLiveEditingContext>
```

Without a connection the fields still show a refused save, from `ContentEditorRefusedSavesContext`.
The app's `ContentEditorLiveSync` is the connection.
