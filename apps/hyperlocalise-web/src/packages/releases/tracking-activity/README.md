# Tracking activity

Who did what on the Releases page, day by day.

- `release-activity-feed.tsx`: `ReleaseActivity`, the list with its filters
- `release-activity.ts`: `ReleaseActivityEntry` and the filters

```tsx
<ReleaseActivity views={views} entries={entries} filters={filters} older={older} {...rest} />
```

`releases-activity-tab.tsx` in the app loads the entries.
