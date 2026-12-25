# Setting up steps

The settings of single steps that need no data from the workspace.

- `decide-fields.tsx`: `DecideFields`, the questions AI answers in a Decide step
- `notify-send-fields.tsx`: `NotifySendFields` and `NotifySlackSendFields`, when a message goes out
- `text-step-fields.tsx`: `TextTemplateConfig` and `ConcatenateConfig`
- `setting-labels.ts`: `stepSettingLabelMessage`, the label of a setting, so a problem can name it

```tsx
<NotifySendFields idPrefix="email" send={config.send} onChange={(send) => change({ send })} />
```
