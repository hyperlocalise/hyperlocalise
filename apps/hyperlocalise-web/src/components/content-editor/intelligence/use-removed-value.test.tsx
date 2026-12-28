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

import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { ContentEditorSegmentMaxLengthEditor } from "@/packages/content-editor/changing-strings/length-limit";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorKeyContextEditor } from "@/packages/content-editor/describing-keys/key-context-editor";
import {
  ContentEditorKeyDetails,
  ContentEditorKeyDetailsEditingContext,
} from "@/packages/content-editor/describing-keys/key-details";

const DESIGN_URL = "https://www.figma.com/file/b";

type Values = { context?: string; limit?: number; tags: string[]; designUrl?: string };

const ALL: Values = { context: "Old note", limit: 20, tags: ["checkout"], designUrl: DESIGN_URL };

/** The parts of the panel over values that change as the server would change them. */
function Panel({ start, fail }: { start: Values; fail: { next: boolean } }) {
  const [values, setValues] = useState(start);
  const set = async (next: Partial<Values>) => {
    if (fail.next) {
      fail.next = false;
      throw new Error("Offline");
    }
    setValues((current) => ({ ...current, ...next }));
  };
  const edit = {
    isSaving: false,
    canEditSegment: () => true,
    onSetTags: ({ addTags }: { addTags: string[] }) => set({ tags: addTags }),
    onSetDesignUrl: ({ designUrl }: { designUrl: string | null }) =>
      set({ designUrl: designUrl ?? undefined }),
    onSetContext: ({ context }: { context: string | null }) =>
      set({ context: context ?? undefined }),
  };
  return (
    <ContentEditorKeyDetailsEditingContext.Provider value={edit}>
      <ContentEditorKeyContextEditor segmentId="key-1" context={values.context} title="Context">
        <p>{values.context ?? "No context"}</p>
      </ContentEditorKeyContextEditor>
      <ContentEditorSegmentMaxLengthEditor
        maxLength={values.limit}
        characterCount={values.limit ? 5 : undefined}
        canEdit
        compact
        onSave={(limit) => set({ limit: limit ?? undefined })}
      />
      <ContentEditorKeyDetails segmentId="key-1" tags={values.tags} designUrl={values.designUrl} />
    </ContentEditorKeyDetailsEditingContext.Provider>
  );
}

function renderPanel() {
  const fail = { next: false };
  render(
    <ContentEditorTestProviders>
      <Panel start={ALL} fail={fail} />
    </ContentEditorTestProviders>,
  );
  return fail;
}

async function undo() {
  expect(await screen.findByText("Removed", { selector: "[data-slot=done-mark]" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
}

const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

describe("Undo after removing a string detail", () => {
  it.each([
    ["the context", "Remove context", () => screen.findByText("Old note")],
    ["the design link", "Remove link", () => screen.findByRole("button", { name: "Remove link" })],
    ["a tag", /Remove.*checkout/, () => screen.findByRole("button", { name: /Remove.*checkout/ })],
    ["the limit", "Remove limit", () => screen.findByRole("button", { name: "Remove limit" })],
  ])("puts %s back", async (_, remove, findBack) => {
    renderPanel();
    await click(remove);
    expect(screen.queryByRole("button", { name: remove })).not.toBeInTheDocument();
    await undo();
    expect(await findBack()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("offers nothing when the removal failed, and says so when the undo fails", async () => {
    const fail = renderPanel();
    fail.next = true;
    await click("Remove context");
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();

    await click("Remove context");
    fail.next = true;
    await undo();
    expect(await screen.findByText("Couldn't put it back.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
  });
});
