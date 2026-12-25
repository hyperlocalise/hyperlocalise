# Browsing integrations

The rows of the Integrations page, and what every connection has.

- `integration-row.tsx`: `IntegrationRow`, `CollapsibleIntegrationRow`, `IntegrationRowFrame` for a row with its own action, `IntegrationCategoryLabel` and `IntegrationCategoryCard`
- `reconnect-hint.tsx`: `ReconnectHint`, for a connection that stopped working
- `disconnect-dialog.tsx`: `ConnectionDisconnectDialog`, the question before a connection is removed
- `service-connection.ts`: `ConnectedService`, `ServiceConnection` and `ConnectionPanelProps`, what the panel of a product gets

```tsx
<IntegrationRow
  name="Loops"
  description="Emails and campaigns"
  icon={logo}
  action="connect"
  onConnect={connect}
/>
```

`use-service-connection.ts` in the app loads a connection and gives a panel its props.
