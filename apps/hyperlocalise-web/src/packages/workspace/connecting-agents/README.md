# Connecting agents

How to connect an agent, such as Claude or Cursor, to the workspace, where the docs are, and how to
disconnect it again.

- `connect-agent-card.tsx`: `ConnectAgentCard`, the command to copy for each agent
- `connected-agents.tsx`: `ConnectedAgents`, the agents a person connected, each with a Disconnect button
- `developer-resources.tsx`: `DeveloperResources`, links to the docs
- `agent-clients.ts`: the agents, their setup guides and commands
- `developer-resource-urls.ts`: the addresses of the docs

```tsx
<ConnectAgentCard compact />
<ConnectedAgents agents={agents} onRetry={reload} onDisconnect={disconnect} />
```

The app loads the agents and ends their access. `onDisconnect` returns a promise, and the question stays
open with the reason when it rejects.
