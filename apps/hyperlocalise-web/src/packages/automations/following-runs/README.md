# Following runs

What an automation did: the run that just started, and every run before it.

- `started-runs.tsx`: `AutomationStartedRuns`, which follows what Run now started until it is over. `followStartedRuns` says when to stop looking
- `run-history.tsx`: `RunHistoryTable`, a row for each run that opens to `RunDetails`
- `run-status-badge.tsx`: `AutomationRunStatusBadge`, for a run or for one step in it
- `run-summary.ts`: reads a run's summary, which is free-form JSON, by its structure
- `automation-run.ts`: `AutomationRun`, one run

```tsx
<RunHistoryTable runs={runs} openRunId={runId} />
```

The package doesn't load runs. The app's own run records fit `AutomationRun` as they are.
