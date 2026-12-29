# Browsing distributions

The distributions of a project: which ones there are and whether apps get them.

- `distribution-list.tsx`: `DistributionList`, the table with search, filters and pages
- `distribution-status-badge.tsx`: `DistributionStatusBadge`
- `releases-states.tsx`: what the Releases page shows while it loads, fails or has nothing
- `distribution.ts`: `Distribution`, its status and the filters
- `release-load.ts`: `ReleaseLoad`, what a part needs from a query of the app

```tsx
<DistributionList
  distributions={distributions}
  canManage
  views={views}
  distributionLink={(distribution) => <Link href={hrefOf(distribution)} />}
  onReview={review}
  {...rest}
/>
```

`release-distributions-tab.tsx` in the app loads the list and keeps the open distribution in the address.
