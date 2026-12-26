# Logging time

The forms for time a person worked on a task.

- `log-time-dialog.tsx`: `LogTimeDialog`, adds time
- `edit-time-dialog.tsx`: `EditTimeDialog`, changes or deletes it
- `time-entry-fields.tsx`: `TimeEntryFields`, the day, time and note both forms share
- `time-entry.ts`: logged time, and what each form saves

```tsx
<LogTimeDialog
  today="2026-10-21"
  projects={projects}
  projectId={projectId}
  jobId={jobId}
  onLog={logTime}
  onSaved={showSaved}
  onClose={close}
/>
```

`onLog`, `onSave` and `onDelete` return a promise. The dialog closes when it is done, and says why
when it failed.
