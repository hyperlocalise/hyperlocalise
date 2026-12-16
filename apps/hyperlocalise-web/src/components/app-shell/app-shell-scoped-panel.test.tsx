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
import { render, screen, cleanup } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellScopedPanel } from "./app-shell-scoped-panel";

const navigation = vi.hoisted(() => ({ pathname: "/org/acme/projects/proj_1/files" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("./app-shell-navigation", () => ({
  useHasScopedNavigation: () => true,
  AppShellNavigation: () => <span>Project navigation</span>,
}));
afterEach(cleanup);

describe("AppShellScopedPanel", () => {
  it.each(["strings", "files/content-editor", "jobs/job_1/strings"])(
    "hides project navigation in %s",
    (section) => {
      navigation.pathname = `/org/acme/projects/proj_1/${section}`;
      render(
        <IntlProvider locale="en">
          <AppShellScopedPanel organizationSlug="acme" />
        </IntlProvider>,
      );
      expect(screen.queryByRole("navigation")).toBeNull();
    },
  );

  it("restores project navigation after leaving the editor", () => {
    navigation.pathname = "/org/acme/projects/proj_1/strings";
    const view = render(
      <IntlProvider locale="en">
        <AppShellScopedPanel organizationSlug="acme" />
      </IntlProvider>,
    );
    view.unmount();
    navigation.pathname = "/org/acme/projects/proj_1/files";
    render(
      <IntlProvider locale="en">
        <AppShellScopedPanel organizationSlug="acme" />
      </IntlProvider>,
    );
    expect(screen.getByRole("navigation")).toBeTruthy();
  });
});
