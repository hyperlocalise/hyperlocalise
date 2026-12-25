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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { ProviderGlossaryDetail } from "./provider-glossary-detail";

const mocks = vi.hoisted(() => ({
  getGlossary: vi.fn(),
  listConcepts: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/glossaries/crowdin:glossary:42",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { glossary: { get: mocks.getGlossary, concepts: { list: mocks.listConcepts } } },
  }),
}));

const GLOSSARY_ID = "crowdin:glossary:42";

const liveGlossary = {
  id: GLOSSARY_ID,
  name: "Crowdin product terms",
  description: "",
  source: "external_tms",
  externalProviderKind: "crowdin",
  sourceLocale: "en-US",
  languages: [{ locale: "en-US", name: "English (United States)", isSource: true }],
};

const outage = () =>
  new GoSvcClientError({
    code: "tms_provider_error",
    message: "Crowdin is not responding",
    status: 502,
  });

function renderDetail() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <ProviderGlossaryDetail
          organizationSlug="acme"
          glossaryId={GLOSSARY_ID}
          canManageGlossaries
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ProviderGlossaryDetail", () => {
  it("shows a Crowdin outage as a load error, not a missing glossary, and recovers on retry", async () => {
    mocks.getGlossary.mockRejectedValueOnce(outage());
    mocks.getGlossary.mockResolvedValue({ glossary: liveGlossary, canContribute: false });
    mocks.listConcepts.mockResolvedValue({ concepts: [], total: 0 });
    renderDetail();

    expect(await screen.findByText("Couldn't load the glossary")).toBeTruthy();
    expect(screen.getByText("Crowdin is not responding")).toBeTruthy();
    expect(screen.queryByText("Glossary not found.")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: "Crowdin product terms" })).toBeTruthy();
    expect(mocks.getGlossary).toHaveBeenCalledTimes(2);
  });

  it("still reports a glossary that does not exist as not found", async () => {
    mocks.getGlossary.mockRejectedValue(
      new GoSvcClientError({ code: "glossary_not_found", message: "Not found", status: 404 }),
    );
    renderDetail();

    expect(await screen.findByText("Glossary not found.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("offers a retry when the concepts fail to load", async () => {
    mocks.getGlossary.mockResolvedValue({ glossary: liveGlossary, canContribute: false });
    mocks.listConcepts.mockRejectedValueOnce(outage());
    mocks.listConcepts.mockResolvedValue({ concepts: [], total: 0 });
    renderDetail();

    expect(await screen.findByText("Couldn't load concepts")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("table")).toBeTruthy();
    expect(mocks.listConcepts).toHaveBeenCalledTimes(2);
  });
});
