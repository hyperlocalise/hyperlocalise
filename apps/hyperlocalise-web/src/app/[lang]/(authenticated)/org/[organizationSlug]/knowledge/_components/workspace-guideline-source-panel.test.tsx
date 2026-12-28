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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GuidelineSource } from "@/lib/go-svc/go-svc-guidelines-api";

const mocks = vi.hoisted(() => ({
  checkSource: vi.fn(),
  unlinkSource: vi.fn(),
  onUnlinked: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: { guidelines: { checkSource: mocks.checkSource, unlinkSource: mocks.unlinkSource } },
  }),
}));

import { WorkspaceGuidelineSourcePanel } from "./workspace-guideline-source-panel";
import { storyGuidelineDocument } from "./guideline-story-fixtures";

const working: GuidelineSource = {
  provider: "notion",
  url: "https://notion.test/tone",
  title: "Tone of voice",
  checkedAt: new Date().toISOString(),
  errorCode: null,
  incomplete: false,
};

function show(source: GuidelineSource, canUpdate = true) {
  const document = storyGuidelineDocument({ id: "d1", source });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en">
        <WorkspaceGuidelineSourcePanel
          organizationSlug="acme"
          guidelineId={document.id}
          source={source}
          canUpdate={canUpdate}
          onUnlinked={mocks.onUnlinked}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return document;
}

describe("WorkspaceGuidelineSourcePanel", () => {
  afterEach(() => vi.clearAllMocks());

  it("checks the page and says whether its text changed", async () => {
    const document = show(working);
    mocks.checkSource.mockResolvedValueOnce({ document, changed: true });

    expect(
      screen.getByRole("link", { name: "Open “Tone of voice” in Notion" }).getAttribute("href"),
    ).toBe("https://notion.test/tone");
    await userEvent.click(screen.getByRole("button", { name: "Check now" }));

    expect(await screen.findByText("Updated")).toBeInTheDocument();
    expect(mocks.checkSource).toHaveBeenCalledWith("acme", "d1");
  });

  it("asks before it unlinks the page", async () => {
    show(working);
    mocks.unlinkSource.mockResolvedValueOnce(storyGuidelineDocument({ id: "d1" }));

    await userEvent.click(screen.getByRole("button", { name: "Unlink" }));
    expect(mocks.unlinkSource).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Unlink" }));

    await waitFor(() => expect(mocks.onUnlinked).toHaveBeenCalled());
    expect(mocks.unlinkSource).toHaveBeenCalledWith("acme", "d1");
  });

  it("says that the page has no changes", async () => {
    const document = show(working);
    mocks.checkSource.mockResolvedValueOnce({ document, changed: false });

    await userEvent.click(screen.getByRole("button", { name: "Check now" }));
    expect(await screen.findByText("No changes")).toBeInTheDocument();
  });

  it("says why the page can't be read, also to people who can't change it", () => {
    show({ ...working, errorCode: "source_trashed" }, false);

    expect(screen.getByText("The page is in the trash in Notion.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
