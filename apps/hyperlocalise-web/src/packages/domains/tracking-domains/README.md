# Tracking domains

Every domain of a workspace, with its locales, its score and whether it is verified.

- `domain-list.tsx`: `DomainList`, the page's title and the table, or what to do when there is none
- `domain-status-badge.tsx`: `DomainStatusBadge`, verified or not yet
- `domain-page-header.tsx`: `DomainPageHeader`, the title of any domain page, on the seafoam artwork
- `tracked-domain.ts`: `TrackedDomain`, what the list knows about a domain

```tsx
<DomainList
  domains={domains}
  onAddDomain={openDialog}
  onEditLocales={editLocales}
  renderLink={({ domainId, ...link }) => <Link href={domainPath(domainId)} {...link} />}
/>
```

The package doesn't load domains or know the app's addresses.
