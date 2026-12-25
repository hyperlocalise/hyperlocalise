# Choosing content

What an automation translates in a connected service, and how.

- `connection-field.tsx`: `ConnectionField`, which connected account to use
- `source-language-field.tsx`: `SourceLanguageField`, the language the content is written in
- `content-picker.tsx`: `ContentPicker`, any number of items from a list with a search field
- `existing-translations-field.tsx`: `ExistingTranslationsField`, what happens to translations the service already has
- `hubspot-content.tsx`, `mailchimp-content.tsx`, `customer-io-content.tsx`: the content of one service as a tree
- `content-item.ts`: `ContentItem` and `LoadedContent`, which says whether a list is loading, failed or ready

```tsx
<ExistingTranslationsField
  id="braze-existing-translation-policy"
  label="Existing Braze translations"
  value={policy}
  onChange={setPolicy}
/>
```

The package loads nothing. The app loads what a service has and passes it as `LoadedContent`.
Customer.io loads the actions of an item when it is opened, so the app returns `CustomerIoActions`
from `renderActions`. Items that are selected but no longer listed stay visible, by their id.
