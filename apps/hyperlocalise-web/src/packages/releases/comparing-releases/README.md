# Comparing releases

The releases of a distribution, and what each one changed.

- `release-history.tsx`: `ReleaseHistory` and `ReleaseStatusBadge`
- `release-comparison.tsx`: `ReleaseComparison`, one release next to the one before it, and `ReleaseNotFound`
- `release-person.tsx`: `ReleasePerson`, who published it
- `date-range-filter.tsx`: `DateRangeFilter`, also used by the activity
- `release-comparisons.ts`: the types, and where someone is in the history

```tsx
<ReleaseHistory
  history={history}
  filters={filters}
  onFiltersChange={setFilters}
  onShowMore={loadOlder}
  onOpenRelease={open}
  {...rest}
/>
```

`WorkspaceReleaseHistory` and `WorkspaceReleaseComparison` in the app load both.
