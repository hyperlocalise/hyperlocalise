# Checking workflows

What is wrong with a workflow and how a test of it went.

- `issue-list.tsx`: `WorkflowIssueList`, the problems that stop a save; `WorkflowSetupChecklist`, what a new workflow still needs
- `real-test-dialog.tsx`: `WorkflowRealTestDialog`, the question before a test does something for real
- `unfinished-test-notice.tsx`: `WorkflowUnfinishedTestNotice`, a test that stopped or waits

```tsx
<WorkflowIssueList issues={issues} nodes={nodes} onSelectNode={openStep} />
```

The package doesn't check or run anything. The editor passes in what it found.
