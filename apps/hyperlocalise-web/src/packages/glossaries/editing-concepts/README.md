# Editing concepts

The page of one glossary concept: what it means, and its terms in every language.

- `glossary-concept-editor.tsx`: `GlossaryConceptEditor`, the page, for a saved concept and for a new one
- `glossary-concept-store.ts`: `GlossaryConceptStore`, what people typed and what to save. The app creates one per
  concept
- `glossary-concept-skeleton.tsx`: `GlossaryConceptSkeleton`, the page while it loads
- `describing-concepts/concept-picture-field.tsx`: the concept's picture. It uploads at once with `onUploadPicture`, and the
  concept takes it on Save
- `edited-concept.ts`: `EditedConcept`, `EditedTerm`, and what the store gives to save
- `available-term-locales.ts`: `availableTermLocales`, the languages to offer for a new term

```tsx
const [store] = useState(() => new GlossaryConceptStore({ creating: false }));
<GlossaryConceptEditor store={store} onSave={save} onDelete={remove} {...rest} />;
```

`onSave` and `onDelete` reject with an error whose message says why. `GlossaryConceptDetail` in the app loads the
concept into the store, saves it, and asks before people leave with unsaved changes.
