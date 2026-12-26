# Listing connections

What the products share that can have several connections.

- `connection-list.tsx`: `ConnectionList`, the names with their details and buttons
- `connections-row.tsx`: `ConnectionsRow`, a row that lists connections, adds one with a name and a key, and removes one
- `use-disconnect-question.tsx`: `useDisconnectQuestion`, asks before a connection is removed and says there why it failed

```tsx
const question = useDisconnectQuestion({
  service: "Figma",
  description,
  warning,
  onDisconnect,
  onDone,
});

<Button onClick={() => question.ask(connection)}>Disconnect</Button>;
{
  question.dialog;
}
```

The packages of the products use these. The app doesn't use them itself.
