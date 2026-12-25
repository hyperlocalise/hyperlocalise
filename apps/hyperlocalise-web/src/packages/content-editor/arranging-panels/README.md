# Arranging panels

Which panels the content editor has, where they are, and how people move them.

- `panels.ts`: every panel, with its name, icon, usual place and the files it applies to.
- `layout-model.ts`, `layout-slots.ts`: the layout and the changes people make to it, as plain functions.
- `layout-store.ts`: the layout of the open file, with hide, lock and undo. The app makes it.
- `starting-layouts.ts`, `layout-picker.tsx`, `layout-thumbnail.tsx`: the layouts to start from.
- `layout-changes.ts`, `layout-labels.ts`: what a change did, in words.
- `fixed-layouts.ts`, `visible-panels.ts`: the panels where there is no room to move them.
- `remembered-panels.ts`: which side panels this browser keeps closed.
- `panel-menu.tsx`, `panel-badge.tsx`, `panel-unavailable.tsx`, `panel-skeletons.tsx`: the parts of a panel.
- `docking-compass.tsx`, `drop-place.ts`, `use-drag-threshold.ts`: moving a panel, and saying where it lands.

The app says what each panel shows, draws the panels, runs the tour, and saves the layout to the account.
