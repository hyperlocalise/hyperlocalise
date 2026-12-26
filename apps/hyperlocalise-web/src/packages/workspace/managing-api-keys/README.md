# Managing API keys

Personal keys for the API and the command line: which there are, what they may do and when they stop.

- `api-keys.ts`: `ApiKey` and `formatKeyDate`
- `api-keys-table.tsx`: `ApiKeysTable`
- `api-key-dialogs.tsx`: `CreateApiKeyDialog`, `EditApiKeyDialog` and `RevokeApiKeyDialog`

```tsx
<CreateApiKeyDialog available={grantable} onClose={close} onCreate={(input) => create(input)} />
```

The package doesn't load or save. `ApiKeySettingsPageContent` in the app does, and shows a new key once.
