# Design tokens

> Status: **color is live** in `src/app/globals.css`: all six intents with their five slots,
> the eight categories, the three elevation levels, and the palette in oklch. Tailwind's default colors are off, so only
> the colors declared there become utilities. **Typography, radius, elevation, overlay layers and
> motion are live** too: product code uses them, and `cn` merges their class names. The
> `src/styles/` file split and the lint rules under Enforcement are still proposed.
>
> The exceptions are marketing pages, emails, charts and illustrations (such as the visual
> editor's sample web page), which may use other sizes, radii, shadows and palette steps.

The palette (`--ds-gray-*`, `--ds-blue-*`, `--ds-red-*`, `--ds-amber-*`, `--ds-green-*`,
`--ds-teal-*`, `--ds-purple-*`, `--ds-pink-*`, `--ds-background-*`) stays as it is. This
document defines the layer above it: what each token **means**, which palette step it points
to in light and dark, and when to use it.

Every palette color is a single `oklch()` value. Wide-gamut screens show the full color and
other screens map it into sRGB, so there are no hex fallbacks.

## Three tiers

| Tier         | Example                                                    | Who uses it                                                         |
| ------------ | ---------------------------------------------------------- | ------------------------------------------------------------------- |
| 1. Palette   | `--ds-blue-700`                                            | Only token definitions, charts and illustrations. Never product UI. |
| 2. Semantic  | `bg-card`, `text-muted-foreground`, `bg-destructive-muted` | All product UI.                                                     |
| 3. Component | `--editor-row-py`, `--chart-band-1`                        | One component or feature, defined next to it.                       |

Palette steps have fixed roles: 100–300 are fills, 400–600 are borders, 700–800 are solids
and 900–1000 are text. Semantic tokens follow those roles.

## Color rules

1. Product UI uses semantic tokens only. `bg-blue-200`, `text-gray-700`, `emerald-*`,
   `rose-*`, `zinc-*` and hex values are not allowed in `.tsx`. The exceptions are emails and
   OG images, which can't read CSS variables, plus charts and illustrations.
2. Tokens switch between light and dark by themselves, so don't add `dark:` color
   overrides. If something looks wrong in dark mode, fix the token, not the component.
3. Every background comes with its own text color: `bg-X` goes with `text-X-foreground`.
   On a `*-muted` tint, use the intent's own color (`bg-success-muted text-success`).
4. Use the `-muted` token for tints, not opacity like `bg-primary/10`. Opacity tints change
   with whatever is underneath, and they don't hold contrast in dark mode.
5. Pick a color by meaning, not by hue. A failed job is `destructive` because it failed,
   not because it should look red.

`hyperlocalise/semantic-colors` checks rules 1, 2 and 4.

## Neutral tokens

### Surfaces

| Token         | Use for                                                             | Light          | Dark            |
| ------------- | ------------------------------------------------------------------- | -------------- | --------------- |
| `background`  | Page canvas                                                         | background-100 | background-100  |
| `card`        | Containers raised from the page: cards, panels (= `surface-raised`) | background-100 | gray-100        |
| `popover`     | Floating layers: menus, popovers, toasts                            | background-100 | gray-200        |
| `muted`       | Recessed areas: wells, table headers, code blocks, disabled fields  | ink at 5%      | gray-1000 at 5% |
| `muted-faint` | Quiet cards and wells that should barely lift off the page          | `muted` at 40% | `muted` at 40%  |
| `sidebar`     | App navigation                                                      | background-200 | gray-100        |
| `overlay`     | Backdrop behind dialogs and sheets                                  | black at 50%   | black at 70%    |

`muted` is translucent, so it stands out by the same amount on the page, a card or a popover. When a
muted element covers something that must not show through, such as a sticky header or a stacked
avatar, use `bg-muted-opaque`. For a quieter fill use `bg-muted-faint`. Don't make `muted` fainter with
opacity like `bg-muted/40`: there is one faint shade, so quiet cards match everywhere.

### Text

| Token               | Use for                                                | Light     | Dark      |
| ------------------- | ------------------------------------------------------ | --------- | --------- |
| `foreground`        | Primary text, headings, values                         | gray-1000 | gray-1000 |
| `muted-foreground`  | Secondary text: descriptions, labels next to values    | gray-800  | gray-900  |
| `subtle-foreground` | Tertiary text: placeholders, timestamps, disabled text | gray-700  | gray-800  |

Use those three levels only. Don't make text lighter with `opacity-*` or `text-foreground/60`.

### Interaction and lines

| Token                                | Use for                                                                                                                             | Light                      | Dark                       |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------- |
| `accent` / `accent-foreground`       | Selected or open fill, and the highlighted item in a menu                                                                           | gray-alpha-200 / gray-1000 | gray-alpha-200 / gray-1000 |
| `secondary` / `secondary-foreground` | Resting fill of secondary buttons and segmented controls                                                                            | gray-100 / gray-1000       | gray-100 / gray-1000       |
| `border`                             | Dividers, card and table borders                                                                                                    | gray-alpha-400             | gray-alpha-400             |
| `border-faint`                       | Quieter dividers and cards inside an area that already has a border                                                                 | `border` at 60%            | `border` at 60%            |
| `input`                              | Form field borders (`border-input`)                                                                                                 | gray-alpha-500             | gray-alpha-500             |
| `ring`                               | Focus ring, and only the focus ring. On feature screens add `ring-inset`, or a negative outline offset when children cover the edge | blue-900                   | blue-900                   |
| `accent-muted`                       | Hover on list rows, menu-like items and ghost buttons                                                                               | gray-alpha-100             | gray-alpha-100             |
| `secondary-hover`                    | Hover on a `secondary` fill                                                                                                         | gray-100, 6% darker        | gray-100, 6% lighter       |
| `skeleton`                           | Loading placeholders                                                                                                                | gray-200                   | gray-300                   |

Every neutral hover is `hover:bg-accent-muted`. Don't write `hover:bg-muted/40` or `hover:bg-accent/50`: there is one hover
shade, and it stays weaker than the `accent` of a selected row.

Write the faint line as `border-border-faint` or `divide-border-faint`, not `border-border/60`.

`border-input` is stronger than `border`, so a field does not look like a divider. It is still below the
3:1 that WCAG 1.4.11 asks for: about 1.6:1 in light mode and 1.9:1 in dark mode. `bg-input/30` fills
use the separate, fainter `--input` value.

## Intent tokens

Six intents, and every one has the same five slots, so any status can be written the same
way.

| Slot          | Utility                                          | Use for                                                                                              |
| ------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| _(base)_      | `text-success`, `border-success`, `ring-success` | Text, icons and outlines in the intent color on any neutral surface or on the intent's `-muted` tint |
| `-solid`      | `bg-success-solid`                               | Strong fill: primary buttons, solid badges, dots, progress bars                                      |
| `-foreground` | `text-success-foreground`                        | Text and icons on `-solid`                                                                           |
| `-muted`      | `bg-success-muted`                               | Tinted container: alerts, soft badges, highlighted rows                                              |
| `-border`     | `border-success-border`                          | Border of a `-muted` container                                                                       |

| Intent        | Meaning                                            | base (L / D)          | -solid (L / D)        | -foreground       | -muted (L / D)        | -border (L / D)       |
| ------------- | -------------------------------------------------- | --------------------- | --------------------- | ----------------- | --------------------- | --------------------- |
| `primary`     | Brand action, links, selection                     | blue-700 / blue-600   | blue-700 / blue-700   | white             | blue-100 / blue-100   | blue-500 / blue-500   |
| `info`        | In progress, queued, informational notices         | blue-700 / blue-600   | blue-700 / blue-700   | white             | blue-100 / blue-100   | blue-500 / blue-500   |
| `destructive` | Errors, failures, deleting or irreversible actions | red-900 / red-900     | red-800 / red-800     | white             | red-100 / red-100     | red-500 / red-500     |
| `success`     | Done, passed, connected, approved                  | green-900 / green-900 | green-900 / green-500 | white             | green-100 / green-100 | green-500 / green-500 |
| `warning`     | Needs attention, partial, near a limit             | amber-900 / amber-900 | amber-700 / amber-700 | ink (both themes) | amber-100 / amber-100 | amber-500 / amber-500 |
| `neutral`     | Draft, archived, skipped, not started              | gray-800 / gray-900   | gray-1000 / gray-1000 | background-100    | gray-100 / gray-200   | gray-alpha-400        |

The dark success solid uses green-500 with white text for 7.11:1 contrast in sRGB,
up from 3.94:1 with green-600. The contrast test checks both appearances for each intent
in both themes against the 4.5:1 normal-text minimum. All other pairs passed with
their existing mappings.

### Hover

Solid and muted fills have a `-hover` token. Use it instead of opacity or a `dark:` override:

- `bg-X-solid hover:bg-X-solid-hover`: 12% darker. `warning` and `neutral` move towards white and the
  page instead, so their text stays readable.
- `bg-X-muted hover:bg-X-muted-hover`: palette step 200 (`neutral`: 200 light, 300 dark). In light mode
  the change is slight, because colored text has to keep 4.5:1. Show `border-X-border` too.

Choosing between tokens:

- **Text, icons, outlines** → the base token: `text-destructive`.
- **A filled button or solid badge** → `bg-X-solid text-X-foreground`.
- **An alert or soft badge** → `bg-X-muted text-X border border-X-border`.
- **Showing a status** → [`StatusBadge`](src/components/ui/status-badge.tsx), which picks the
  color and the icon from what the status means. Keep one map per domain (for example job
  status → kind) in code, not one per component.

## Badge and Alert intents

`Badge` and `Alert` share the typed `SemanticIntent` vocabulary in
`src/components/ui/semantic-intent.ts`: `primary`, `info`, `destructive`, `success`,
`warning`, and `neutral`. Both support `appearance="solid" | "muted"`. Badge also has
`appearance="outline"`: colored border and text without a fill.

```tsx
<Badge intent="info" appearance="muted">New</Badge>
<Badge intent="warning" appearance="outline">Must fix</Badge>
<Alert intent="info" role="status">
    <AlertTitle>Sync is running</AlertTitle>
    <AlertDescription>New strings will appear when it completes.</AlertDescription>
</Alert>
```

- Supplying either `intent` or `appearance` opts into semantic styling. Those props
  take precedence over legacy `variant`; the variant's colors and treatment are ignored.
- In this API, Badge defaults to `intent="primary" appearance="solid"`; Alert defaults
  to `intent="neutral" appearance="muted"`. Choosing an intent alone uses the component's
  default appearance. Choosing an appearance alone uses its default intent, even if a
  legacy variant is also supplied.
- Solid uses `bg-X-solid text-X-foreground` with a matching solid border. Muted uses
  `bg-X-muted text-X border-X-border`. Alert titles, descriptions, icons, and links
  inherit the intent's text color. Alert's layout overrides still go in `className`. Badge
  takes no `className` or `style`: use its props, and put margins on the parent.
- With neither new prop, existing `variant` calls and defaults retain their appearance.
  This includes Badge's solid `success` and muted `warning`/`destructive`, and Alert's
  card surface for both `default` and `destructive`. Nonsemantic Badge variants such as
  `outline`, `secondary`, `ghost`, and `link` remain available.
- Intent never determines announcement urgency. Alert retains `role="alert"` for
  compatibility; callers should explicitly choose `role="status"` for polite live
  updates or `role="note"` for static notices. Badge adds no live region or role.
  The `render` prop still supports linked badges with the existing focus/invalid states.

Storybook's **UI/Badge** and **UI/Alert** light and dark intent matrices show all six
intents in both appearances. Keep status-to-intent mappings in their domain rather than
putting domain states into the shared components.

## Category tokens

For things that need to look different from each other but mean no status: avatars, issue
types, assignees, kinds of value, section icons. Same five slots as the intents.

| Token        | Hue    | base | -solid   | -foreground | -muted | -border        |
| ------------ | ------ | ---- | -------- | ----------- | ------ | -------------- |
| `category-1` | blue   | 900  | 700      | white       | 100    | 500            |
| `category-2` | purple | 900  | 700      | white       | 100    | 500            |
| `category-3` | pink   | 900  | 700      | white       | 100    | 500            |
| `category-4` | teal   | 900  | 700      | white       | 100    | 500            |
| `category-5` | amber  | 900  | 700      | ink         | 100    | 500            |
| `category-6` | green  | 900  | 700      | white       | 100    | 500            |
| `category-7` | red    | 900  | 700      | white       | 100    | 500            |
| `category-8` | gray   | 900  | gray-600 | white       | 100    | gray-alpha-400 |

Steps are the same palette step in both themes; the palette itself flips. Assign categories
in order (1, 2, 3…) and keep the assignment in one map per domain. A category never means a
status: when the color says how something is going, use an intent.

## Surfaces that ignore the theme

Some surfaces must look the same in both themes, like a preview of a customer's web page or a
terminal. Pin the palette on their root with the `light` or `dark` class, then use semantic
tokens inside as usual: `<div className="dark bg-background text-foreground">` stays dark in
light mode. Don't rebuild a fixed theme from hex values.

## Data visualization

| Token                                             | Use for                                        |
| ------------------------------------------------- | ---------------------------------------------- |
| `chart-1` … `chart-5`                             | Categorical series, in that order              |
| `chart-band-1` … `chart-band-4`, `chart-band-new` | Ordered tiers in one hue (Reports match bands) |

Charts may also use palette steps directly. Never reuse chart colors to mean status: use
the intent tokens.

## Brand (marketing only)

`ink`, `navy`, `slate`, `steel` and `fog` are fixed brand colors that don't
change with the theme. Marketing pages, OG images and emails may use them. Product UI may not.
`ink` is also the fixed dark used for `warning-foreground` and text on fixed light
marketing surfaces (`bg-white text-ink`).

## Typography

Google Sans Flex (`font-sans`) for UI copy and headings, with Google Sans Code (`font-mono`) for code and keys.

Google Sans Flex has only Latin letters, with those of Vietnamese. Google Sans comes next and has Arabic, Cyrillic, Greek,
Hebrew, Thai, the scripts of India and more. Chinese, Japanese and Korean are in neither, so they
use the device's font. A browser downloads only the scripts a page shows.

| Role                       | Classes                                                               |
| -------------------------- | --------------------------------------------------------------------- |
| Page title                 | `text-2xl font-semibold`                                              |
| Section title              | `text-lg font-semibold`                                               |
| Card / dialog title        | `text-base font-semibold`                                             |
| Group title                | `text-sm font-semibold`                                               |
| Body                       | `text-sm`                                                             |
| Label, control, button     | `text-sm font-medium`                                                 |
| Meta, caption, helper text | `text-xs text-muted-foreground`                                       |
| Micro: badges, counts, kbd | `text-2xs font-medium` (11px / 16px), or `Text` with `size="xxsmall"` |
| Marketing display          | `text-3xl md:text-6xl font-semibold` for the shared display role      |

Use `Title` with `tagName` for the document outline and `typographyRole` for the visual scale.
The product roles `page-title`, `section-title`, and `card-title` use the same size across
viewport widths. Use `card-title` for card and dialog typography, `group-title` for a part of a
section or form, and `label-title` for the quiet heading over a small group inside a panel. The marketing `display`
role grows at the `md` breakpoint and balances wrapping by default.

The other marketing roles also grow with the window: `marketing-index` for the one or two words over
an index, `marketing-page` for the headline of an article or use case, `marketing-section` and
`marketing-subsection` for its sections, and `marketing-item` for one of several things in a
section. Set `weight` on them where the page needs a lighter or bolder heading.

```tsx
<Title tagName="h1" typographyRole="page-title">Dictionaries</Title>
<Title tagName="h2" typographyRole="section-title">Words</Title>
<Title tagName="h3" typographyRole="card-title">Project glossary</Title>
<Title tagName="h1" typographyRole="display">Talk with the Hyperlocalise team</Title>
```

[`DESIGN.md`](../../DESIGN.md#typography) says which text and which gap go with each title.
[`Section`](src/components/ui/section.tsx) and [`PageHeader`](src/components/ui/page-header.tsx) set both.

Role-based titles require an explicit `tagName`. Set either `typographyRole` or the legacy
`size` prop. Without a role, `Title` keeps its existing size classes and infers its tag
from size when `tagName` is omitted (`xlarge` through `xxsmall` map to `h1` through `h6`,
with `medium` as the default). `TypographyH1` through `TypographyH4` also retain their
existing tag and size defaults. Migrate callers individually by checking their heading
level and replacing size overrides with the appropriate role.

- Use the `normal`, `medium` and `semibold` weights only.
- Don't use arbitrary sizes (`text-[10px]`, `text-[0.68rem]`, `text-[13px]`). Use `text-2xs`,
  `text-xs` or `text-sm`. The exceptions are the content editor's density tokens
  (`--editor-font-size`) and inline code sized in `em`, which has to follow the text around it.
- Use `Text` props before classes: `font="mono"` for keys and code, `numeric="tabular"` for
  numbers that line up or change, and `breakBehavior` for long emails, keys and hashes.
- Set `lang` with `contentLang(locale)` on sources and translations. In the languages of
  `LARGER_TEXT_LANGUAGES`, `text-2xs` is then 12px / 16px, `text-xs` is 13px / 18px and the content
  editor's text is 14px / 20px (Compact) or 15px / 22px (Comfortable). In CSS, the
  `larger-text` variant matches the same languages.

## Radius

| Token          | Size | Use for                                                    |
| -------------- | ---- | ---------------------------------------------------------- |
| `rounded-xs`   | 2px  | Legend swatches, progress segments, tiny thumbnails        |
| `rounded-sm`   | 4px  | Inline marks: kbd, inline code, highlights                 |
| `rounded-md`   | 6px  | Small controls inside controls: checkbox, tags in an input |
| `rounded-lg`   | 8px  | Controls: button, input, select trigger, dialog            |
| `rounded-xl`   | 12px | Menu items, list items in floating layers, table frames    |
| `rounded-2xl`  | 16px | Containers: card, popover, menu, select content            |
| `rounded-full` | —    | Pills, badges, avatars, dots                               |

Don't use `rounded-[1.75rem]`, `rounded-[1.5rem]`, `rounded-3xl` or arbitrary radii in
product UI. There is no plain `--radius` variable: in styles that can't use a class, read
`var(--radius-lg)` and the other steps.

## Elevation

Elevation is a background and a shadow used together. In light mode the backgrounds are all
white and the shadow does the work. In dark mode shadows barely show, so each level up gets a
lighter background.

| Level    | Use for                                    | Background          | Shadow            | Light bg       | Dark bg        |
| -------- | ------------------------------------------ | ------------------- | ----------------- | -------------- | -------------- |
| Floating | Popovers, menus, selects, tooltips, toasts | `bg-popover`        | `shadow-floating` | background-100 | gray-200       |
| Raised   | Dialogs, sheets, toolbars, panels          | `bg-surface-raised` | `shadow-raised`   | background-100 | gray-100       |
| Page     | The page itself, cards in the flow         | `bg-surface`        | `shadow-resting`  | background-100 | background-100 |

- `shadow-resting` is optional: use it for cards that can be picked up or clicked as a
  whole. Cards that only group content keep `border` and no shadow.
- The shadcn names are aliases of these levels: `background` is `surface`, `card` is
  `surface-raised`. Use whichever reads better in the
  component. The `bg-surface-*` names say how high it sits.
- `accent` (selected fill) is a translucent overlay (`gray-alpha-200`), so it shows
  on every level.
- Don't use `shadow-sm`, `shadow-lg`, `shadow-2xl` or arbitrary `shadow-[…rgba…]` values for
  elevation. A raised surface uses `shadow-raised`, a floating one `shadow-floating`.
- A 1px or 3px outline is not elevation: use `ring-*` or `inset-ring-*`.

## Layers

| Utility     | Value | Use for                                                                   |
| ----------- | ----- | ------------------------------------------------------------------------- |
| `z-notice`  | 35    | Cards that report something from a corner: announcements, upload progress |
| `z-docked`  | 40    | Bars fixed to the edge of the window: the app footer                      |
| `z-panel`   | 45    | Panels opened over the page: the chat dock, and a side panel on phones    |
| `z-popover` | 50    | Floating content outside the top layer                                    |

Use a named layer for anything placed against the window. Inside one component, such as a sticky table
header, `z-10` to `z-30` is fine. In a style that can't use a class, read `var(--layer-popover)`.

Dialogs, sheets, menus, selects, tooltips, popovers, hover cards and toasts open in the browser's
top layer, above every z-index. The one opened last is in front, and toasts stay above them all.
Something that must show over an open dialog has to render inside it: a dialog covers the rest of
the page and makes it inert. Use `bg-overlay` for the backdrop.

Dialogs and sheets render at the end of the page. When a surface pins its theme, pass an element
inside that surface to `Dialog`, `AlertDialog` or `Sheet` as `container`, so the backdrop and panel
inherit the pinned palette.

## Motion

| Token                 | Value                            | Use for                                                 |
| --------------------- | -------------------------------- | ------------------------------------------------------- |
| `--duration-exit`     | 120ms                            | Elements leaving                                        |
| `--duration-enter`    | 160ms                            | Elements entering                                       |
| `--duration-feedback` | 150ms                            | Hover, press and selected states                        |
| `--duration-move`     | 200ms                            | Things that change size or position: accordion, sidebar |
| `--duration-progress` | 300ms                            | Progress bars, meters and rings filling up              |
| `--ease-out-quint`    | `cubic-bezier(0.23, 1, 0.32, 1)` | The default curve for all of the above                  |

Use `duration-enter` and `duration-exit` for overlay entry and exit. DropdownMenu (100ms) and Tooltip (125ms)
stay faster on purpose, because people open them all day. Things that follow the pointer, such as a drag preview or zoom, may use
75ms, and marketing pages may run longer. Never use `ease-in`. With reduced motion, keep the opacity change and drop movement.

## Spacing and layout

- Use Tailwind's 4px spacing scale. Don't write arbitrary `p-[13px]` or `gap-[0.35rem]`.
- Features use seven steps: `0.25u`, `0.5u`, `1u`, `1.5u`, `2u`, `3u` and `4u` (2, 4, 8, 12, 16, 24 and
  32px). [`DESIGN.md`](../../DESIGN.md#spacing--layout) says what each one is for. `0.75u`, `1.25u` and
  `2.5u` are for the inside of design system components.
- Layout tokens: `--app-shell-header-height`. Component tokens: `--editor-*` (density).

## Where tokens live

```
src/styles/
  palette.css      tier 1: --ds-* light and dark (unchanged)
  semantic.css     tier 2: semantic variables, light and dark, mapped to palette steps
  theme.css        @theme inline: exposes tier 2 (and brand, charts) as Tailwind utilities
src/app/globals.css  imports, base layer, keyframes only
<component>.css      tier 3 next to its component (document editor, toaster, upload dropzone)
```

## Migration from current names

| Current                                                                | Replace with                                                   |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| `bg-primary` (fill) _(done)_                                           | `bg-primary-solid`                                             |
| `bg-primary/10`, `bg-destructive/10`, `bg-warning/10` … _(done)_       | `bg-primary-muted`, `bg-destructive-muted`, `bg-warning-muted` |
| `bg-destructive` (fill) _(done)_                                       | `bg-destructive-solid`                                         |
| `bg-subtle` _(done: removed from use)_                                 | `bg-accent` (same values)                                      |
| `error`, `error-foreground` _(done: removed)_                          | `destructive`                                                  |
| `success`, `info` fixed hex _(done)_                                   | themed `success` and `info` slots                              |
| `bg-success`, `bg-info`, `bg-destructive` fills _(done)_               | `bg-*-solid`; tints `bg-*/5`–`/30` → `bg-*-muted`              |
| `grove-*`, `emerald-*` in UI _(done)_                                  | `success` slots                                                |
| `flame-*`, `rose-*`, `red-*` in UI _(done)_                            | `destructive` slots                                            |
| `green-*` in UI _(done)_                                               | `success` slots                                                |
| `warning` (amber-700 text), `text-warning-foreground` as text _(done)_ | `text-warning` (amber-900)                                     |
| `beam-*`, `amber-*`, `yellow-*`, `orange-*` in UI _(done)_             | `warning` slots                                                |
| `sky-*`, `cyan-*`, `indigo-*` in UI _(done)_                           | `info` slots                                                   |
| `zinc-*`, `neutral-*`, `stone-*`, `slate-*` _(done)_                   | `gray-*` palette steps; next, the neutral tokens above         |
| `violet-*`, `fuchsia-*` _(done)_                                       | `purple-*` palette steps                                       |
| `bud-*`, `spruce-*`, `clay-*`, categorical hues _(done)_               | `category-*`                                                   |
| `text-[9px]`–`text-[11px]`, `text-[0.68rem]` … _(done)_                | `text-2xs`                                                     |
| `text-[13px]`, `text-[15px]` _(done)_                                  | `text-sm`                                                      |

## Enforcement

- _(done)_ The `@theme` block starts with `--color-*: initial;`, so only declared colors
  become utilities. Tailwind's default colors (`emerald-*`, `rose-*`, `zinc-*`) are not
  generated, and palette steps nobody used are no longer exposed. A class naming an undeclared
  color renders nothing, so add the token first.
- Load `eslint-plugin-better-tailwindcss` through `vp lint` `jsPlugins` with
  `no-unregistered-classes` and an arbitrary-value ban for color, font size, radius and
  shadow. Allow palette steps only under chart, illustration and marketing paths.

## Right-to-left languages

`<html dir>` follows the app locale. To see a story in RTL, use the Direction toolbar in Storybook or
set `globals: { direction: "rtl" }` on the story.

- Use start/end classes (`ms-`, `pe-`, `start-`, `text-start`, `border-s`), not left/right. Lint:
  `hyperlocalise/start-end-classes`. Left and right are right for a place on a picture, a timeline or
  a canvas, and for a place measured in JavaScript: disable the rule there and say why.
- Take arrows and carets from [`app-icons`](src/components/ui/app-icons.ts): `BackIcon`,
  `ForwardIcon`, `PreviousIcon`, `NextIcon` and `DisclosureIcon` turn around by themselves. Add
  `rtl:-scale-x-100` to other icons with a direction, such as a reply arrow or a side panel.
- In JavaScript, read the direction with `useDirection` from
  [`direction.tsx`](src/components/ui/direction.tsx).
- Wrap key sequences in `KbdGroup`, which keeps them left to right.
- Put `dir="auto"` and `lang` on fields and text that hold a translation. Arabic and Hebrew text then
  runs the right way with no letter spacing, also on an English page.
