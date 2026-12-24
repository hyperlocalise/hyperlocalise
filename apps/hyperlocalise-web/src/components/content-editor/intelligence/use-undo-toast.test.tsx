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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorSegmentMaxLengthEditor } from "@/components/content-editor/segment/content-editor-segment-max-length-editor";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorKeyContextEditor } from "./content-editor-key-context-editor";
import {
  ContentEditorKeyDetails,
  ContentEditorKeyDetailsEditingContext,
} from "./content-editor-key-details";

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));

const DESIGN_URL = "https://www.figma.com/file/b";

function renderPanel() {
  const edit = {
    isSaving: false,
    canEditSegment: () => true,
    onSetTags: vi.fn().mockResolvedValue(undefined),
    onSetDesignUrl: vi.fn().mockResolvedValue(undefined),
    onSetContext: vi.fn().mockResolvedValue(undefined),
  };
  const onSetLimit = vi.fn().mockResolvedValue(undefined);
  render(
    <ContentEditorTestProviders>
      <ContentEditorKeyDetailsEditingContext.Provider value={edit}>
        <ContentEditorKeyContextEditor segmentId="key-1" context="Old note" title="Context">
          <p>Old note</p>
        </ContentEditorKeyContextEditor>
        <ContentEditorSegmentMaxLengthEditor maxLength={20} canEdit compact onSave={onSetLimit} />
        <ContentEditorKeyDetails segmentId="key-1" tags={["checkout"]} designUrl={DESIGN_URL} />
      </ContentEditorKeyDetailsEditingContext.Provider>
    </ContentEditorTestProviders>,
  );
  return { ...edit, onSetLimit };
}

/** Presses Undo on the only toast shown so far. */
async function undo(message: string) {
  await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
  const [text, options] = toast.mock.calls[0]!;
  expect(text).toBe(message);
  expect(options.action.label).toBe("Undo");
  options.action.onClick();
}

describe("Undo after removing a string detail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("puts the context back", async () => {
    const edit = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Remove context" }));
    await undo("Context removed.");
    expect(edit.onSetContext).toHaveBeenLastCalledWith({ segmentId: "key-1", context: "Old note" });
  });

  it("puts the design link back", async () => {
    const edit = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Remove link" }));
    await undo("Design link removed.");
    expect(edit.onSetDesignUrl).toHaveBeenLastCalledWith({
      segmentId: "key-1",
      designUrl: DESIGN_URL,
    });
  });

  it("puts a tag back", async () => {
    const edit = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: /Remove.*checkout/ }));
    await undo("Tag removed.");
    expect(edit.onSetTags).toHaveBeenLastCalledWith({
      segmentIds: ["key-1"],
      addTags: ["checkout"],
      removeTags: [],
    });
  });

  it("puts the limit back", async () => {
    const edit = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Set character limit" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await undo("Limit removed.");
    expect(edit.onSetLimit).toHaveBeenLastCalledWith(20);
  });

  it("offers nothing when the removal failed, and says so when the undo fails", async () => {
    const edit = renderPanel();
    edit.onSetContext.mockRejectedValueOnce(new Error("Offline"));
    await userEvent.click(screen.getByRole("button", { name: "Remove context" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
    expect(toast).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Remove context" }));
    edit.onSetContext.mockRejectedValueOnce(new Error("Offline"));
    await undo("Context removed.");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Could not put it back."));
  });
});
