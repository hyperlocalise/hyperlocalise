# Chatting with AI

The parts of a conversation with an agent: the box you write in, the reply, and what the agent does on the way.

- `prompt-input.tsx`: `PromptInput`, the message box with its buttons, and `PromptInputProvider`, which keeps the draft
- `attachments.tsx`: `Attachments`, files added to a message
- `message-response.tsx`: `MessageResponse`, a reply written in Markdown, also while it arrives
- `reasoning.tsx`: `Reasoning`, what the agent thinks, open while it thinks
- `tool.tsx`: `Tool`, one thing the agent did, with what went in and came out
- `explore-tool-activity.tsx`: `ExploreToolActivity`, one line for many searches and reads. `tool-activity.ts` does the grouping
- `agent-todo-progress.tsx`: `AgentTodoProgress`, the steps the agent plans to take
- `sources.tsx`: `Sources`, the pages a reply is based on
- `conversation-empty-state.tsx`: `ConversationEmptyState`, before the first message
- `agent-message-head.tsx`: `AgentMessageHead`, the agent's face and name above a reply, or what it does until the reply starts
- `agent-pulse.tsx`: `AgentPulse`, the unicorn that moves while the agent works
- `ai-element-error-boundary.tsx`: `AiElementErrorBoundary`, so one broken part doesn't take the conversation with it

```tsx
<AiElementErrorBoundary scope="message" onError={report}>
  <MessageResponse isAnimating={isStreaming}>{text}</MessageResponse>
</AiElementErrorBoundary>
```

The app loads and sends the messages. It also passes `onError` and `onRenderError`, to report the
parts that could not be drawn.
