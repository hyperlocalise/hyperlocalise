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
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const { usePathnameMock } = vi.hoisted(() => ({ usePathnameMock: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: usePathnameMock }));
vi.mock("./early-page", () => ({
  EarlyPage: ({ fallback }: { fallback: ReactNode }) => fallback,
}));
vi.mock("@/packages/content-editor/arranging-panels/panel-skeletons", () => ({
  ContentEditorCompactWorkspaceSkeleton: () => <p>editor</p>,
}));
vi.mock("@/packages/workspace/loading-pages/page-skeleton", () => ({
  ListPageSkeleton: () => <p>list</p>,
  SettingsMenuSkeleton: () => <p>menu,</p>,
  SettingsPageSkeleton: () => <p>settings</p>,
}));

import { WorkspacePageLoading } from "./workspace-page-loading";

describe("WorkspacePageLoading", () => {
  afterEach(cleanup);

  it.each([
    ["/en/org/acme/dashboard", "list"],
    ["/en/org/acme/projects/p1/files", "list"],
    ["/en/org/acme/projects/p1/files/content-editor", "editor"],
    ["/en/org/acme/projects/p1/jobs/j1/strings", "editor"],
    ["/en/org/acme/settings/account", "menu,settings"],
    ["/en/org/acme/projects/p1/settings", "settings"],
  ])("shows for %s the shape of a %s page", (pathname, shape) => {
    usePathnameMock.mockReturnValue(pathname);
    expect(render(<WorkspacePageLoading />).container.textContent).toBe(shape);
  });
});
