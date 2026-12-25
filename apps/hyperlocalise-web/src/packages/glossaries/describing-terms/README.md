# Describing terms

What a term is: its part of speech, gender, type and status, to read or to pick.

- `glossary-term-property-pickers.tsx`: the pickers (`PartOfSpeechPicker`, `GenderPicker`, `TermTypePicker`), all of
  them in one row with the status (`GlossaryTermMetadataFields`), and the read-only versions (`PartOfSpeechDisplay`,
  `GenderDisplay`, `TermTypeDisplay`, `StatusLabel`, `TermStatusIcon`)

```tsx
<GlossaryTermMetadataFields value={term} onChange={setTerm} />
```

The values and what they mean are in `src/lib/glossary/glossary-term-properties.ts`, which the server uses too.
