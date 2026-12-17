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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorSegmentEditInput } from "@/components/content-editor/project-file/use-content-editor-mutations";
import type { CatSegmentEditResponse } from "@/lib/go-svc/go-svc-cat-segment-edit.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import {
  ContentEditorSegmentEditsProvider,
  useContentEditorSegmentEditing,
} from "./content-editor-segment-edits";

const segment = {
  id: "key-1",
  sourceText: "One two three",
  sourcePath: "brochure.docx",
};

const edited: CatSegmentEditResponse = {
  segments: [{ externalStringId: "new-1", key: "p#srx.0", sourceText: "One two " }],
  removedExternalStringIds: ["key-1"],
};

function Requester({
  action,
  onEdited,
}: {
  action: "split" | "join";
  onEdited: (segmentId: string) => void;
}) {
  const editing = useContentEditorSegmentEditing();
  useEffect(() => {
    if (action === "split") {
      editing?.requestSplit(segment, onEdited);
    } else {
      editing?.requestJoinNext(segment, onEdited);
    }
    // Once, as a menu click would.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function renderProvider(
  action: "split" | "join",
  onEdit: (input: ContentEditorSegmentEditInput) => Promise<CatSegmentEditResponse>,
) {
  const onEdited = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <ContentEditorSegmentEditsProvider
        enabled
        fileSourcePath="brochure.docx"
        isPending={false}
        onEdit={onEdit}
      >
        <Requester action={action} onEdited={onEdited} />
      </ContentEditorSegmentEditsProvider>
    </IntlProvider>,
  );
  return { onEdited };
}

describe("ContentEditorSegmentEditsProvider", () => {
  it("splits where the translator moves the split point with the arrow keys", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn(async () => edited);
    const { onEdited } = renderProvider("split", onEdit);

    const points = await screen.findByRole("listbox", { name: "Where to split" });
    // Two points (before "two" and before "three"); the dialog starts at the first.
    expect(points).toHaveAttribute("aria-activedescendant", "segment-split-piece-1");
    points.focus();
    await user.keyboard("{ArrowRight}{Enter}");

    expect(onEdit).toHaveBeenCalledWith({
      kind: "split",
      externalStringId: "key-1",
      offset: "One two ".length,
      confirmDiscard: false,
    });
    await waitFor(() => expect(onEdited).toHaveBeenCalledWith("new-1"));
  });

  it("asks before discarding work, then joins again with consent", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn(async (input: ContentEditorSegmentEditInput) => {
      if (!input.confirmDiscard) {
        throw new Error("Discards work", {
          cause: new GoSvcClientError({
            code: "segment_edit_discards_work",
            message: "Discards work",
            status: 409,
            details: { translatedLocales: ["fr-FR", "de-DE"], commentCount: 0 },
          }),
        });
      }
      return edited;
    });
    const { onEdited } = renderProvider("join", onEdit);

    expect(await screen.findByText("Discard existing work?")).toBeInTheDocument();
    expect(screen.getByText("Languages: fr-FR, de-DE")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Discard and continue" }));

    await waitFor(() => expect(onEdited).toHaveBeenCalledWith("new-1"));
    expect(onEdit).toHaveBeenLastCalledWith({
      kind: "join",
      externalStringId: "key-1",
      confirmDiscard: true,
    });
  });
});
