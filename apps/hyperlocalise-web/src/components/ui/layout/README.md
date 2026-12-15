# Typed layout

Prefer `spacing`, `alignX`, and `alignY`. Spacing uses `LayoutSpace` tokens;
`spacingX` and `spacingY` override the corresponding Grid gap.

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

Row defaults to full width and no wrapping. `width="content"` fits its contents,
bounded by available width. `wrap="wrap"` moves children to additional lines,
keeps the same token gap on both axes, and constrains each child's width and text
wrapping. Children with fixed heights should allow height to grow for multiline
labels, as the integration badges and filters do.

Column fractions account for the parent Columns gap. When Columns collapses,
children use full width and automatic flex basis, including in full-height
editor layouts. Fluid and content widths retain their horizontal behavior.

All primitives render `div` by default. `tagName` accepts `div`, `main`, `article`,
`section`, `nav`, `aside`, `header`, and `footer`, with the selected tag's native
attributes and refs. Preserve `aria-label`, `aria-labelledby`, and heading IDs
when migrating a semantic wrapper. `className` and `style` remain unavailable.
Box's `maxWidth="page"` / `"article"`, `centered`, `minHeight="screen"`, and
`textColor="foreground"` cover the blog containers without extra DOM wrappers.

The Layout stories demonstrate wrapping groups, content width, grid spacing,
and semantic containers. Run focused markup and API checks with:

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
