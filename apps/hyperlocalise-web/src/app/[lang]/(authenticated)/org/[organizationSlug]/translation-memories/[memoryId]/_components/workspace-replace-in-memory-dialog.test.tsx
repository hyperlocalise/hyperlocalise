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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceReplaceInMemoryDialog } from "./workspace-replace-in-memory-dialog";

const { previewReplace, replace, url } = vi.hoisted(() => ({
  previewReplace: vi.fn(),
  replace: vi.fn(),
  url: { search: "" },
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(url.search) }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { memory: { entries: { previewReplace, replace } } };
  return { useGoSvcClient: () => ({ client }) };
});

const AS_OF = "2026-12-24T10:00:00.123456Z";

function preview(overrides: object = {}) {
  return {
    replacePreview: {
      matching: 2,
      skipped: 0,
      truncated: false,
      asOf: AS_OF,
      samples: [
        {
          id: "a",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          sourceText: "Your basket",
          targetText: "Votre panier",
          replacedText: "Votre sac",
        },
      ],
      ...overrides,
    },
  };
}

function renderDialog() {
  const onReplaced = vi.fn();
  const onChanged = vi.fn();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" onError={() => undefined}>
        <WorkspaceReplaceInMemoryDialog
          organizationSlug="acme"
          memoryId="mem_1"
          localeCoverage={["de-DE", "fr-FR"]}
          onChanged={onChanged}
          onReplaced={onReplaced}
          onClose={onClose}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onChanged, onReplaced, onClose };
}

async function find() {
  await userEvent.type(screen.getByRole("textbox", { name: "Find" }), "panier");
  await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "sac");
  await userEvent.click(screen.getByRole("button", { name: "Find" }));
}

const request = {
  find: "panier",
  replace: "sac",
  field: "target",
  matchCase: false,
  wholeWord: false,
};

describe("WorkspaceReplaceInMemoryDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    url.search = "";
    previewReplace.mockResolvedValue(preview());
  });

  it("shows the changes first, then makes them batch by batch", async () => {
    replace
      .mockResolvedValueOnce({ replace: { updated: 1, skipped: 1, nextCursor: "a" } })
      .mockResolvedValueOnce({ replace: { updated: 1, skipped: 0, nextCursor: null } });
    const { onChanged, onReplaced, onClose } = renderDialog();
    await find();

    expect(await screen.findByText("sac", { selector: "ins" })).toBeInTheDocument();
    expect(screen.getByText(/2 entries change/)).toHaveTextContent("The first 1 are listed here.");
    expect(previewReplace).toHaveBeenCalledWith("acme", "mem_1", { ...request, filters: {} });
    expect(replace).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Replace in 2 entries" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const batch = { ...request, filters: {}, asOf: AS_OF, limit: 2000 };
    expect(replace.mock.calls).toEqual([
      ["acme", "mem_1", batch],
      ["acme", "mem_1", { ...batch, cursor: "a" }],
    ]);
    expect(onChanged).toHaveBeenCalled();
    expect(onReplaced).toHaveBeenCalledWith({
      title: "Changed 2 entries. They are drafts now.",
      reasons: [expect.stringMatching(/^1 entry stayed as it was/)],
    });
  });

  it("keeps to the list's filters, unless they are turned off", async () => {
    url.search = "targetLocale=fr-FR&reviewStatus=approved&sort=updated_at";
    renderDialog();
    await find();
    expect(previewReplace).toHaveBeenLastCalledWith("acme", "mem_1", {
      ...request,
      filters: { targetLocale: "fr-FR", reviewStatus: "approved" },
    });
    await userEvent.click(screen.getByRole("checkbox", { name: /filters/ }));
    await userEvent.click(screen.getByRole("button", { name: "Find" }));
    // The locale has its own field, which still says French.
    expect(previewReplace).toHaveBeenLastCalledWith("acme", "mem_1", {
      ...request,
      filters: { targetLocale: "fr-FR" },
    });
    await userEvent.click(screen.getByRole("combobox", { name: "Target language" }));
    await userEvent.click(await screen.findByRole("option", { name: "Every language" }));
    await userEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(previewReplace).toHaveBeenLastCalledWith("acme", "mem_1", { ...request, filters: {} });
  });

  it("looks in both texts, and says what stays because of a placeholder", async () => {
    const [sample] = preview().replacePreview.samples;
    previewReplace.mockResolvedValue(
      preview({
        matching: 1,
        skipped: 3,
        skippedMarkup: 2,
        samples: [{ ...sample, replacedSource: "Your bag", replacedTarget: null }],
      }),
    );
    renderDialog();
    await userEvent.click(screen.getByRole("combobox", { name: "Look in" }));
    await userEvent.click(await screen.findByRole("option", { name: "Both" }));
    await find();
    expect(previewReplace).toHaveBeenLastCalledWith("acme", "mem_1", {
      ...request,
      field: "both",
      filters: {},
    });
    expect(await screen.findByText("bag", { selector: "ins" })).toBeInTheDocument();
    expect(screen.queryByText("panier")).not.toBeInTheDocument();
    expect(screen.getByText(/2 more entries stay as they are/)).toBeInTheDocument();
    expect(screen.getByText(/1 more entry has this text/)).toBeInTheDocument();
  });

  it("asks to find again after the text changes", async () => {
    renderDialog();
    await find();
    expect(await screen.findByRole("button", { name: "Replace in 2 entries" })).toBeEnabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "s");
    expect(screen.queryByText("sac")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Replace/ })).not.toBeInTheDocument();
  });

  it("stops between batches and says how many changed", async () => {
    let finish: (value: unknown) => void = () => undefined;
    replace.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { onReplaced, onClose } = renderDialog();
    await find();
    await userEvent.click(await screen.findByRole("button", { name: "Replace in 2 entries" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
    finish({ replace: { updated: 1, skipped: 0, nextCursor: "a" } });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledTimes(1);
    expect(onReplaced).toHaveBeenCalledWith({ reasons: ["Stopped after changing 1 entry."] });
  });

  it("says what was changed when a later batch fails, and stays open", async () => {
    replace
      .mockResolvedValueOnce({ replace: { updated: 1, skipped: 0, nextCursor: "a" } })
      .mockRejectedValueOnce(new Error("offline"));
    const { onClose, onChanged } = renderDialog();
    await find();
    await userEvent.click(await screen.findByRole("button", { name: "Replace in 2 entries" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "1 entry was changed before this failed",
    );
    expect(onChanged).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("has nothing to replace when no entry matches", async () => {
    previewReplace.mockResolvedValue(preview({ matching: 0, samples: [] }));
    renderDialog();
    await find();
    expect(await screen.findByText("No entry would change.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Replace/ })).not.toBeInTheDocument();
  });
});
