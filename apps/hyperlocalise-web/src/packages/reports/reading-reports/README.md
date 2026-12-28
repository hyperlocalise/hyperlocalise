# Reading reports

The eight reports of the Reports page, and the tabs around them.

- `reports-layout.tsx`: `ReportsLayout`, the reports in a few groups of tabs with the open one under its filters, and `ReportsSkeleton`
- `activity-tab.tsx`, `word-counts-tab.tsx`, `contributors-tab.tsx`, `time-tab.tsx`, `ai-usage-tab.tsx`, `costs-tab.tsx`, `cost-estimate-tab.tsx` and `budgets-tab.tsx`: one report each
- `activity-report.ts`, `word-counts-report.ts` and the others like them: the figures each report shows

```tsx
<CostsTab costs={read} onDownload={downloadCsv} />
```

The app loads the figures, fetches downloads and saves what a dialog changes. It passes links and
the dialogs for time and budgets as functions.
