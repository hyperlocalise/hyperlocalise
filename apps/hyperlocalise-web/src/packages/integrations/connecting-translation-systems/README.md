# Connecting translation systems

Crowdin, Phrase, Lokalise and Smartling on the Integrations page.

- `translation-systems-list.tsx`: `TranslationSystemsList`, a row for each system, and the question before one is disconnected
- `tms-provider-credential-panel.tsx`: `TmsProviderCredentialPanel`, the form in a row

```tsx
<TranslationSystemsList
  systems={systems}
  activeKind="crowdin"
  canManage
  isLoading={false}
  projectsLink={<Link href="/projects" />}
  onSave={save}
  onDisconnect={disconnect}
/>
```

`workspace-translation-systems-list.tsx` in the app loads and saves.
