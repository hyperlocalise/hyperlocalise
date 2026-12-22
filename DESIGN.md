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

- **Lists and long text that scroll inside a panel, dialog or card use `ScrollArea`, or `maxHeight` on `List`. Content blurs and fades at the bottom while there is more to read, and at the top once scrolled down. `DialogBody`, `SheetBody`, `scroll="content"` on a dialog or sheet, menus and pickers already do this. Don't write `overflow-y-auto` with a gradient or `backdrop-blur` by hand.**
  Why: scrollbars stay hidden until people scroll, so without the blur a cut-off list looks finished. One component keeps the effect cheap, right on every surface colour, and off for people who ask for less transparency or more contrast.
  Not for: the page itself, code and text fields (the cursor would sit in the blur), tables with a sticky header, or collapsed text with a "Show more" button.
  Example: [`scroll-area.tsx`](apps/hyperlocalise-web/src/components/ui/scroll-area.tsx) and the Long Text story in [`scroll-area.stories.tsx`](apps/hyperlocalise-web/src/components/ui/scroll-area.stories.tsx).
  <!-- 2026-12-22: "we also want the design pattern for scrolling list with blur bottom (When there are things to scroll) and blur top when scrolled down. Very good for long text" (HL-1867) -->

## Interaction

- **List and editor screens with views, filters, and display controls always compose `ViewToolbar` (`apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx`) instead of building per-screen header bars.**
  Why: keeps view switching, saved views, filtering, and display options consistent across workspace screens.
  Example: [`view-toolbar.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.tsx) and [`view-toolbar.stories.tsx`](apps/hyperlocalise-web/src/components/ui/view-toolbar.stories.tsx).
  <!-- 2026-12-19: "this isn't just workspace header, but rather a design system component / pattern" -->

## Motion

Token values are in [`DESIGN-TOKENS.md`](apps/hyperlocalise-web/DESIGN-TOKENS.md#motion).

- **All motion follows the Emil skills in [`.agents/skills`](.agents/skills): use `animate` to build it and `review-animations` to check it.**
  Why: one source of judgement keeps motion consistent across components and feature code.
  <!-- 2026-12-23: "Use the emil skills for any animation and ui guidance", then "write all" -->
- **Actions started from the keyboard never animate: shortcuts, arrow keys and menus opened with a key show their result at once.** Pointer actions on the same component may animate.
  Why: keyboard actions repeat all day, and a transition makes each one feel slower.
  Example: `data-[modality=keyboard]:transition-none` in [`dropdown-menu.tsx`](apps/hyperlocalise-web/src/components/ui/dropdown-menu.tsx).
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
- **Product UI motion uses the duration tokens (`duration-enter`, `duration-exit`, `duration-feedback`, `duration-move`) with `ease-out-quint`, never `ease-in`.** DropdownMenu (100ms) and Tooltip (125ms) stay faster on purpose. Marketing pages may run longer.
  Why: shared timing makes the app feel like one product, and `ease-in` starts slowly just when the user is watching.
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
- **Reduced motion removes movement and keeps a fade. Never remove all feedback.** Loading uses `Spinner`, which fades in place. Scripted scrolls use `preferredScrollBehavior()`.
  Why: a frozen spinner looks stuck, and a fade still shows that something changed.
  Example: [`spinner.tsx`](apps/hyperlocalise-web/src/components/ui/spinner.tsx) and [`scroll-behavior.ts`](apps/hyperlocalise-web/src/lib/primitives/scroll-behavior.ts).
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
- **Expandable sections always glide open and closed with `collapsible-panel-motion`, except when opened from the keyboard. Put padding on an element inside the panel, never on the panel.**
  Why: a section that pops open makes the content below it jump. Padding on the panel is part of its measured height, so it snaps at both ends.
  Example: `ToolContent` in [`tool.tsx`](apps/hyperlocalise-web/src/components/ai-elements/tool.tsx).
  <!-- 2026-12-23: proposed in the animation review, approved with "write all" -->
