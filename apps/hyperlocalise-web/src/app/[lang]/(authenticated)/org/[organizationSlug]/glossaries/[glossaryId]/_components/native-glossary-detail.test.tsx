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

import { NativeGlossaryDetail } from "./native-glossary-detail";

const mocks = vi.hoisted(() => ({
  getGlossary: vi.fn(),
  pageConcepts: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/glossaries/glossary-1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      glossary: {
        get: mocks.getGlossary,
        concepts: { page: mocks.pageConcepts, authors: async () => ({ authors: [] }) },
        projects: { list: async () => ({ projects: [] }) },
      },
      member: { list: async () => ({ members: [] }) },
    },
  }),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: { $get: async () => new Response(JSON.stringify({ projects: [] })) },
        },
      },
    },
  },
}));

const nativeGlossary = {
  id: "glossary-1",
  name: "Brand terms",
  description: "",
  source: "native",
  sourceLocale: "en-US",
  languages: [
    { locale: "en-US", name: "English (United States)", isSource: true },
    { locale: "fr-FR", name: "French (France)", isSource: false },
  ],
};

const conceptsPage = {
  concepts: [],
  total: 0,
  usageStatusCounts: {},
  pagination: { hasMore: false },
  nextCursor: null,
};

const outage = () =>
  new GoSvcClientError({
    code: "service_unavailable",
    message: "The glossary service is not responding",
    status: 503,
  });

function renderDetail() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <NativeGlossaryDetail organizationSlug="acme" glossaryId="glossary-1" canManageGlossaries />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("NativeGlossaryDetail", () => {
  it("reads the glossary and its concepts again when both failed in an outage", async () => {
    mocks.getGlossary.mockRejectedValueOnce(outage());
    mocks.getGlossary.mockResolvedValue({ glossary: nativeGlossary, canContribute: true });
    mocks.pageConcepts.mockRejectedValueOnce(outage());
    mocks.pageConcepts.mockResolvedValue(conceptsPage);
    renderDetail();

    expect(await screen.findByText("Unable to load glossary")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.queryByText("Unable to load concepts")).toBeNull();
    expect(mocks.pageConcepts).toHaveBeenCalledTimes(2);
  });

  it("offers a retry when only the concepts fail to load", async () => {
    mocks.getGlossary.mockResolvedValue({ glossary: nativeGlossary, canContribute: true });
    mocks.pageConcepts.mockRejectedValueOnce(outage());
    mocks.pageConcepts.mockResolvedValue(conceptsPage);
    renderDetail();

    expect(await screen.findByText("Unable to load concepts")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    await vi.waitFor(() => expect(screen.queryByText("Unable to load concepts")).toBeNull());
    expect(mocks.pageConcepts).toHaveBeenCalledTimes(2);
  });
});
