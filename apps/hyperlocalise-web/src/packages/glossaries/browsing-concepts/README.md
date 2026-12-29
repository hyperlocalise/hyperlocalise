# Browsing concepts

The concepts of a glossary: find some, open one, or change several at once.

- `glossary-concept-list.tsx`: `GlossaryConceptList`, the concepts with search, filters, the languages to show
  and the bar for selected ones
- `concept-list-store.ts`: `ConceptListStore`, the filters, sort and selection
- `use-concept-bulk-actions.ts`: `useConceptBulkActions`, deletes concepts or changes the status of their terms, with
  progress and the result
- `glossary-concept-view-format.ts`: how a saved view keeps the filters
- `provider-concept-table.tsx`: `ProviderConceptTable`, the concepts of a glossary that a TMS keeps
- `glossary-concept.ts`: `GlossaryConceptSummary`, what the list knows about a concept

```tsx
<GlossaryConceptList store={store} bulk={bulk} concepts={concepts} onOpen={openConcept} {...rest} />
```

The package doesn't load or save. `NativeGlossaryDetail` in the app keeps the store and `bulk`, so a delete goes on
while people look at another tab, and loads what the store asks for.
