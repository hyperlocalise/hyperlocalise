# Asking the assistant

The assistant that sets up an automation or a workflow from what someone writes.

- `assistant-panel.tsx`: `AssistantPanel`, the conversation, the reply as it streams and the box to write in
- `assistant-layout.tsx`: `AssistantLayout`, the form with the panel beside it, and `AssistantSidePanel`, which becomes a sheet where there is no room
- `assistant-open-button.tsx`: `AssistantOpenButton`
- `assistant-prompt.tsx`: `AssistantPrompt`, the box to write in, and `AssistantPromptUpgrade` for a plan without AI
- `assistant-summary.tsx`: `AssistantSummary`, the notice above the form: what changed and what is still needed
- `assistant-changes.tsx`: `AssistantCallLine` and `OwnEdits`, the lines that open to list changes
- `assistant-conversation.ts`: the types of a conversation, and which parts of a reply are shown

```tsx
<AssistantLayout open={open} onOpenChange={setOpen} panel={<AssistantPanel {...conversation} />}>
  {form}
</AssistantLayout>
```

The app keeps the session, streams the replies and applies the changes to the page. It also puts each
change into words, since those name the triggers, skills and workflow steps of the page.
