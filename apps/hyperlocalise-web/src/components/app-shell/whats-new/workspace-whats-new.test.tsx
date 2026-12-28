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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShellSessionProvider } from "../store/app-shell-session-context";
import { useNewPages } from "./use-whats-new";
import { HelpMenu } from "../help-menu";

const mocks = vi.hoisted(() => ({
  pathname: "/org/acme/dashboard",
  account: {
    isLoading: false,
    isError: false,
    joinedAt: new Date("2026-01-01T00:00:00Z"),
    preferences: { editorTipsSeen: ["tour"] as readonly string[] },
    update: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useOptionalUserPreferences: () => mocks.account,
}));

function NewPages() {
  return <output>{[...useNewPages()].join()}</output>;
}

function renderWhatsNew(rights: { canManageJobs?: boolean; canWriteProjects?: boolean } = {}) {
  return render(whatsNew(rights));
}

function whatsNew(rights: { canManageJobs?: boolean; canWriteProjects?: boolean } = {}) {
  return (
    <IntlProvider locale="en" onError={() => undefined}>
      <AppShellSessionProvider
        canDeleteQueries={false}
        currentUser={{ avatarUrl: null, email: "dana@example.com", name: "Dana Lee" }}
        {...rights}
      >
        <HelpMenu organizationSlug="acme" />
        <NewPages />
      </AppShellSessionProvider>
    </IntlProvider>
  );
}

async function openWhatsNew(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /^Help/ }));
  await user.click(await screen.findByRole("menuitem", { name: /^What's new/ }));
}

const manager = { canManageJobs: true, canWriteProjects: true };

describe("What's new in the Help menu", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-28T09:00:00Z"), toFake: ["Date"] });
    mocks.pathname = "/org/acme/dashboard";
    mocks.account.preferences = { editorTipsSeen: ["tour"] };
    mocks.account.update.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows translators what changes their work, and managers what changes theirs", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWhatsNew();
    await openWhatsNew(user);
    expect(await screen.findByText("For translators and reviewers")).toBeTruthy();
    expect(screen.getByText("See what changed in a translation")).toBeTruthy();
    expect(screen.queryByText("Deliver only after reviews")).toBeNull();
    unmount();

    renderWhatsNew(manager);
    await openWhatsNew(user);
    expect(await screen.findByText("For localization managers")).toBeTruthy();
    expect(screen.getByText("Deliver only after reviews")).toBeTruthy();
  });

  it("saves to the account that the list was opened, and keeps the dots while it is open", async () => {
    const user = userEvent.setup();
    const view = renderWhatsNew();
    expect(
      screen.getByRole("button", { name: "Help There are updates you have not seen" }),
    ).toBeTruthy();
    await openWhatsNew(user);
    expect(mocks.account.update).toHaveBeenCalledWith({
      editorTipsSeen: ["tour", "news:2026-12-26"],
    });

    mocks.account.preferences = { editorTipsSeen: ["tour", "news:2026-12-26"] };
    view.rerender(whatsNew());
    expect((await screen.findAllByText("You have not seen this yet")).length).toBeGreaterThan(0);
  });

  it("has no dot once everything was seen", () => {
    mocks.account.preferences = { editorTipsSeen: ["news:2026-12-26"] };
    renderWhatsNew();
    expect(screen.getByRole("button", { name: "Help" })).toBeTruthy();
  });

  it("marks Sync as new for the people who set projects up, until they open it", async () => {
    const { unmount } = renderWhatsNew();
    expect(screen.getByRole("status").textContent).toBe("");
    unmount();

    mocks.pathname = "/org/acme/projects/website/sync";
    renderWhatsNew(manager);
    expect(screen.getByRole("status").textContent).toBe("sync");
    await waitFor(() =>
      expect(mocks.account.update).toHaveBeenCalledWith({
        editorTipsSeen: ["tour", "opened:sync-services"],
      }),
    );
    expect(mocks.account.update).toHaveBeenCalledTimes(1);
  });
});
