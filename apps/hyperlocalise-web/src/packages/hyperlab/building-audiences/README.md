# Building audiences

Who takes part, as rules about a visitor such as "Country is JP".

- `criterion-builder.tsx`: `HyperlabCriterionBuilder`, the rules as fields
- `audience-test.tsx`: `HyperlabAudienceTest`, tries the rules on a sample visitor, without the server
- `audience-criterion.ts`: turns the rules into what is saved and back, and into words
- `audience.ts`: `HyperlabAudience`
- `audience-store.ts`: `HyperlabAudienceStore` (MobX), the unsaved audience. It notices when someone
  else saved a newer one
