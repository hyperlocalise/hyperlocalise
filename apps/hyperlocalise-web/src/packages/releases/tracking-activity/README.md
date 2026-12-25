# Tracking activity

Who did what on the Releases page, day by day.

- `release-activity-feed.tsx`: `ReleaseActivity`, the list with its filters
- `release-activity.ts`: `ReleaseActivityEntry` and the filters
- `group-by-day.ts`: `groupByDay`

```tsx
<ReleaseActivity entries={entries} filters={filters} timeZone={timeZone} older={older} {...rest} />
```

`releases-activity-tab.tsx` in the app loads the entries.
