# Showing failures

`failures.ts`: `ContentEditorFailures`, what went wrong in the open file. A failure shows under its
string, above the list when that string is not on screen, or as a toast when no editor is open.

```tsx
const failures = useContentEditorFailures();
await failures.attempt(segment.id, "Couldn't lock the string", () => lock(segment.id));
```

The editor creates the store and provides it with `ContentEditorFailuresContext`.
