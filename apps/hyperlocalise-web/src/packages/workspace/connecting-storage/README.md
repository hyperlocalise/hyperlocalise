# Connecting storage

The S3 buckets of a workspace that releases can be delivered from.

- `destinations.ts`: `StorageDestination`, what a form sends, and `DestinationError`, why the server refused
- `storage-page-view.tsx`: `StoragePageView`, the list, or one destination with its dialogs
- `destination-form-sheet.tsx`: `DestinationFormSheet`, adds or edits one, also from a new distribution in Releases
- `destination-form.ts`: checks what was typed and puts the server's reasons into words
- `filling-forms/`, `viewing-destinations/`: the parts of the form and the page

```tsx
<DestinationFormSheet onClose={close} onSubmit={(input) => withDestinationError(create(input))} />
```

The package doesn't load or save. `CdnDestinationsPageContent` in the app does.
