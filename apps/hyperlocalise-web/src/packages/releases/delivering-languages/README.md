# Delivering languages

Which languages apps may load, and which language each request gets.

- `distribution-delivery.tsx`: `DistributionDelivery`, the languages with their live and waiting strings and a switch each, and `DeliveryLoadState`
- `language-mapping.tsx`: `LanguageMapping`, the rules for locales that apps ask for
- `language-delivery.ts`: `LanguageDelivery`, and `requestsAffectedByTurningOff`

```tsx
<LanguageMapping delivery={delivery} canEdit onSaveRule={save} onRemoveRule={remove} {...rest} />
```

`WorkspaceDistributionDelivery` and `WorkspaceLanguageMapping` in the app load and save.
