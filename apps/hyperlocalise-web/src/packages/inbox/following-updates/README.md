# Following updates

What the updates of an Inbox say, and whether they wait for their reader. The bell and the Inbox page share it.

- `inbox-updates.ts`: `InboxNotification`, and which kind of update it is now: a task can be done since it was sent
- `inbox-update-row.tsx`: `InboxUpdateRow`, one update under the bell, and the words for due dates and urgent files
- `inbox-view-switch.tsx`: `InboxViewSwitch`, "Needs you" and "Other"
- `unread-dot.tsx`: `UnreadDot`, which marks an update as read

```tsx
<InboxUpdateRow
  update={update}
  audience="member"
  now={now}
  renderLink={(link) => <Link href={href} {...link} />}
  actionLink={null}
  onRead={read}
  onOpen={close}
/>
```

The package doesn't load updates or know the app's addresses. `InboxBell` and `WorkspaceInboxUpdateRow` in the app do.
