# Building audiences

Who takes part, as rules about a visitor such as "Country is JP".

- `audience-page.tsx`: `HyperlabAudiencePage`, a new or a saved audience. Before a change to an audience
  that experiments use, it asks to review them
- `audience-selector.tsx`: `HyperlabAudienceSelector`, picks an audience for an experiment
- `criterion-builder.tsx`: `HyperlabCriterionBuilder`, the rules as fields
- `audience-test.tsx`: `HyperlabAudienceTest`, tries the rules on a sample visitor, without the server
- `audience-criterion.ts`: turns the rules into what is saved and back, and into words
- `audience.ts`: `HyperlabAudience`
- `audience-store.ts`: `HyperlabAudienceStore` (MobX), the unsaved audience. It notices when someone
  else saved a newer one
