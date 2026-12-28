# Browsing glossaries

The workspace's glossaries, its own and those of a TMS: find one, open it, or make a new one.

- `glossaries-page-view.tsx`: `GlossariesPageView`, the list with its search, filters and the New glossary dialog
- `glossaries-empty-state.tsx`: `GlossariesEmptyState`, what a glossary is for while there are none
- `connect-provider-button.tsx`: `ConnectProviderButton`, the way to a TMS from the empty page
- `glossary-list.ts`: `GlossaryListRow`, what the list knows about a glossary, the order of the list, and
  `GlossaryListLinks`

```tsx
<GlossariesEmptyState onCreate={openCreateDialog} />
```

The package doesn't load glossaries or know the app's addresses. `GlossariesPageContent` in the app does both. It
also passes the TMS logos and the picker for a TMS project, because those need the app's connections.
