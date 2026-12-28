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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellBreadcrumb } from "./app-shell-breadcrumb";
import { TrailStore } from "./store/trail-store";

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
const shell = vi.hoisted(() => ({ store: null as unknown }));
vi.mock("./store/app-shell-store-context", () => ({ useAppShellStore: () => shell.store }));
vi.mock("./project-breadcrumb-selector", () => ({
  ProjectBreadcrumbSelector: ({ projectName }: { projectName: string }) => (
    <button>{projectName}</button>
  ),
}));
vi.mock("./org-nav-link", () => ({
  OrgNavLink: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}));
beforeEach(() => {
  shell.store = {
    breadcrumb: { applyOverrides: (crumbs: unknown) => crumbs },
    trail: new TrailStore(),
  };
});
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

describe("The way back in the app shell breadcrumb", () => {
  function openJobFrom(pathname: string, search: string, name: string) {
    const { trail } = shell.store as { trail: TrailStore };
    // The job's page adds its name.
    const applyOverrides = (crumbs: unknown[]) => [...crumbs, { label: "Winter sale" }];
    shell.store = { breadcrumb: { applyOverrides }, trail };
    trail.arrive(pathname, search, false);
    trail.setName(name);
    navigation.pathname = "/org/acme/projects/proj_1/jobs/job_1";
    trail.arrive(navigation.pathname, "", false);
    render(
      <IntlProvider locale="en">
        <AppShellBreadcrumb organizationSlug="acme" />
      </IntlProvider>,
    );
  }

  it("leads back to a page that is not in the path, with its filters", () => {
    openJobFrom("/org/acme/my-jobs", "status=open", "My Jobs");
    // One for a phone, one for wider screens.
    const links = screen.getAllByRole("link", { name: "Back to My Jobs" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/org/acme/my-jobs?status=open",
      "/org/acme/my-jobs?status=open",
    ]);
  });

  it("adds nothing for a page in the path, whose link keeps its filters", () => {
    openJobFrom("/org/acme/projects/proj_1/jobs", "status=open", "Jobs");
    expect(screen.getByRole("link", { name: "Jobs" }).getAttribute("href")).toBe(
      "/org/acme/projects/proj_1/jobs?status=open",
    );
    // Only the phone's arrow to the page above.
    expect(screen.getAllByRole("link", { name: /^Back to/ })).toHaveLength(1);
  });
});
