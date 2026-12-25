# Adding guidelines

The page that adds a guideline from a file, typed text or Notion pages, and where the guideline applies.

- `guideline-upload-form.tsx`: `GuidelineUploadForm`, the whole page
- `guideline-upload-store.ts`: `GuidelineUploadStore`, what people chose. The app creates it
- `guideline-scope-bar.tsx`: `GuidelineScopeBar`, the locales and projects
- `guideline-upload-section.tsx`: `GuidelineUploadSection`, the place for a file and the other sources

```tsx
<GuidelineUploadForm
  store={store}
  projects={projects}
  onUpload={upload}
  backLink={<Link href={list} />}
  {...rest}
>
  {dialogs}
</GuidelineUploadForm>
```

`onUpload` rejects with an error whose message says why. The store opens the dialogs for text and Notion pages, which the
app passes as children. `GuidelineUploadContent` in the app saves the guideline and gives it to the projects.
