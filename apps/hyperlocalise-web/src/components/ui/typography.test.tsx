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

import {
  Text,
  Title,
  TypographyH1,
  TypographyH2,
  TypographyInlineCode,
  TypographyMuted,
  TypographyP,
} from "./typography";

describe("typography components", () => {
  it("leaves size, line height and font alone when Text inherits them", () => {
    const markup = renderToStaticMarkup(
      <Text tagName="span" size="inherit" weight="semibold" tone="subtle" display="block">
        12 strings
      </Text>,
    );

    expect(markup).toContain('class="block font-semibold text-muted-foreground"');
  });

  it("maps Text token props onto size, tone, alignment, and weight classes", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        Text,
        {
          size: "small",
          tone: "subtle",
          alignment: "center",
          weight: "medium",
          wrapStyle: "pretty",
          capitalization: "uppercase",
        },
        "Review queue",
      ),
    );

    expect(markup).toContain('data-slot="text"');
    expect(markup).toContain('data-size="small"');
    expect(markup).toContain("text-sm");
    expect(markup).toContain("text-muted-foreground");
    expect(markup).toContain("text-center");
    expect(markup).toContain("font-medium");
    expect(markup).toContain("text-pretty");
    expect(markup).toContain("uppercase");
    expect(markup).toContain("Review queue");
    expect(markup).toMatch(/^<p /);
  });

  it("spaces out group labels and keeps the line breaks of provided text", () => {
    const markup = renderToStaticMarkup(
      <>
        <Text capitalization="label">Source</Text>
        <Text preserveWhitespace>{"One\nTwo"}</Text>
      </>,
    );

    expect(markup).toContain("tracking-wide uppercase");
    expect(markup).toContain("whitespace-pre-wrap");
    expect(markup).not.toContain("preserveWhitespace");
  });

  it("renders Title with a heading tag inferred from size", () => {
    const markup = renderToStaticMarkup(
      React.createElement(Title, { size: "large", tone: "content" }, "Jobs"),
    );

    expect(markup).toContain('data-slot="title"');
    expect(markup).toContain('data-size="large"');
    expect(markup).toMatch(/^<h2 /);
    expect(markup).toContain("font-heading");
    expect(markup).toContain("text-2xl");
    expect(markup).toContain("md:text-5xl");
    expect(markup).toContain("text-foreground");
    expect(markup).toContain("Jobs");
  });

  it.each([
    ["page-title", "text-2xl"],
    ["section-title", "text-lg"],
    ["card-title", "text-base"],
    ["group-title", "text-sm"],
    ["row-title", "text-sm"],
    ["label-title", "text-xs"],
    ["display", "text-3xl"],
  ] as const)("keeps the requested h2 with the %s role", (typographyRole, sizeClass) => {
    const markup = renderToStaticMarkup(
      <Title tagName="h2" typographyRole={typographyRole}>
        Review queue
      </Title>,
    );
    const classes = markup.match(/class="([^"]+)"/)?.[1].split(" ");

    expect(markup).toMatch(/^<h2 .*<\/h2>$/);
    expect(markup).toContain(`data-typography-role="${typographyRole}"`);
    expect(markup).not.toContain("data-size=");
    expect(classes).toContain(sizeClass);
    expect(classes?.filter((name) => name.startsWith("md:text-"))).toEqual(
      typographyRole === "display" ? ["md:text-6xl"] : [],
    );
  });

  it("keeps the visual role when the element changes", () => {
    const markup = renderToStaticMarkup(
      <Title tagName="h3" typographyRole="page-title">
        Review queue
      </Title>,
    );

    expect(markup).toMatch(/^<h3 .*\btext-2xl\b.*<\/h3>$/);
  });

  it("renders Typography wrappers with their default element types", () => {
    const h1 = renderToStaticMarkup(React.createElement(TypographyH1, {}, "Ship globally"));
    const h2 = renderToStaticMarkup(React.createElement(TypographyH2, {}, "Review queue"));
    const muted = renderToStaticMarkup(React.createElement(TypographyMuted, {}, "Metadata"));

    expect(h1).toMatch(/^<h1 /);
    expect(h2).toMatch(/^<h2 /);
    expect(muted).toMatch(/^<div /);
  });

  it("lets wrappers override token props without className", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        TypographyP,
        { size: "small", tone: "critical", alignment: "end", lineClamp: 2 },
        "Provider failed",
      ),
    );

    expect(markup).toMatch(/^<p /);
    expect(markup).toContain("text-sm");
    expect(markup).toContain("text-destructive");
    expect(markup).toContain("text-end");
    expect(markup).toContain("line-clamp-2");
    expect(markup).not.toContain("alignment=");
    expect(markup).not.toContain("tone=");
    expect(markup).not.toContain("lineClamp=");
  });

  it("clamps a single line with truncate and still accepts className", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        Text,
        { lineClamp: 1, className: "mt-2", tagName: "span" },
        "A very long filename.json",
      ),
    );

    expect(markup).toMatch(/^<span /);
    expect(markup).toContain("truncate");
    expect(markup).toContain("mt-2");
  });

  it("uses an inline clamp style when lineClamp is beyond the utility scale", () => {
    const markup = renderToStaticMarkup(
      React.createElement(Title, { size: "small", lineClamp: 8 }, "Overflowing title"),
    );

    expect(markup).toContain("overflow-hidden");
    expect(markup).toContain("-webkit-line-clamp:8");
  });

  it("sizes text inside a flex row", () => {
    const text = renderToStaticMarkup(
      <Text minWidth="0" flexSize="grow" lineClamp={1}>
        Long name
      </Text>,
    );
    const title = renderToStaticMarkup(
      <Title typographyRole="card-title" tagName="h2" flexSize="fixed">
        Name
      </Title>,
    );

    expect(text).toMatch(/class="[^"]*truncate flex-1 min-w-0/);
    expect(text).not.toMatch(/minWidth|flexSize/i);
    expect(title).toContain("shrink-0");
  });

  it("sets a line height on text and titles", () => {
    const text = renderToStaticMarkup(
      <Text size="small" lineHeight="relaxed">
        Long passage
      </Text>,
    );
    const title = renderToStaticMarkup(
      <Title typographyRole="card-title" tagName="h2" lineHeight="snug">
        Name
      </Title>,
    );

    expect(text).toMatch(/class="[^"]*text-sm[^"]*leading-relaxed/);
    expect(text).not.toMatch(/lineHeight/i);
    expect(title).toContain("leading-snug");

    const loose = (size: "small" | "large") =>
      renderToStaticMarkup(
        <Text size={size} lineHeight="loose">
          Copy
        </Text>,
      );
    expect(loose("small")).toContain("leading-6");
    expect(loose("large")).toContain("leading-8");
  });

  it("does not leak token props onto inline code", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        TypographyInlineCode,
        { tone: "subtle", alignment: "start" },
        "provider.sync()",
      ),
    );

    expect(markup).toContain('data-slot="inline-code"');
    expect(markup).toContain("text-muted-foreground");
    expect(markup).not.toContain("tone=");
    expect(markup).not.toContain("alignment=");
  });

  it("renders a floating blob on Title", () => {
    const markup = renderToStaticMarkup(React.createElement(Title, { floatingBlob: true }, "New"));

    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain("var(--color-destructive-solid)");
  });
});
