# Choosing translations

A memory can hold several translations of one text in one language. This page asks which one translators should see,
one text at a time, and archives the rest. An archived entry is never suggested, and Undo brings it back.

- `choose-translations-page.tsx`: `ChooseTranslationsPage`, the page
- `archive-drafts-offer.tsx`: the first screen, which archives the drafts beside a single approved translation together
- `text-question.tsx`: the question about one text, with its translations
- `text-list.tsx`: every text with what was chosen, and Undo
- `differing-texts.ts`: the texts, and `ChooseTranslationsActions`, how the app saves a choice
- `store/`: `ChoosingStore`, what was chosen, and `ChoosingController`, which saves the choices one after another

Nothing is chosen for people when two translations are approved: one text can need two translations.

```tsx
<ChooseTranslationsPage
  memory={memory}
  texts={texts}
  summary={summary}
  onDecide={decide}
  onUndo={undo}
  {...rest}
/>
```

`WorkspaceChooseTranslationsPage` in the app loads the texts and calls the server.
