# Reporting on tasks

A task's own report, on its Report tab: its words, cost, time and pricing.

- `task-report.tsx`: `TaskReport`
- `task-figures.ts`: the figures it shows
- `task-analysis.ts`: `analysisOutcome`, whether the task's strings are counted yet

```tsx
<TaskReport
  report={read}
  analysis={analysis}
  step={step}
  unit={unit}
  financial={financial}
  reloading={false}
  {...actions}
/>
```

The app loads the figures and passes the dialogs for time and pricing as functions.
