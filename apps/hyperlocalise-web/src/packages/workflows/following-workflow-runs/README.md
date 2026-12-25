# Following workflow runs

The runs of a workflow and what each step took in and gave back.

- `workflow-runs.tsx`: `WorkflowRuns`, the list and the selected run
- `inspecting-runs/`: the workflow as it was when it ran, private to this package

```tsx
<WorkflowRuns runs={runs} selectedRun={run} onSelectRun={select} onAct={cancelOrRetry} {...rest} />
```

The package doesn't load runs. The app does that and keeps them fresh.
