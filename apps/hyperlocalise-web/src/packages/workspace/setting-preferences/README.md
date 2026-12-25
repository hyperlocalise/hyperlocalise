# Setting preferences

What one person sets for themselves: their name, how the app looks and what they are notified of.

- `account-details.tsx`: `AccountDetails`, their name and email
- `app-preferences-form.tsx`: `AppPreferencesForm`, theme, language, time zone and the content editor's rows
- `notification-preferences-form.tsx`: `NotificationPreferencesForm`, which updates they hear of, in the Inbox, by email and in Slack, and from which projects

```tsx
<AppPreferencesForm
  preferences={preferences}
  languageName="日本語"
  onChange={(change) => save(change)}
  {...rest}
/>
```

The package doesn't load or save. `AccountProfileForm`, `PreferencesForm` and `NotificationPreferencesSection` in the
app do.
