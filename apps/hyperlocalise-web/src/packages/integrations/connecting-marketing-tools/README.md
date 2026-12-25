# Connecting marketing tools

The panel of each email and messaging product on the Integrations page.

- With an API key: `LoopsConnectionPanel`, `BrazeConnectionPanel`, `IterableConnectionPanel` and `CustomerIoConnectionPanel`, which share `pasting-keys/`
- By signing in: `MailchimpConnectionPanel`, `HubspotConnectionPanel` and `IntercomConnectionPanel`, which share `signing-in/`
- `sign-in-window-blocked.ts`: `SignInWindowBlocked`, what `onConnect` rejects with when the browser blocks the sign-in window

```tsx
<IterableConnectionPanel
  service={service}
  connection={connection}
  canManage
  isReady
  expanded={expanded}
  onExpandedChange={setExpanded}
  savedRegion="eu"
  onSave={save}
  onDisconnect={disconnect}
/>
```

The `workspace-…-connection-panel.tsx` files in the app load and save.
