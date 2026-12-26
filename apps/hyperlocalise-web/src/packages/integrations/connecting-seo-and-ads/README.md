# Connecting SEO and ads

The panels of the products that automations get SEO data from and create ads with. Both connect with an API key.

- `semrush-connection-panel.tsx`: `SemrushConnectionPanel`
- `zernio-connection-panel.tsx`: `ZernioConnectionPanel`
- `pasting-keys/`: the row that both share

```tsx
<SemrushConnectionPanel
  logo={logo}
  connections={connections}
  isLoading={false}
  isError={false}
  canManage
  onAdd={add}
  onDisconnect={disconnect}
/>
```

`workspace-semrush-connection-panel.tsx` and `workspace-zernio-connection-panel.tsx` in the app load and save.
