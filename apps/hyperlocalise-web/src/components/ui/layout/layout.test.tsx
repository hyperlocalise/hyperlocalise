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
        { padding: "2u", background: "muted", borderRadius: "standard" },
        "Panel",
      ),
    );

    expect(markup).toContain('data-slot="box"');
    expect(markup).toContain("p-4");
    expect(markup).toContain("bg-muted");
    expect(markup).toContain("rounded-md");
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

  it("sizes Column fractions from Columns spacing", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        Columns,
        { spacing: "2u" },
        React.createElement(Column, { width: "1/3" }, "Narrow"),
        React.createElement(Column, { width: "2/3" }, "Wide"),
      ),
    );

    expect(markup).toContain('data-slot="columns"');
    expect(markup).toContain("--layout-columns-gap:1rem");
    expect(markup).toContain('data-width="1/3"');
    expect(markup).toContain('data-width="2/3"');
    expect(markup).toContain("--layout-column-basis:calc(33.333");
    expect(markup).toContain("--layout-column-basis:calc(66.666");
    expect(markup).not.toContain('style="flex-basis:');
  });

  it("supports fixed columns and responsive overrides with skipped breakpoints", () => {
    const fixed = renderToStaticMarkup(<Grid columns={3} />);
    const responsive = renderToStaticMarkup(
      <Grid columns={{ base: 1, small: 2, large: 4 }} spacingX="3u" spacingY="4u" />,
    );

    expect(fixed).toContain("grid-cols-3");
    expect(fixed).not.toMatch(/(?:sm|md|lg):grid-cols/);
    expect(responsive).toContain("grid-cols-1 sm:grid-cols-2 lg:grid-cols-4");
    expect(responsive).not.toContain("md:grid-cols");
    expect(responsive).toContain("gap-x-6 gap-y-8");
  });
});
