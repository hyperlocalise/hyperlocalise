# Showing failures

What went wrong in the open file, next to where it went wrong.

- `failures.ts`: `ContentEditorFailures`, the store. A failure shows under its string, above the list
  when that string is not on screen, or as a toast when no editor is open
- `failure-notices.tsx`: `ContentEditorStringFailure`, under a string, and `ContentEditorPageFailure`,
  above the list

```tsx
const failures = useContentEditorFailures();
await failures.attempt(segment.id, "Couldn't lock the string", () => lock(segment.id));
```

The editor creates the store and provides it with `ContentEditorFailuresContext`.
