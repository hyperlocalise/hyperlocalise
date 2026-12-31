# Showing pictures

The picture of a glossary concept, on the concept's page and beside a string in the editor.

- `concept-picture.tsx`: `ConceptPicture`, the small picture, which opens at full size
- `glossary-picture.ts`: `storedGlossaryPictureId`, which picture a concept's `figure` names, and
  `glossaryPictureUrl`, where the app serves it

```tsx
<ConceptPicture name="Bezel" imageUrl={glossaryPictureUrl(organizationSlug, fileId)} />
```

A `figure` can also be an address on another site, from an import. Never load it on its own.
