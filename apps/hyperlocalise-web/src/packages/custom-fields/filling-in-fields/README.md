# Filling in fields

Shows and changes the values of the workspace's own fields on one job or project.

- `custom-fields-card.tsx`: `CustomFieldsCard`, all fields of a job or project, with one form to change them
- `field-rows.tsx`: `FieldRows`, the fields as rows of any `FormDialog`, such as New job
- `field-control.tsx`: `FieldControl`, one field that changes where it stands, such as in a table
- `field-choices.tsx`: `FieldChoices`, the choices of a field in a list to search
- `field-value.tsx`: `FieldValue`, a value to read
- `field-text.ts`: a value as words in the reader's language, and typed words as a value
- `field-draft.ts`: what people typed so far, and what is wrong with it

```tsx
const [draft, setDraft] = useState(() => draftFromValues(fields, values, intl));
<FieldRows fields={fields} draft={draft} tried={tried} onChange={setDraft} />;
// On submit: draftIsReady(fields, draft, intl), then valuesFromDraft(fields, draft, intl)
```

The package doesn't load or save. The app gives it the fields and the values.
