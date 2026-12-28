/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { Box } from "./box";
import { Column } from "./column";
import { Columns } from "./columns";
import { Row } from "./row";
import { Rows } from "./rows";
import { Grid } from "./grid";

describe("layout components", () => {
  it("type checks native props, refs, and the finite tag API", () => {
    const elements = [
      <Box ref={React.createRef<HTMLDivElement>()} />,
      <Box
        tagName="main"
        ref={React.createRef<HTMLElement>()}
        aria-label="Main"
        onClick={(event) => {
          expectTypeOf(event.currentTarget).toMatchTypeOf<HTMLElement>();
        }}
      />,
      // @ts-expect-error Interactive tags are not approved layout containers.
      <Box tagName="button" />,
      // @ts-expect-error Native anchor props are not valid on article.
      <Rows tagName="article" spacing="1u" href="/post" />,
      // @ts-expect-error Semantic containers cannot use SVG refs.
      <Box tagName="main" ref={React.createRef<SVGSVGElement>()} />,
      // @ts-expect-error Layout styling is controlled through tokens.
      <Row spacing="1u" className="flex" />,
      // @ts-expect-error Layout styling is controlled through tokens for semantic tags too.
      <Grid tagName="section" columns={1} style={{ display: "grid" }} />,
    ];
    expect(elements).toHaveLength(7);
  });
  it("renders div by default and preserves semantic landmarks, labels and headings", () => {
    expect(renderToStaticMarkup(<Box>Default</Box>)).toMatch(/^<div /);
    const markup = renderToStaticMarkup(
      <Box tagName="main" aria-label="Blog" ref={React.createRef<HTMLElement>()}>
        <Rows tagName="article" spacing="2u" aria-labelledby="post-title">
          <h1 id="post-title">A post</h1>
          <Row tagName="header" spacing="1u">
            Metadata
          </Row>
          <Columns tagName="section" spacing="1u" aria-label="Related">
            <Column tagName="aside">Related post</Column>
          </Columns>
          <Grid tagName="footer" columns={1}>
            Footer
          </Grid>
        </Rows>
      </Box>,
    );
    expect(markup).toContain('<main aria-label="Blog"');
    expect(markup).toContain('<article aria-labelledby="post-title"');
    expect(markup).toContain('<h1 id="post-title">');
    expect(markup).toContain("<header ");
    expect(markup).toContain('<section aria-label="Related"');
    expect(markup).toContain("<aside ");
    expect(markup).toContain("<footer ");
    expect(markup).toContain("gap-4");
  });

  it("lays out list items and phrasing content without changing the element", () => {
    const markup = renderToStaticMarkup(
      <ul>
        <Row tagName="li" spacing="1u" value={2} ref={React.createRef<HTMLLIElement>()}>
          <button type="button">
            <Rows tagName="span" spacing="0.5u" ref={React.createRef<HTMLSpanElement>()}>
              Label
            </Rows>
          </button>
        </Row>
      </ul>,
    );
    expect(markup).toMatch(/<li [^>]*value="2"/);
    expect(markup).toMatch(/<span [^>]*flex-col[^"]*">Label<\/span>/);
    expect(markup).not.toContain("<div");
  });

  it("passes text styles down from every container without leaking them to the DOM", () => {
    const text = { textSize: "small", textTone: "subtle", textAlign: "center" } as const;
    for (const element of [
      <Box key="box" {...text} />,
      <Row key="row" spacing="1u" {...text} />,
      <Rows key="rows" spacing="1u" {...text} />,
      <Grid key="grid" columns={1} {...text} />,
      <Column key="column" {...text} />,
      <Columns key="columns" spacing="1u" {...text} />,
    ]) {
      const markup = renderToStaticMarkup(element);
      expect(markup).toMatch(/text-sm text-muted-foreground text-center/);
      expect(markup).not.toMatch(/textSize|textTone|textAlign/i);
    }
    expect(renderToStaticMarkup(<Box position="relative" />)).toContain('class="relative"');
  });

  it("keeps a sticky Box in the page area and lets it appear with motion", () => {
    const markup = renderToStaticMarkup(
      <Box position="sticky" overflow="scrollY" entrance="slide" />,
    );
    expect(markup).toContain("sticky top-4 max-h-[calc(100dvh-9rem)]");
    expect(markup).toContain("duration-enter");
    // Reduced motion keeps the fade and drops the movement.
    expect(markup).toContain("motion-safe:starting:translate-x-3");
    expect(renderToStaticMarkup(<Box entrance="fade" />)).toContain("fade-in-on-mount");
    const pending = renderToStaticMarkup(<Box entrance="fade" pending />);
    expect(pending).toContain('aria-busy="true"');
    expect(pending).toContain("opacity-60");
  });

  it("lays a Grid out with column widths, per breakpoint", () => {
    const fixed = renderToStaticMarkup(<Grid columns={["fill", "7rem", "auto"]} />);
    expect(fixed).toContain("grid-cols-(--grid-columns)");
    expect(fixed).toContain("--grid-columns:minmax(0,1fr) 7rem auto");

    const responsive = renderToStaticMarkup(
      <Grid columns={{ base: 1, large: ["2fr", { min: "14rem", max: "1fr" }] }} />,
    );
    expect(responsive).toContain("grid-cols-1 lg:grid-cols-(--grid-columns-large)");
    expect(responsive).toContain("--grid-columns-large:minmax(0,2fr) minmax(14rem,1fr)");
    expect(renderToStaticMarkup(<Grid columns={2} />)).not.toContain("style=");
  });

  it("wraps a Row without restyling its children when they are not constrained", () => {
    const constrained = renderToStaticMarkup(<Row spacing="1u" wrap="wrap" />);
    const plain = renderToStaticMarkup(<Row spacing="1u" wrap="wrap" constrainChildren={false} />);
    expect(constrained).toContain("whitespace-normal");
    expect(plain).toContain("flex-wrap");
    expect(plain).not.toContain("whitespace-normal");
  });

  it("sizes an auto width Row like a plain flex child", () => {
    const auto = renderToStaticMarkup(<Row spacing="1u" width="auto" />);
    expect(auto).not.toMatch(/w-full|w-fit|min-w-0/);
    expect(renderToStaticMarkup(<Row spacing="1u" width="auto" minWidth="0" />)).toContain(
      "min-w-0",
    );
    expect(renderToStaticMarkup(<Rows spacing="1u" minWidth="0" />)).toContain("min-w-0");
  });

  it("maps Box shrinking, borders, radius and scrolling to classes", () => {
    const markup = renderToStaticMarkup(
      <Box
        minWidth="0"
        minHeight="0"
        flexSize="grow"
        border="top"
        borderRadius="panel"
        overflow="scrollX"
      />,
    );
    for (const className of [
      "min-w-0",
      "min-h-0",
      "flex-1",
      "border-t",
      "rounded-xl",
      "overflow-x-auto",
    ]) {
      expect(markup).toContain(className);
    }
  });

  it("uses one faint shade for quiet lines and fills", () => {
    const quiet = renderToStaticMarkup(
      <Box border="start" borderTone="faint" background="faint" />,
    );
    expect(quiet).toContain("border-s");
    expect(quiet).toContain("border-border-faint");
    expect(quiet).toContain("bg-muted-faint");

    const standard = renderToStaticMarkup(<Box border="end" />);
    expect(standard).toContain("border-e border-border");
    expect(standard).not.toContain("faint");
    expect(renderToStaticMarkup(<Box border="none" borderTone="faint" />)).not.toContain(
      "border-border",
    );
  });

  it("sets text weight, an invalid border and the breakpoint that hides a Box", () => {
    const markup = renderToStaticMarkup(
      <Box textWeight="medium" border="standard" borderTone="critical" hideBelow="small" />,
    );
    expect(markup).toContain("font-medium");
    expect(markup).toContain("border border-destructive");
    expect(markup).toContain("max-sm:hidden");
    expect(markup).not.toContain("textWeight");
    expect(renderToStaticMarkup(<Rows spacing="1u" textWeight="semibold" />)).toContain(
      "font-semibold",
    );
  });

  it("maps status tints, room for empty states and hiding on wide screens", () => {
    const markup = renderToStaticMarkup(
      <Box background="warn" minHeight="section" hideAbove="medium" paddingY="5u" pushToEnd />,
    );
    for (const className of ["bg-warning-muted", "min-h-48", "md:hidden", "py-10", "ms-auto"]) {
      expect(markup).toContain(className);
    }
  });

  it("draws lines between the children of Rows", () => {
    const markup = renderToStaticMarkup(<Rows spacing="0" dividers />);
    expect(markup).toContain("divide-y divide-border");
    expect(markup).not.toContain("dividers");
  });

  it("spaces wrapped lines apart from items and pushes a Row to the end", () => {
    const markup = renderToStaticMarkup(
      <Row spacing="1.5u" spacingY="0.5u" wrap="wrap" pushToEnd textNumeric="tabular" />,
    );
    expect(markup).toContain("gap-3 gap-y-1");
    expect(markup).toContain("ms-auto");
    expect(markup).toContain("tabular-nums");
    expect(markup).not.toMatch(/spacingY|pushToEnd|textNumeric/i);
  });

  it("grows the padding of a Box at the given breakpoints", () => {
    const markup = renderToStaticMarkup(
      <Box paddingX={{ base: "1.5u", small: "2u", large: "3u" }} paddingY="0.75u" />,
    );
    expect(markup).toContain("px-3 sm:px-(--box-px-small) lg:px-(--box-px-large) py-1.5");
    expect(markup).toContain("--box-px-small:calc(var(--spacing) * 4)");
    expect(markup).toContain("--box-px-large:calc(var(--spacing) * 6)");
    expect(markup).not.toMatch(/--box-px-medium|paddingX/);
  });

  it("leaves the style attribute out when the padding does not change", () => {
    expect(renderToStaticMarkup(<Box padding="2u" />)).not.toContain("style");
  });

  it("draws paler lines between Rows", () => {
    const markup = renderToStaticMarkup(<Rows spacing="0" dividers="faint" />);
    expect(markup).toContain("divide-y divide-border-faint");
  });

  it("stacks and stretches a flex Box below its collapse breakpoint", () => {
    const markup = renderToStaticMarkup(
      <Box display="flex" alignY="center" border="standard" collapseBelow="small" />,
    );
    expect(markup).toContain("max-sm:flex-col max-sm:items-stretch");
    expect(markup).toContain("items-center");
    expect(markup).not.toMatch(/collapseBelow/i);
  });

  it("stacks and stretches a Row below its collapse breakpoint", () => {
    const markup = renderToStaticMarkup(
      <Row spacing="0.75u" alignY="center" collapseBelow="medium">
        Filters
      </Row>,
    );
    expect(markup).toContain("gap-1.5");
    expect(markup).toContain("max-md:flex-col");
    expect(markup).toContain("items-center");
    expect(markup).toContain("max-md:items-stretch");
  });

  it("keeps Row defaults and resolves preferred spacing and alignment aliases", () => {
    const defaults = renderToStaticMarkup(<Row spacing="1u">Default</Row>);
    expect(defaults).toContain("w-full");
    expect(defaults).toContain("flex-nowrap");
    const wrapping = renderToStaticMarkup(
      <Row spacing="2u" align="end" alignX="center" width="content" wrap="wrap">
        Wrap
      </Row>,
    );
    expect(wrapping).toContain("w-fit");
    expect(wrapping).toContain("flex-wrap");
    expect(wrapping).toContain("justify-center");
    expect(wrapping).not.toContain("justify-end");
    const box = renderToStaticMarkup(
      <Box
        display="flex"
        gap="1u"
        spacing="2u"
        justifyContent="end"
        alignX="start"
        alignItems="end"
        alignY="center"
      />,
    );
    expect(box).toContain("gap-4");
    expect(box).not.toContain("gap-2");
    expect(box).toContain("justify-start");
    expect(box).toContain("items-center");
  });

  it("maps Box props onto token classes", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        Box,
        {
          padding: "2u",
          background: "muted",
          borderRadius: "standard",
          maxWidth: "workspace",
          flexSize: "fill",
          overflow: "scrollY",
          scrollbarGutter: "both",
        },
        "Panel",
      ),
    );

    expect(markup).toContain('data-slot="box"');
    expect(markup).toContain("p-4");
    expect(markup).toContain("bg-muted");
    expect(markup).toContain("rounded-md");
    expect(markup).toContain("max-w-[96rem]");
    expect(markup).toContain("min-h-0");
    expect(markup).toContain("min-w-0");
    expect(markup).toContain("flex-1");
    expect(markup).toContain("overflow-y-auto");
    expect(markup).toContain("scrollbar-gutter-both");
    expect(markup).toContain("Panel");
  });

  it("ignores className and style even when they are passed at runtime", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        Box,
        { padding: "1u", className: "bg-red-500 text-lg", style: { color: "red" } } as never,
        "Safe",
      ),
    );

    expect(markup).toContain("p-2");
    expect(markup).not.toContain("bg-red-500");
    expect(markup).not.toContain("text-lg");
    expect(markup).not.toContain("color:red");
    expect(markup).not.toContain("color: red");
  });

  it.each([
    { spacing: "0", multiplier: 0 },
    { spacing: "0.5u", multiplier: 1 },
    { spacing: "1u", multiplier: 2 },
    { spacing: "1.5u", multiplier: 3 },
    { spacing: "2u", multiplier: 4 },
    { spacing: "3u", multiplier: 6 },
    { spacing: "4u", multiplier: 8 },
    { spacing: "6u", multiplier: 12 },
    { spacing: "8u", multiplier: 16 },
    { spacing: "12u", multiplier: 24 },
  ] as const)("uses Tailwind spacing for $spacing", ({ spacing, multiplier }) => {
    const markup = renderToStaticMarkup(<Columns spacing={spacing} />);

    expect(markup).toContain("gap-(--layout-columns-gap)");
    expect(markup).toContain(`--layout-columns-gap:calc(var(--spacing) * ${multiplier})`);
  });

  it.each([
    { spacing: "0", widths: ["1/2", "1/2"], percentages: [50, 50], offsets: [0.5, 0.5] },
    {
      spacing: "2u",
      widths: ["1/3", "2/3"],
      percentages: [(1 / 3) * 100, (2 / 3) * 100],
      offsets: [1 - 1 / 3, 1 - 2 / 3],
    },
  ] as const)("uses the rendered gap in fractional sizing with $spacing spacing", (testCase) => {
    const markup = renderToStaticMarkup(
      <Columns spacing={testCase.spacing}>
        <Column width={testCase.widths[0]}>First</Column>
        <Column width={testCase.widths[1]}>Second</Column>
      </Columns>,
    );

    expect(markup.match(/--layout-column-basis:[^"]+/g)).toEqual(
      testCase.percentages.map(
        (percent, index) =>
          `--layout-column-basis:calc(${percent}% - var(--layout-columns-gap) * ${testCase.offsets[index]})`,
      ),
    );
    expect(markup).toContain("basis-(--layout-column-basis)");
    expect(markup).not.toContain('style="flex-basis:');
  });

  it("takes a fixed width, or a minimum for a fluid column, in rem", () => {
    const fixed = renderToStaticMarkup(<Column width="4rem">Label</Column>);
    const minimum = renderToStaticMarkup(<Column minWidth="12rem">Field</Column>);

    expect(fixed).toContain("--layout-column-basis:4rem");
    expect(fixed).toContain("shrink-0 grow-0 basis-(--layout-column-basis)");
    expect(minimum).toContain("--layout-column-min-width:12rem");
    expect(minimum).toContain("flex-1 min-w-(--layout-column-min-width)");
    expect(minimum).not.toContain("min-w-0");

    const maximum = renderToStaticMarkup(<Column maxWidth="20rem">Field</Column>);
    expect(maximum).toContain("--layout-column-max-width:20rem");
    expect(maximum).toContain("max-w-(--layout-column-max-width)");
  });

  it("supports fixed columns and responsive overrides with skipped breakpoints", () => {
    const fixed = renderToStaticMarkup(<Grid columns={3} />);
    const responsive = renderToStaticMarkup(
      <Grid columns={{ base: 1, small: 2, large: 4, extraLarge: 6 }} spacingX="3u" spacingY="4u" />,
    );

    expect(fixed).toContain("grid-cols-3");
    expect(fixed).not.toMatch(/(?:sm|md|lg|xl):grid-cols/);
    expect(responsive).toContain("grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6");
    expect(responsive).not.toContain("md:grid-cols");
    expect(responsive).toContain("gap-x-6 gap-y-8");
  });
});
