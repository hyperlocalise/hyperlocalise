# Editing flags

A feature flag and the JSON value apps get with it.

- `flag-page.tsx`: `HyperlabFlagPage`, a flag and the versions that use it, or its always-on value
- `create-flag-dialog.tsx`: `HyperlabCreateFlagDialog`
- `assignment-dialog.tsx`: `AssignmentDialog`, adds the flag to a version or changes its value there
- `flag-kind-badge.tsx`: `FlagKindBadge`
- `json-editor.tsx`: `HyperlabJsonEditor`, a text field with line numbers that says what is wrong
- `flag-json.ts`: reads the text, and finds a key that is there twice
- `flag.ts`: `HyperlabFlag`, its value and its use in an experiment
- `flag-store.ts`: `HyperlabFlagStore` (MobX), the unsaved description and value
