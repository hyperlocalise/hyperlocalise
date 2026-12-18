# Design rules

Rules for building and changing UI in Hyperlocalise. Each rule records why it exists and when it was decided.

## Spacing & layout

- **In grid surfaces (Side by side, Grid + context, Review, All languages), an editor for a message with parts (plural forms, `select` cases) never replaces the row with stacked cards. It shows one line per part: the source part in the source cell and its field in the target cell, with each pair lined up. Stacked cards, with the source above each field, are only for the Edit string panel.**
  Why: translators compare the source and translation line by line in the grid. Stacked cards break that comparison and make the row much taller.
  Example: [`content-editor-plural-forms-condensed.tsx`](apps/hyperlocalise-web/src/components/content-editor/editor/content-editor-plural-forms-condensed.tsx) (grid) and [`content-editor-plural-forms-stacked.tsx`](apps/hyperlocalise-web/src/components/content-editor/editor/content-editor-plural-forms-stacked.tsx) (Edit string panel).
  <!-- 2026-12-19: "how about side-by-side condense?", then picked "Condensed + Stacked" over Ledger and Focus (HL-1374) -->
