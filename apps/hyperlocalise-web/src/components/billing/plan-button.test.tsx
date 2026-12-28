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
import { describe, expect, it, vi } from "vite-plus/test";
import { IntlProvider } from "react-intl";

import { PlanButton } from "./plan-button";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

describe("PlanButton", () => {
  it("links to the workspace available plans section", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <QueryClientProvider client={new QueryClient()}>
          <PlanButton organizationSlug="acme" />
        </QueryClientProvider>
      </IntlProvider>,
    );

    expect(screen.getByRole("link", { name: "Change plan" })).toHaveAttribute(
      "href",
      "/org/acme/settings/billing#available-plans",
    );
  });
});
