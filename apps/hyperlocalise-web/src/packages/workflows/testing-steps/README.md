# Testing steps

The values a step uses in a test run.

- `test-data-panel.tsx`: `TestDataPanel`, one box for each value, or a step that fails on purpose
- `past-sync-picker.tsx`: `PastSyncPicker`, the files of a sync or upload that really happened

```tsx
<TestDataPanel node={node} value={data} missing={missing} projects={projects} onChange={setData} />
```

The package doesn't load past syncs or run tests. The app does that.
