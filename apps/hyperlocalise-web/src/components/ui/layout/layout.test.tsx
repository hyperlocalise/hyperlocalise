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
import { describe, expect, it } from "vite-plus/test";

import { Box } from "./box";
import { Column } from "./column";
import { Columns } from "./columns";
import { Grid } from "./grid";

describe("layout components", () => {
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
    expect(markup).toContain("flex-basis:calc(33.333");
    expect(markup).toContain("flex-basis:calc(66.666");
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
