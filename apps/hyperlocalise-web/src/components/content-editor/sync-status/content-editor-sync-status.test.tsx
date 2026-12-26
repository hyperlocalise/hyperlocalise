// @vitest-environment happy-dom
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
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { RejectedSchema, RejectReason } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import { ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import type { EditsState } from "@/lib/harmonia/harmonia-client";
import { pendingEdit } from "@/lib/harmonia/replica";
import { create } from "@bufbuild/protobuf";

import { ContentEditorEditsStore } from "../project-file/live-sync/content-editor-edits-store";
import { renderWithContentEditorProviders } from "../shared/content-editor-test-utils";
import { ContentEditorSegmentStore } from "../workspace/store/content-editor-segment-store";
import { ContentEditorSyncStatus } from "./content-editor-sync-status";

const dismiss = vi.fn(() => Promise.resolve());
let edits: ContentEditorEditsStore | null;
const segments = new ContentEditorSegmentStore();
vi.mock("../workspace/content-editor-workspace-context", () => ({
  useContentEditorWorkspace: () => ({ edits, segments }),
}));

const edit = pendingEdit(create(ScopeSchema), {
  case: "saveTranslation",
  value: { keyId: "a", locale: "fr", text: "Salut" },
});
const show = (state: Partial<EditsState>) =>
  act(() => edits?.update({ pending: [], rejected: [], connection: "online", ...state }));

describe("ContentEditorSyncStatus", () => {
  beforeEach(() => {
    edits = new ContentEditorEditsStore(dismiss);
    renderWithContentEditorProviders(<ContentEditorSyncStatus />);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("leaves edits that only wait to the sign in the app's header", () => {
    show({ connection: "offline", pending: [edit] });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("tells a screen reader when an edit is saved", () => {
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    show({ pending: [edit] });
    expect(status.textContent).toBe("");
    show({});
    expect(status.textContent).toBe("Saved");
    show({ pending: [edit] });
    expect(status.textContent).toBe("");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("tells a screen reader when a save is done in a workspace without Harmonia", () => {
    cleanup();
    edits = null;
    renderWithContentEditorProviders(<ContentEditorSyncStatus />);
    const status = screen.getByRole("status");
    const save = (hasFailed: boolean) => {
      act(() => void segments.beginWrite("a", "approve"));
      expect(status.textContent).toBe("");
      act(() => {
        if (hasFailed) segments.recordFailedWrite();
        segments.endWrite("a");
      });
    };
    save(false);
    expect(status.textContent).toBe("Saved");
    save(true);
    expect(status.textContent).toBe("");
    save(false);
    expect(status.textContent).toBe("Saved");
  });

  it("lists refused text with the reason until it is dismissed", () => {
    const rejection = create(RejectedSchema, { reason: RejectReason.LOCKED });
    show({ rejected: [{ ...edit, rejection }] });
    fireEvent.click(screen.getByRole("button", { name: "1 change not saved" }));
    expect(screen.getByText("Salut")).toBeTruthy();
    expect(screen.getByText(/this string is locked/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(dismiss).toHaveBeenCalledExactlyOnceWith([edit.mutation.mutationId]);
  });
});
