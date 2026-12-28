# Writing emails

A workspace's own subject and message for the emails people get about their work.

- `emails-page-view.tsx`: `EmailsPageView`, every email and which ones are in the workspace's words
- `email-sheet.tsx`: `EmailSheet`, where people write one, look at it and send themselves a test
- `email-names.ts`: the emails that can be written, in groups, with their names
- `emails.ts`: `SavedEmail`, `EmailDraft`, `EmailRules` and the other types

```tsx
<EmailsPageView saved={saved} rules={rules} loadPreview={loadPreview} onSave={save} {...rest} />
```

The package doesn't load, save or send. `NotificationEmailsPageContent` in the app does.
