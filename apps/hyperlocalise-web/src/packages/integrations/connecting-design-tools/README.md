# Connecting design tools

The panels of the design tools, whose plugins use an API key of the workspace.

- `canva-connection-panel.tsx`: `CanvaConnectionPanel`, which can also let a waiting Canva app use a connection
- `figma-connection-panel.tsx`: `FigmaConnectionPanel`
- `choosing-api-keys/`: the row that both share

```tsx
<FigmaConnectionPanel
  logo={logo}
  connections={connections}
  isLoading={false}
  isError={false}
  canManage
  apiKeys={apiKeys}
  showsTokens={false}
  onAdd={add}
  onRegenerateToken={regenerateToken}
  onDisconnect={disconnect}
/>
```

`workspace-canva-connection-panel.tsx` and `workspace-figma-connection-panel.tsx` in the app load and save.
