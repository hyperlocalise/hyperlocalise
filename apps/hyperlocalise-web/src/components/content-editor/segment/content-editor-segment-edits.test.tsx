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
  segments: [{ externalStringId: "key-1", key: "p#srx.0", sourceText: "One two " }],
  removedExternalStringIds: [],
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
    });
    await waitFor(() => expect(onEdited).toHaveBeenCalledWith("key-1"));
  });

  it("joins with the next segment immediately and keeps focus on the surviving ID", async () => {
    const onEdit = vi.fn(async () => ({
      segments: [{ externalStringId: "key-1", key: "p#1#join.p#2", sourceText: "One two three" }],
      removedExternalStringIds: ["key-2"],
    }));
    const { onEdited } = renderProvider("join", onEdit);

    await waitFor(() => expect(onEdited).toHaveBeenCalledWith("key-1"));
    expect(onEdit).toHaveBeenCalledWith({
      kind: "join",
      externalStringId: "key-1",
    });
  });
});
