# Connecting MCP servers

The MCP servers whose tools automations may call.

- `mcp-server-connection-panel.tsx`: `McpServerConnectionPanel`, the servers and the form for a new one
- `mcp-server-allowed-tools.tsx`: `McpServerAllowedTools`, which of a server's tools are allowed

```tsx
<McpServerConnectionPanel
  connections={connections}
  isLoading={false}
  isError={false}
  canManage
  renderTools={(connection) => <McpServerAllowedTools {...tools} />}
  onAdd={add}
  onDisconnect={disconnect}
/>
```

`workspace-mcp-server-connection-panel.tsx` in the app loads and saves.
