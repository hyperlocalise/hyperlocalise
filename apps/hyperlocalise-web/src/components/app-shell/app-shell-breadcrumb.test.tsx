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
import { cleanup, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellBreadcrumb } from "./app-shell-breadcrumb";

const navigation = vi.hoisted(() => ({ pathname: "/org/acme/projects/proj_1/strings" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ isPending: false }) }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({ useGoSvcClient: () => ({ client: {} }) }));
vi.mock(
  "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-page-shell",
  () => ({
    useProjectPageQuery: () => ({ data: { name: "Marketing Site" }, isPending: false }),
  }),
);
vi.mock("./store/app-shell-store-context", () => ({
  useAppShellStore: () => ({ breadcrumb: { applyOverrides: (crumbs: unknown) => crumbs } }),
}));
vi.mock("./project-breadcrumb-selector", () => ({
  ProjectBreadcrumbSelector: ({ projectName }: { projectName: string }) => (
    <button>{projectName}</button>
  ),
}));
vi.mock("./org-nav-link", () => ({
  OrgNavLink: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}));
afterEach(cleanup);

describe("Content Editor app shell breadcrumb", () => {
  it.each(["strings", "files/content-editor", "jobs/job_1/strings"])(
    "retains the project switcher and editor title for %s",
    (section) => {
      navigation.pathname = `/org/acme/projects/proj_1/${section}`;
      render(
        <IntlProvider locale="en">
          <AppShellBreadcrumb organizationSlug="acme" />
        </IntlProvider>,
      );
      expect(screen.getAllByRole("button")).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Marketing Site" })).toBeTruthy();
      expect(screen.getByText("Content Editor").getAttribute("aria-current")).toBe("page");
      if (section.startsWith("jobs/")) {
        // On a phone, the arrow leads there too.
        expect(screen.getByRole("link", { name: "Back to job_1" }).getAttribute("href")).toBe(
          "/org/acme/projects/proj_1/jobs/job_1",
        );
        expect(screen.getByRole("link", { name: "job_1" }).getAttribute("href")).toBe(
          "/org/acme/projects/proj_1/jobs/job_1",
        );
      }
    },
  );
});
