# Setting preferences

What one person sets for themselves: their name, how the app looks and which emails they get.

- `account-details.tsx`: `AccountDetails`, their name and email
- `app-preferences-form.tsx`: `AppPreferencesForm`, theme, language, time zone and the content editor's rows
- `notification-preferences-form.tsx`: `NotificationPreferencesForm`, emails about updates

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
