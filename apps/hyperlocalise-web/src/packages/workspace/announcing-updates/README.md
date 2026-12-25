# Announcing updates

What changed in the product lately, for the person who reads it. Nobody has to go looking for it, and nothing opens by itself.

- `product-update.ts`: `ProductUpdate`, and the rules for what is unread and what still carries a New mark
- `whats-new-popover.tsx`: `WhatsNewPopover`, the button in the bottom bar with its list
- `whats-new-dialog.tsx`: `WhatsNewDialog`, the same list opened from a menu
- `whats-new-list.tsx`: `WhatsNewList`, the updates by month

```tsx
<WhatsNewPopover
  audience="translator"
  updates={updates}
  hasUnread={updates.some((update) => update.unread)}
  releaseNotesLink={<a href={releaseNotesUrl} />}
  renderLink={(link) => <Link {...link} />}
  onOpen={markSeen}
/>
```

An update is unread for 30 days, until someone opens the list. A New mark stays on a feature for 14 days, until someone opens the feature. Updates from before someone joined are neither.

The package doesn't know which updates there are, who may see them or what the account remembers. `components/app-shell/whats-new` in the app does, and new updates are written there.
