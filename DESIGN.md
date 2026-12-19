# Design rules

Rules for building and changing UI in Hyperlocalise. Each rule records why it exists and when it was decided.

## Spacing & layout

- **In grid surfaces (Side by side, Grid + context, Review, All languages), an editor for a message with parts (plural forms, `select` cases) never replaces the row with stacked cards. It shows one line per part: the source part in the source cell and its field in the target cell, with each pair lined up. Stacked cards, with the source above each field, are only for the Edit string panel.**
  Why: translators compare the source and translation line by line in the grid. Stacked cards break that comparison and make the row much taller.
  Example: [`content-editor-plural-forms-condensed.tsx`](apps/hyperlocalise-web/src/components/content-editor/editor/content-editor-plural-forms-condensed.tsx) (grid) and [`content-editor-plural-forms-stacked.tsx`](apps/hyperlocalise-web/src/components/content-editor/editor/content-editor-plural-forms-stacked.tsx) (Edit string panel).
  <!-- 2026-12-19: "how about side-by-side condense?", then picked "Condensed + Stacked" over Ledger and Focus (HL-1374) -->

## Surfaces

- **In `ViewToolbar` bars, built-in views rest borderless and take a Dew wash (`bg-primary-muted text-primary`) when active; user-saved views use bordered pills (`border-border bg-card`) with a Phosphor `duotone` bookmark or icon; right-side utility controls rest `quiet` and promote to Dew `pill` (`data-active`) only when active; and popovers use Hyperlocalise's frosted glass surface (`rounded-2xl bg-popover/95 backdrop-blur-xl`).**
  Why: preserves Linear-like scannable density while keeping dense grids like the Content Editor visually calm and unmistakably Hyperlocalise (Dew accents, frosted `rounded-2xl` menus, Phosphor `duotone` active glyphs).
  Example: [`view-toolbar.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx).
  <!-- 2026-12-19: "i prefer the linear crisp but it's too much alike Linear, any suggestions to make it with our flavor, what about our design system and icon", then "approve editorial quiet" -->

## Interaction

- **List and editor screens with views, filters, and display controls always compose `ViewToolbar` (`apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx`) instead of building per-screen header bars.**
  Why: keeps view switching, saved views, filtering, and display options consistent across workspace screens.
  Example: [`view-toolbar.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx) and [`view-toolbar.stories.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.stories.tsx).
  <!-- 2026-12-19: "this isn't just workspace header, but rather a design system component / pattern" -->
