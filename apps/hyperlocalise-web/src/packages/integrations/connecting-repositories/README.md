# Connecting repositories

The rows for GitHub, GitLab and Bitbucket on the Integrations page.

- `github-integration-row.tsx`: `GitHubIntegrationRow`, with the repositories people turn on
- `gitlab-server-connection-panel.tsx`: `GitLabServerConnectionPanel`, for GitLab.com and for servers of the company
- `gitlab-connection-status.tsx`: `GitLabConnectionStatus`, what a check of a connection says
- `gitlab-egress-addresses.tsx`: `GitLabEgressAddresses`, our addresses for a server's allowlist
- `bitbucket-connection-panel.tsx`: `BitbucketConnectionPanel`

```tsx
<BitbucketConnectionPanel
  connection={connection}
  isLoading={false}
  isError={false}
  canManage
  expanded={expanded}
  onExpandedChange={setExpanded}
  onConnect={signIn}
  onDisconnect={disconnect}
/>
```

`workspace-github-integration-row.tsx`, `workspace-gitlab-server-connection-panel.tsx` and `workspace-bitbucket-connection-panel.tsx` in the app load and save.
