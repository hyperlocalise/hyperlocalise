# Following scans

How a project's QA scans are going: the figures of the latest one, the older ones, and what needs attention.

- `qa-project-overview.tsx`: `QaProjectOverview`, the figures and graphs of one scan, and `QaProjectBreakdown`, its findings by severity, check and language
- `qa-workspace-overview.tsx`: `QaWorkspaceOverview`, the latest scans of every project together. `qa-workspace-summary.ts` adds them up
- `qa-projects-table.tsx`: `QaProjectsTable`, every project with its latest scan
- `qa-run-status.tsx`: `QaRunStatus`, whether a scan is running, failed or left something out
- `qa-scan-picker.tsx`: `QaScanPicker`, to look at an older scan
- `qa-attention-card.tsx`: `QaAttentionCard`, the errors and failed scans to look at, for Overview. `qa-attention.ts` counts them
- `qa-report.ts`: a scan and what it found

```tsx
<QaProjectOverview
  report={report}
  reports={reports}
  cadence="daily"
  backdrop={<QaOverviewBackdrop />}
/>
```

The app loads the scans and follows a running one. It passes the picture behind the figures as
`backdrop`, and its links as elements that get the button's label.
