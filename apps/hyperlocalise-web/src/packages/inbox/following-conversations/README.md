# Following conversations

A conversation with the assistant: its messages, the box to answer in and what the answer works on.

- `conversation.ts`: `Conversation`, `ConversationMessage` and the words for where a conversation came from
- `conversation-panel.tsx`: `ConversationPanel`, a conversation with its title, and `NewRequestPanel`
- `conversation-message-list.tsx`: `ConversationMessageList`, what was said, with the assistant's steps and sources
- `agent-reaction.ts`: `agentReaction`, the mark a reply puts on the message it answers
- `reply-composer.tsx`: `ReplyComposer`, the message box, with messages that wait for the assistant's turn to end
- `project-selector.tsx`, `repository-selector.tsx`: the project and the code to work on
- `repository-provider-icon.tsx`: `RepositoryProviderIcon`, the mark of GitHub, GitLab or Bitbucket

```tsx
<ConversationPanel
  conversation={conversation}
  isLoading={false}
  jobs={jobs}
  jobsIsLoading={false}
  composer={composer}
>
  <ConversationMessageList {...messages} />
</ConversationPanel>
```

The package doesn't load, send or know about plans. `WorkspaceConversationPanel`, `WorkspaceConversationMessageList` and
`WorkspaceReplyComposer` in the app do. The chat dock uses the last two.
