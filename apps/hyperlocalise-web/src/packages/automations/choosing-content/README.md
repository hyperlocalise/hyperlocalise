# Choosing content

What an automation translates in a connected service, and how. Each field is an `OptionRow`, so put
them in an `OptionSection`: What comes in, Languages, When a translation exists.

- `connection-field.tsx`: `ConnectionField`, which connected account to use
- `source-language-field.tsx`: `SourceLanguageField`, the language the content is written in
- `content-picker.tsx`: `ContentPicker`, any number of items from a list with a search field
- `language-matches.tsx`: `LanguageMatches`, which language of the service each language goes to, and which are skipped
- `option-note.tsx`: `OptionNote`, what stands in a row while there is nothing to choose
- `existing-translations-field.tsx`: `ExistingTranslationsField`, what happens to translations the service already has
- `hubspot-content.tsx`, `mailchimp-content.tsx`, `customer-io-content.tsx`: the content of one service as a tree
- `content-item.ts`: `ContentItem` and `LoadedContent`, which says whether a list is loading, failed or ready

```tsx
<OptionSection title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}>
  <ExistingTranslationsField value={policy} onChange={setPolicy} />
</OptionSection>
```

The package loads nothing. The app loads what a service has and passes it as `LoadedContent`.
Customer.io loads the actions of an item when it is opened, so the app returns `CustomerIoActions`
from `renderActions`. Items that are selected but no longer listed stay visible, by their id.
