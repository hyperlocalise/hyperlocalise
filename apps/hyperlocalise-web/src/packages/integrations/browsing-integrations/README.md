# Browsing integrations

The Integrations page, its rows, and what every connection has.

- `integrations-overview.tsx`: `IntegrationsOverview`, the page with its categories
- `integration-row.tsx`: `IntegrationRow`, `CollapsibleIntegrationRow`, `IntegrationRowFrame` for a row with its own action, `IntegrationCategoryLabel` and `IntegrationCategoryCard`
- `connection-state.tsx`: `ConnectionState`, how an account is doing as a circle and a word, on every connected row
- `signed-in-connection-row.tsx`: `SignedInConnectionRow`, for a product that people connect by signing in
- `sign-in-window-blocked.ts`: `SignInWindowBlocked`, what `onConnect` rejects with when the browser blocks the sign-in window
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

`integrations-page-content.tsx` in the app puts the page together. `use-service-connection.ts` loads a connection and gives a panel its props.
