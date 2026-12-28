# Matching strings

Choosing which strings to look for on screenshots.

- `match-strings-dialog.tsx`: `MatchStringsDialog`, the whole project, one file or a few strings. `matchScopeBody` turns the choice into what the server expects

```tsx
<MatchStringsDialog
  open
  mode="match"
  screenshotCount={3}
  files={files}
  initialScope={{ kind: "project" }}
  onSearchKeys={searchStrings}
  onConfirm={startMatching}
  onOpenChange={setOpen}
/>
```
