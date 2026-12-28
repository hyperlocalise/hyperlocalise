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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ updateProfile: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { account: { updateProfile: mocks.updateProfile } },
    loading: false,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/en/org/acme/settings/account",
}));

import { AccountProfileForm } from "./account-profile-form";

it("sends both new names when the second is saved before the first is done", async () => {
  let finishFirst = () => {};
  mocks.updateProfile
    .mockImplementationOnce(() => new Promise<void>((resolve) => (finishFirst = resolve)))
    .mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <AccountProfileForm email="noor@example.com" firstName="Noor" lastName="Haddad" />
      </IntlProvider>
    </QueryClientProvider>,
  );

  await userEvent.type(screen.getByLabelText("First name"), "a{Enter}");
  await userEvent.type(screen.getByLabelText("Last name"), "i{Enter}");
  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledTimes(1));
  finishFirst();

  await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledTimes(2));
  expect(mocks.updateProfile).toHaveBeenLastCalledWith({
    firstName: "Noora",
    lastName: "Haddadi",
  });
});
