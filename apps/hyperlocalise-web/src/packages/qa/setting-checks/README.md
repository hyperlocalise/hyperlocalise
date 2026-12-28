# Setting checks

The rules of a QA scan: which checks run, how strict each one is, and how the quality score is worked out.

- `qa-settings-dialog.tsx`: `QaSettingsDialog`, the checks and the quality score in two tabs, saved together. `qa-settings-store.ts` holds what people changed but didn't save
- `qa-check.ts`: every check there is. `qa-check-label.ts` has their names
- `qa-policy.ts`: how strict each check is, also per language, and the project's own rules
- `qa-scoring.ts`: the quality score. `quality-domains.ts` has the stricter scores for medical, legal and financial text
- `mqm.ts`: the kinds of errors in MQM, the standard for judging translations. `mqm-label.ts` has their names
- `qa-settings.ts`: the settings as they are saved

```tsx
<QaSettingsDialog
  store={store}
  settings={settings}
  hasGuidelineCheck
  isSaving={isSaving}
  isError={isError}
  onSave={save}
/>
```

The app loads and saves the settings, and creates the `QaSettingsStore`, since other parts of its page
open the dialog. The go-svc service works with the same rules, in `internal/qapolicy` and
`apps/go-svc/qa-report-*.go`, so change them in both places. Server code can use every file here that
isn't a component.
