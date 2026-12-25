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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { signInFixture } from "@/packages/workspace/setting-up-sign-in/sign-in.fixture";

import { SignInPageContent } from "./sign-in-page-content";

const mocks = vi.hoisted(() => ({ get: vi.fn(), link: vi.fn(), assign: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { settings: { getSignInSetup: mocks.get, createSignInPortalLink: mocks.link } };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <SignInPageContent organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("SignInPageContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("location", { assign: mocks.assign });
    mocks.get.mockResolvedValue(signInFixture);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leaves for the setup page of the part that was chosen", async () => {
    mocks.link.mockResolvedValue("https://setup.example.com/portal");
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Manage Single sign-on" }));
    expect(mocks.link).toHaveBeenCalledWith("acme", "single_sign_on");
    expect(mocks.assign).toHaveBeenCalledWith("https://setup.example.com/portal");
  });

  it("stays and says why when there is no link", async () => {
    mocks.link.mockRejectedValue(
      new GoSvcClientError({
        status: 403,
        code: "enterprise_plan_required",
        message: "Single sign-on and user sync need the Enterprise plan.",
      }),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Manage Single sign-on" }));
    expect(await screen.findByText("Couldn't open the setup page")).toBeInTheDocument();
    expect(
      screen.getByText("Single sign-on and user sync need the Enterprise plan."),
    ).toBeInTheDocument();
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it("offers to load again when it did not load", async () => {
    mocks.get.mockRejectedValue(new Error("down"));
    renderPage();
    expect(await screen.findByText("Couldn't load sign-in settings")).toBeInTheDocument();
    mocks.get.mockResolvedValue(signInFixture);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Acme Okta")).toBeInTheDocument();
  });
});
