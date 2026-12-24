# Typed layout

Prefer `spacing`, `alignX`, and `alignY`. Spacing uses `LayoutSpace` tokens;
`spacingX` and `spacingY` override the corresponding Grid gap.

One unit is 8px. The steps are `0`, `0.25u` (2px), `0.5u`, `0.75u` (6px), `1u`,
`1.25u` (10px), `1.5u`, `2u`, `2.5u` (20px), `3u`, `4u`, `6u`, `8u` and `12u`.

| Component                        | `alignX`                                      | `alignY`                       |
| -------------------------------- | --------------------------------------------- | ------------------------------ |
| Row / Columns                    | `justify-content` across the horizontal group | `align-items` vertically       |
| Rows                             | `align-items` across the vertical stack       | Not exposed                    |
| Grid                             | `justify-items` within each cell              | `align-items` within each cell |
| Box (default row flex direction) | `justify-content`                             | `align-items`                  |

Box's flex alignment props follow its flex axes: with `flexDirection="column"`,
`alignX` controls the main (vertical) axis and `alignY` the cross axis. Prefer Rows
for vertical stacks and Grid for cell alignment. Box does not infer a display
mode from alignment or spacing; set `display="flex"` or `display="grid"`.
Columns retains its main/cross-axis alignment when it collapses vertically.

Existing `Row.align`, `Columns.align`, `Rows.align`, `Box.gap`,
`Box.justifyContent`, and `Box.alignItems` remain supported. Preferred props win
when both are supplied.

```tsx
<Row spacing="1u" wrap="wrap" width="content" alignX="start" alignY="center">
  <Badge className="h-auto min-h-5">A long localized category label</Badge>
  <Badge className="h-auto min-h-5">Coming soon</Badge>
</Row>
```

Row, Rows, Grid, Column, Columns and Box take `textSize` (`small`, `xsmall`, `xxsmall`),
`textTone`, `textWeight`, `textAlign` and `textNumeric` for text styles that everything inside inherits, such as a status
line with an icon. Style a single piece of text with `Text` instead. Box's
`position="relative"` anchors an absolutely placed badge or overlay.

```tsx
<Row tagName="p" spacing="1u" alignY="center" textSize="small" textTone="subtle">
  <Spinner />
  <FormattedMessage {...messages.loading} />
</Row>
```

Row defaults to full width and no wrapping. `width="content"` fits its contents,
bounded by available width. `wrap="wrap"` moves children to additional lines,
keeps the same token gap on both axes (`spacingY` changes the gap between lines), and constrains each child's width and text
wrapping. Children with fixed heights should allow height to grow for multiline
labels, as the integration badges and filters do.

To stack a row on small screens, set `collapseBelow` to `small`, `medium` or `large`
(as on Columns). A Box that lays out a row as a card takes it too. Below that breakpoint the children stack and stretch to full width.
Use Rows for groups that are always vertical. Its `dividers` prop draws a line between the
children, for a panel of settings or results that bring their own padding. `dividers="faint"` draws
paler lines, for rows inside another bordered area.

Box's `padding`, `paddingX` and `paddingY` can grow with the screen, for the edges of a page or
panel: `paddingX={{ base: "2u", small: "3u", large: "4u" }}`.

Grid's `columns` is a number of equal columns or a list of column widths: `fill` for the space
that is left, `2fr` for a share of it, `auto` for the content, a length such as `20rem`, or
`{ min, max }`. Both work per breakpoint, so a side panel that moves below its content on small
screens is `columns={{ base: 1, large: ["fill", "20rem"] }}`.

Box's `borderRadius` is `none`, `standard` (6px), `medium` (8px), `panel` (`rounded-xl`),
`large` (16px) or `full`. Its `border` is `standard` for all sides, or `top`, `bottom`, `start` or
`end` for one. For quiet cards and dividers, use `background="faint"` and `borderTone="faint"`.
`borderTone="critical"` marks a group with invalid input. `background` also takes the tints behind a
status (`info`, `positive`, `warn`, `critical`) and `primary` for a selection.

`hideBelow` leaves a box out on narrow screens and `hideAbove` on wide ones. `minHeight="bar"`
(40px) and `minHeight="header"` (48px) are for the strips at the edge of a panel.
`minHeight="control"` (32px) keeps a row as tall as a button when none is showing. `minHeight="section"`
keeps room for a loading, empty or error state, and `minHeight="frame"` for one that stands in for a
file or picture, usually with `borderStyle="dashed"`. In a flex row, `pushToEnd` on Box or Row moves
the last group to the far side and keeps it there when the row wraps.

Inside another flex group, give Row `width="auto"` so it takes only the space it needs.
Set `minWidth="0"` on Row, Rows or Box when its content should truncate, and
`minHeight="0"` on Box when its content should scroll. Set `constrainChildren={false}` on a
wrapping Row whose children truncate or already handle long text.

Column fractions account for the parent Columns gap. When Columns collapses,
children use full width and automatic flex basis, including in full-height
editor layouts. Fluid and content widths retain their horizontal behavior.

Column also takes a length in rem. Use `width="4rem"` for a label, number or meter that lines up
from row to row, and `minWidth="12rem"` on a fluid Column in a wrapping Row, so the items after it
move to the next line instead of squeezing it. For a label that is cut off, use
`<Text maxWidth="10rem" lineClamp={1}>`.

All primitives render `div` by default. `tagName` accepts `div`, `main`, `article`,
`section`, `nav`, `aside`, `header`, `footer`, `li`, `ul`, `ol`, and `span`, with the selected tag's
native attributes and refs. Use `span` inside a button, label or paragraph, where a `div` is
not valid HTML, and give it a flex or grid layout. Use `li` for a list item that lays out its
own content, and `p` for a line of text with an icon beside it. Preserve `aria-label`, `aria-labelledby`, and heading IDs
when migrating a semantic wrapper. `className` and `style` remain unavailable.
Box's `maxWidth="page"` / `"detail"` / `"article"`, `centered`, `minHeight="screen"`, and
`textColor="foreground"` cover the blog containers without extra DOM wrappers.

The stories under UI/Layout show each component and what its props are for. Run focused markup and API checks with:

```sh
vp test src/components/ui/layout/layout.test.tsx
```

Run real Chromium layout regressions independently of the unit suite:

```sh
vp exec playwright install chromium
vp test --config vite.layout.config.ts src/components/ui/layout/layout.browser.tsx
```

To use an existing Chromium installation, set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable when running the check.
The regressions cover half and third splits at all collapse breakpoints, the
full-height file editor configuration, fluid/content columns, and localized
wrapping badges and filter actions at narrow widths.
