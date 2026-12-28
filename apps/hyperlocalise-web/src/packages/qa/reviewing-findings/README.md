# Reviewing findings

What a QA scan found, and what people do about it: read it, fix it, ignore it, or mark an error themselves.

- `qa-findings-table.tsx`: `QaFindingsTable`, one row per finding, errors first, with the details of one beside the list
- `qa-finding-filter-bar.tsx`: `QaFindingFilterBar`, the search and filters above it. The values are in `qa-filters-store.ts` and `qa-search-store.ts`
- `qa-breakdown.tsx`: `QaBreakdown`, the findings by check, language or project, and `QaBreakdownRail`, the column they are in
- `qa-mqm-error-form.tsx`: `QaMqmErrorForm`, to mark an error or change what kind it is. The content editor uses it too
- `qa-check-setting-card.tsx`: `QaCheckSettingCard`, how strict a finding's check is
- `guideline-passage.tsx`: `GuidelinePassage`, the part of a guideline that a finding is about
- `qa-export-menu.tsx`: `QaExportMenu`, to download the findings as CSV or Excel
- `qa-findings-skeleton.tsx`, `qa-clean-scan.tsx`: what shows while findings load, and when there are none
- `qa-finding.ts`: a finding. `qa-finding-actions.ts`: what people can do with one

```tsx
<QaFindingsTable
  findings={findings}
  total={total}
  shownCount={findings.length}
  canPromote
  actions={actions}
  renderReviewLink={(finding) => <Link href={finding.editorHref} />}
/>
```

The table doesn't save anything. Each of its `actions` returns a promise, and the table shows that it is
going on, that it is done, or why it failed. `WorkspaceQaFindingsTable` in the app saves to go-svc, and
adds the menus for Linear and Jira.
