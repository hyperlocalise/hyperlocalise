# Setting up steps

The settings of single steps. Channels and credentials are passed in.

- `decide-fields.tsx`: `DecideFields`, the questions AI answers in a Decide step
- `notify-send-fields.tsx`: `NotifySendFields` and `NotifySlackSendFields`, when a message goes out
- `text-step-fields.tsx`: `TextTemplateConfig` and `ConcatenateConfig`
- `step-channel-field.tsx`: `StepChannelField`, the Slack channel of a step
- `credential-field.tsx`: `CredentialField`, a saved secret
- `step-data-panel.tsx`: `StepDataPanel`, the secrets, loop steps and outputs that a step's own form doesn't show
- `setting-labels.ts`: `stepSettingLabelMessage`, the label of a setting, so a problem can name it

```tsx
<NotifySendFields idPrefix="email" send={config.send} onChange={(send) => change({ send })} />
```
