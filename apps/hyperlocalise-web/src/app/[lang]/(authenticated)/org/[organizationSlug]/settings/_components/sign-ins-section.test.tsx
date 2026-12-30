// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ list: vi.fn(), signOut: vi.fn(), signOutOthers: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { userSession: mocks }, loading: false }),
}));

import { SignInsSection } from "./sign-ins-section";

const browser = {
  id: "session_1",
  isCurrent: true,
  device: null,
  userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0",
  signedInAt: "2026-12-29T09:00:00.000Z",
};
const mac = {
  ...browser,
  id: "session_2",
  isCurrent: false,
  device: { name: "Studio Mac", platform: "darwin" },
};
const unknown = { ...browser, id: "session_3", isCurrent: false, userAgent: null };

beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue([browser, mac, unknown]);
  mocks.signOut.mockReset().mockResolvedValue(undefined);
  mocks.signOutOthers.mockReset().mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <SignInsSection />
      </IntlProvider>
    </QueryClientProvider>,
  );
});

async function ask(name: string) {
  await userEvent.click(await screen.findByRole("button", { name }));
  return within(await screen.findByRole("alertdialog"));
}

it("marks this browser, and offers no way to sign it out", async () => {
  const rows = await screen.findAllByRole("listitem");
  expect(rows).toHaveLength(3);
  expect(rows[0]!.textContent).toMatch(/Firefox on Linux.*Signed in.*This browser/);
  expect(within(rows[0]!).queryByRole("button")).toBeNull();
  expect(rows[1]!.textContent).toMatch(/Studio Mac.*desktop app · macOS · Signed in/);
  expect(rows[2]!.textContent).toMatch(/Unknown browser/);
});

it("signs out one device and keeps its unsent changes by default", async () => {
  const dialog = await ask("Sign out Studio Mac");
  await userEvent.click(dialog.getByRole("button", { name: "Sign out Studio Mac" }));

  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(mocks.signOut.mock.calls).toEqual([["session_2", { eraseUnsent: false }]]);
  expect(mocks.signOutOthers).not.toHaveBeenCalled();
});

it("erases unsent changes only when asked to", async () => {
  const dialog = await ask("Sign out everywhere else");
  await userEvent.click(dialog.getByRole("checkbox"));
  await userEvent.click(dialog.getByRole("button", { name: "Sign out everywhere else" }));

  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(mocks.signOutOthers.mock.calls).toEqual([[{ eraseUnsent: true }]]);
});

it("keeps the question open, and loads the list again, when some could not be signed out", async () => {
  mocks.signOutOthers.mockRejectedValue(new Error("offline"));
  const dialog = await ask("Sign out everywhere else");
  await userEvent.click(dialog.getByRole("button", { name: "Sign out everywhere else" }));

  expect(await screen.findByText("Couldn't sign out every device")).toBeTruthy();
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
});
