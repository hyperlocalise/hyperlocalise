# Tracking glossary changes

What happened to a glossary and to each of its concepts, and how to go back.

- `glossary-activity-feed.tsx`: `GlossaryActivityFeed`, every change to a glossary by day, with filters
- `use-glossary-activity-filters.ts`: `useGlossaryActivityFilters`, what is picked above the feed, and what to ask the
  server for
- `glossary-concept-history.tsx`: `GlossaryConceptHistory`, the page with the changes of one concept. The
  newest change of each thing has Undo, and a version that was changed since can be restored
- `glossary-compare-versions-dialog.tsx`: `GlossaryCompareVersionsDialog`, two versions of a concept side by side
- `glossary-changes.ts`: `GlossaryHistoryEvent`, and how a change and its values read as text
- `glossary-concept-version.ts`: `GlossaryConceptVersion`

```tsx
<GlossaryActivityFeed filters={filters} events={events} status="ready" links={links} {...rest} />
```

The package doesn't load or restore anything. `WorkspaceGlossaryActivityFeed` and `GlossaryConceptHistoryPage` in the
app do.
