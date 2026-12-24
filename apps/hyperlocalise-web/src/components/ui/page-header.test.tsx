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
// @vitest-environment happy-dom

import type { ReactElement } from "react";
import { FlaskIcon } from "@phosphor-icons/react/ssr";
import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { PageHeader } from "./page-header";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

describe("PageHeader", () => {
  it("keeps a screen-reader-only h1 when the shell owns the title", () => {
    renderWithIntl(<PageHeader title="Projects" actions={<button type="button">Create</button>} />);

    const heading = screen.getByRole("heading", { level: 1, name: "Projects" });
    expect(heading).toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: "Create" }).closest("[data-slot]")).toHaveAttribute(
      "data-slot",
      "page-header-actions",
    );
  });

  it("shows the title, description and status when the page owns its title", () => {
    const { container } = renderWithIntl(
      <PageHeader
        titleVisibility="visible"
        icon={FlaskIcon}
        title="Pricing page headline test"
        description="Splits visitors between two headlines."
        statusLabel="Running"
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).not.toHaveClass("sr-only");
    expect(heading).toHaveAccessibleName("Pricing page headline test");
    expect(screen.getByText("Splits visitors between two headlines.")).toHaveAttribute(
      "data-slot",
      "page-header-description",
    );
    expect(screen.getByText("Running")).toHaveAttribute("data-slot", "page-header-status");
    const icon = container.querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(heading.contains(icon)).toBe(false);
  });

  it("renders only the h1 when there are no controls", () => {
    const { container } = renderWithIntl(<PageHeader title="Quality" />);

    expect(screen.getByRole("heading", { level: 1, name: "Quality" })).toBeInTheDocument();
    expect(container.querySelector("[data-slot=page-header]")).toBeNull();
  });

  it("keeps the badge, the details and the way back out of the title's name", () => {
    renderWithIntl(
      <PageHeader
        titleVisibility="visible"
        back={{ label: "Memories", link: <a href="/memories" /> }}
        title="Product UI"
        badge={<span>Workspace</span>}
        meta="1,204 entries"
      />,
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Product UI");
    expect(screen.getByRole("link", { name: "Memories" })).toHaveAttribute("href", "/memories");
    expect(
      screen.getByText("1,204 entries").closest("[data-slot=page-header-meta]"),
    ).not.toBeNull();
  });
});
