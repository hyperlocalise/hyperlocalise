/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
// @vitest-environment happy-dom

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  ContentEditorFailures,
  ContentEditorFailuresContext,
} from "@/packages/content-editor/showing-failures/failures";
import { ContentEditorPageResult } from "@/packages/content-editor/showing-results/result-notices";
import { renderWithIntl } from "@/packages/render-with-intl";
import type { ContentEditorReplaceResult, ContentEditorReplacePreview } from "./find-replace";

import type { ContentEditorFindReplaceHandlers } from "./find-replace";
import { ContentEditorFindReplaceDialog } from "./find-replace-dialog";

const noneSkipped = { locked: 0, hidden: 0, approved: 0, qa: 0, sourceReview: 0 };

function preview(
  overrides: Partial<ContentEditorReplacePreview> = {},
): ContentEditorReplacePreview {
  return {
    matches: [
      {
        externalStringId: "first",
        key: "app.title",
        sourcePath: "a.json",
        sourceText: "Acme app",
        targetText: "Appli Acme",
        replacedText: "Appli Nova",
        matchCount: 1,
      },
      {
        externalStringId: "second",
        key: "app.locked",
        sourcePath: "a.json",
        sourceText: "Acme locked",
        targetText: "Acme verrouillé",
        replacedText: "Nova verrouillé",
        matchCount: 1,
        skip: "locked",
      },
      {
        externalStringId: "third",
        key: "app.footer",
        sourcePath: "a.json",
        sourceText: "By Acme",
        targetText: "Par Acme",
        replacedText: "Par Nova",
        matchCount: 1,
      },
    ],
    stringCount: 3,
    matchCount: 3,
    replaceableCount: 2,
    skipped: { ...noneSkipped, locked: 1 },
    canReplace: true,
    truncated: false,
    ...overrides,
  };
}

function applied(count: number): ContentEditorReplaceResult {
  return { replacedCount: count, skipped: noneSkipped };
}

function renderDialog(handlers: Partial<ContentEditorFindReplaceHandlers> = {}) {
  const props: ContentEditorFindReplaceHandlers = {
    scopes: ["file", "allFiles", "filtered"],
    preview: vi.fn(async () => preview()),
    apply: vi.fn(async (_input, ids: string[]) => applied(ids.length)),
    ...handlers,
  };
  renderWithIntl(
    <ContentEditorFindReplaceDialog open onOpenChange={vi.fn()} locale="fr" handlers={props} />,
  );
  return props;
}

async function find(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole("textbox", { name: "Find" }), "Acme");
  await user.type(screen.getByRole("textbox", { name: "Replace with" }), "Nova");
  await user.click(screen.getByRole("button", { name: "Find" }));
}

describe("ContentEditorFindReplaceDialog", () => {
  it("lists matches and how many strings a replace changes", async () => {
    const user = userEvent.setup();
    const handlers = renderDialog();
    await find(user);

    expect(await screen.findByText(/3 strings match/)).toBeInTheDocument();
    expect(screen.getByText(/2 strings can be replaced/)).toBeInTheDocument();
    expect(screen.getByText("Nova", { selector: "ins" })).toBeInTheDocument();
    expect(handlers.preview).toHaveBeenCalledWith(
      expect.objectContaining({ find: "Acme", replace: "Nova", findIn: "target", scope: "file" }),
    );
  });

  it("steps through matches and replaces one at a time", async () => {
    const user = userEvent.setup();
    const handlers = renderDialog();
    await find(user);
    await screen.findByText("Nova", { selector: "ins" });

    await user.click(screen.getByRole("button", { name: "Replace" }));
    await waitFor(() => expect(handlers.apply).toHaveBeenCalledWith(expect.anything(), ["first"]));
    // The locked match is next and cannot be replaced; skip past it.
    expect(await screen.findByText("Locked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("Nova", { selector: "ins" })).toBeInTheDocument();
  });

  it("asks before Replace all and sends every replaceable string", async () => {
    const user = userEvent.setup();
    const handlers = renderDialog();
    await find(user);

    await user.click(await screen.findByRole("button", { name: "Replace all (2)" }));
    expect(screen.getByText(/Replace in 2 strings\?/)).toBeInTheDocument();
    expect(handlers.apply).not.toHaveBeenCalled();

    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Replace" }),
    );
    await waitFor(() =>
      expect(handlers.apply).toHaveBeenCalledWith(expect.anything(), ["first", "third"]),
    );
    // Finds again to show what is left.
    await waitFor(() => expect(handlers.preview).toHaveBeenCalledTimes(2));
  });

  it("only searches when finding in source text", async () => {
    const user = userEvent.setup();
    renderDialog({
      preview: vi.fn(async () => preview({ canReplace: false, replaceableCount: 0 })),
    });
    await user.click(screen.getByRole("combobox", { name: "Look in" }));
    await user.click(await screen.findByRole("option", { name: "Source" }));
    expect(screen.getByRole("textbox", { name: "Replace with" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Find" }), "Acme");
    await user.click(screen.getByRole("button", { name: "Find" }));

    expect(await screen.findByText(/only searched/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Replace all/ })).not.toBeInTheDocument();
  });

  it("says in the dialog what it replaced, and undoes it there", async () => {
    const user = userEvent.setup();
    const undo = vi.fn(async () => undefined);
    const handlers = renderDialog({
      apply: vi.fn(async () => ({ ...applied(1), operationId: "op-1" })),
      undo,
    });
    await find(user);
    await user.click(await screen.findByRole("button", { name: "Replace" }));

    expect(await screen.findByText("Replaced in 1 string.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledWith("op-1");
    expect(await screen.findByText("Replace undone.")).toBeInTheDocument();
    // The string matches again.
    await waitFor(() => expect(handlers.preview).toHaveBeenCalledTimes(2));
  });

  it("hands Undo to the list when it closes", async () => {
    const user = userEvent.setup();
    const failures = new ContentEditorFailures();
    const handlers: ContentEditorFindReplaceHandlers = {
      scopes: ["file"],
      preview: vi.fn(async () => preview()),
      apply: vi.fn(async () => ({ ...applied(1), operationId: "op-1" })),
      undo: vi.fn(async () => undefined),
    };
    function Page() {
      const [open, setOpen] = useState(true);
      return (
        <ContentEditorFailuresContext.Provider value={failures}>
          <ContentEditorPageResult />
          <ContentEditorFindReplaceDialog
            open={open}
            onOpenChange={setOpen}
            locale="fr"
            handlers={handlers}
          />
        </ContentEditorFailuresContext.Provider>
      );
    }
    renderWithIntl(<Page />);
    await find(user);
    await user.click(await screen.findByRole("button", { name: "Replace" }));
    await screen.findByText("Replaced in 1 string.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(failures.results.onPage?.title).toBe("Replaced in 1 string."));
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(handlers.undo).toHaveBeenCalledWith("op-1");
    expect(await screen.findByText("Replace undone.")).toBeInTheDocument();
  });
});
