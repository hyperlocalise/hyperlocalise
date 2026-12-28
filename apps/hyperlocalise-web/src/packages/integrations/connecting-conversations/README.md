# Connecting conversations

The rows of the places where people talk to our agent.

- `slack-integration-row.tsx`: `SlackIntegrationRow`
- `email-integration-row.tsx`: `EmailIntegrationRow`, with the address to write to
- `slack-agent-view-model.ts`: what the Slack row says in each state

```tsx
<EmailIntegrationRow
  emailAgent={emailAgent}
  isLoading={false}
  isError={false}
  canManage
  onEnabledChange={setEnabled}
/>
```

`workspace-slack-integration-row.tsx` and `workspace-email-integration-row.tsx` in the app load and save.
