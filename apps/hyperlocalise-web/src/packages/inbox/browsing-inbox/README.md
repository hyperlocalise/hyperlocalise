# Browsing the Inbox

The list of conversations and notifications: what waits for the reader first, then the rest by day.

- `inbox-list.tsx`: `InboxList`, the list with its two views, filters and keys
- `inbox-page-store.ts`: `InboxPageStore`, the filters, the open item and unsent replies. The app creates it
- `inbox-selection.ts`: which item is open, and the link of a row
- `inbox-notification.ts`: `InboxIssueNotification`, what the Inbox knows about a notification
- `inbox-list-grouping.ts`, `inbox-list-filters.ts`, `inbox-view-format.ts`: rows, days, filters and saved views
- `inbox-notification-preview.ts`: a notification in one line
- `inbox-list-item-visuals.ts`, `inbox-locale-chip.tsx`, `inbox-job-due.ts`: icons, colours, languages and due dates

```tsx
<InboxList
  {...lists}
  selection={selection}
  renderItemLink={(item, link) => <Link href={hrefOf(item)} {...link} />}
/>
```

The package doesn't load or navigate. `InboxPageContent` and `InboxPageView` in the app do.
