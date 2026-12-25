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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

const mocks = vi.hoisted(() => ({
  listPages: vi.fn(),
  linkDocument: vi.fn(),
  client: {} as Record<string, unknown>,
}));
mocks.client = {
  notion: { listPages: mocks.listPages },
  guidelines: { linkDocument: mocks.linkDocument },
};

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ loading: false, client: mocks.client }),
}));

import { WorkspaceNotionPageDialog } from "./workspace-notion-page-dialog";

const tone = { id: "p1", title: "Tone of voice", url: "https://notion.test/p1", lastEditedAt: "" };
const terms = { id: "p2", title: "Terms", url: "https://notion.test/p2", lastEditedAt: "" };

function failure(code: string, status: number, details?: unknown) {
  return new GoSvcClientError({ code, status, message: code, details });
}

function linkedAs(id: string, subpages: { id: string; title: string; url: string }[] = []) {
  return { document: { id }, subpages };
}

function open() {
  const onLinked = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en">
        <WorkspaceNotionPageDialog
          open
          onOpenChange={onOpenChange}
          organizationSlug="acme"
          locales={["fr-FR"]}
          isGlobal
          onLinked={onLinked}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onLinked, onOpenChange };
}

describe("WorkspaceNotionPageDialog", () => {
  afterEach(() => vi.clearAllMocks());

  it("makes a guideline of each chosen page", async () => {
    mocks.listPages.mockResolvedValue({ pages: [tone, terms], nextCursor: null });
    mocks.linkDocument.mockResolvedValueOnce(linkedAs("d1")).mockResolvedValueOnce(linkedAs("d2"));
    const { onLinked, onOpenChange } = open();

    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Terms/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 2 pages" }));

    await waitFor(() => expect(onLinked).toHaveBeenCalledWith(["d1", "d2"]));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mocks.linkDocument).toHaveBeenCalledWith("acme", {
      provider: "notion",
      externalId: "p1",
      locales: ["fr-FR"],
      isGlobal: true,
    });
  });

  it("offers the subpages, and goes on without them", async () => {
    mocks.listPages.mockResolvedValue({ pages: [tone], nextCursor: null });
    mocks.linkDocument.mockResolvedValueOnce(
      linkedAs("d1", [{ id: "s1", title: "Tone in ads", url: "https://notion.test/s1" }]),
    );
    const { onLinked } = open();

    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 page" }));

    await screen.findByRole("checkbox", { name: "Tone in ads" });
    expect(onLinked).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Continue without subpages" }));
    expect(onLinked).toHaveBeenCalledWith(["d1"]);
  });

  it("says why a page can't be added, and keeps the ones that were", async () => {
    mocks.listPages.mockResolvedValue({ pages: [tone, terms], nextCursor: null });
    mocks.linkDocument
      .mockResolvedValueOnce(linkedAs("d1"))
      .mockRejectedValueOnce(
        failure("guideline_source_already_linked", 409, { documentId: "old", title: "Our terms" }),
      );
    const { onLinked } = open();

    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Terms/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 2 pages" }));

    const existing = await screen.findByRole("link", { name: "Our terms" });
    expect(existing.getAttribute("href")).toBe("/org/acme/knowledge/old");
    expect(screen.getByText("Couldn't add 1 page")).toBeTruthy();
    expect(onLinked).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onLinked).toHaveBeenCalledWith(["d1"]);
  });

  it("asks to connect Notion, without trying again by itself", async () => {
    mocks.listPages.mockRejectedValue(failure("pipes_not_connected", 409));
    open();

    const link = await screen.findByRole("link", { name: "Open Integrations" });
    expect(link.getAttribute("href")).toBe("/org/acme/integrations");
    expect(mocks.listPages).toHaveBeenCalledOnce();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
