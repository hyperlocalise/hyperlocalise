# Connecting Slack

Offers a workspace a Slack channel shared with our team.

- `slack-invite-card.tsx`: `SlackInviteCard` and `SlackInviteCardSkeleton`

```tsx
<SlackInviteCard logo={logo} invited={false} onRequest={request} onDismiss={dismiss} />
```

The app loads the state, sends the request and passes in what is pending, done or failed.
