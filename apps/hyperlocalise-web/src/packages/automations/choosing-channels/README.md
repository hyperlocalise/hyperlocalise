# Choosing channels

Where an automation posts its results.

- `slack-channel-field.tsx`: `SlackChannelField`, a Slack channel by its ID, with what Slack says about it

```tsx
<SlackChannelField
  value={channelId}
  lookup={{ status: "found", name: "release-notes", private: false }}
  onChange={setChannelId}
/>
```

The app checks the ID and asks Slack about it once typing pauses, and passes the answer as `lookup`.
