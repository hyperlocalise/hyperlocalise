# Auditing domains

A crawl of a whole domain that scores how well it is localised, and what to fix.

- `domain-audit.tsx`: `DomainAudit`, the run that goes on, the last result and every run before it
- `audit-findings.tsx`: `AuditFindings`, the checks of one run and its findings. `onShowMore` adds the next ones
- `domain-audit-run.ts`: `DomainAuditRun`, `AuditRunDetail` and `AuditFindingsFilter`

The app loads the findings of each filter, because a run can have thousands:

```tsx
const [filter, setFilter] = useState(ALL_AUDIT_FINDINGS);
<AuditFindings
  detail={detail}
  comparesRuns
  filter={filter}
  onFilterChange={setFilter}
  onShowMore={loadMore}
/>;
```
