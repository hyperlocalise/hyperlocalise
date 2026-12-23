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

import type { ContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync";
import { ContentEditorEditsStore } from "../project-file/live-sync/content-editor-edits-store";
import { ContentEditorLiveSyncContext } from "../project-file/live-sync/content-editor-live-sync-context";
import { renderWithContentEditorProviders } from "../shared/content-editor-test-utils";
import { ContentEditorPresenceField } from "./content-editor-presence-field";
import { ContentEditorPresenceStore } from "./content-editor-presence-store";

const focusString = vi.fn();
const leaveString = vi.fn();
const edits = new ContentEditorEditsStore(() => Promise.resolve());
let presence: ContentEditorPresenceStore;

const field = (segmentId: string) => (
  <ContentEditorLiveSyncContext.Provider
    value={{ edits, presence, focusString, leaveString } as unknown as ContentEditorLiveSync}
  >
    <ContentEditorPresenceField segmentIds={[segmentId]} targetLocale="fr">
      <textarea aria-label="Translation" />
    </ContentEditorPresenceField>
  </ContentEditorLiveSyncContext.Provider>
);
const graceIsOn = (keyId: string, editing: boolean) =>
  act(() =>
    presence.setPeers("f1", "fr", [{ userId: "grace", userName: "Grace Hopper", keyId, editing }]),
  );

describe("ContentEditorPresenceField", () => {
  beforeEach(() => {
    presence = new ContentEditorPresenceStore();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("adds nothing around the input without live sync", () => {
    const { container } = renderWithContentEditorProviders(
      <ContentEditorPresenceField segmentIds={["a"]} targetLocale="fr" className="flex-1">
        <textarea aria-label="Translation" />
      </ContentEditorPresenceField>,
    );
    const input = screen.getByRole("textbox");
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: "Salut" } });
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toBe(input);
  });

  it("names the person on the string, and follows them to another", () => {
    renderWithContentEditorProviders(field("a"));
    graceIsOn("a", false);
    expect(screen.getByText("Grace Hopper")).toBeTruthy();
    expect(screen.getByText("Grace Hopper is on this string")).toBeTruthy();
    graceIsOn("b", false);
    expect(screen.queryByText("Grace Hopper")).toBeNull();
  });

  it("counts an open image as being on it, also while nothing in it has the focus", () => {
    const { unmount } = renderWithContentEditorProviders(
      <ContentEditorLiveSyncContext.Provider
        value={{ edits, presence, focusString, leaveString } as unknown as ContentEditorLiveSync}
      >
        <ContentEditorPresenceField segmentIds={["a"]} targetLocale="fr" isOpen>
          <button type="button">Upload</button>
        </ContentEditorPresenceField>
      </ContentEditorLiveSyncContext.Provider>,
    );
    const focus = { segmentIds: ["a"], targetLocale: "fr", editing: false };
    expect(focusString).toHaveBeenLastCalledWith(expect.anything(), focus);
    fireEvent.focus(screen.getByRole("button"));
    fireEvent.blur(screen.getByRole("button"));
    expect(leaveString).not.toHaveBeenCalled();
    unmount();
    expect(leaveString).toHaveBeenCalledTimes(1);
  });

  it("puts no marker over a whole panel, but still reports it", () => {
    renderWithContentEditorProviders(
      <ContentEditorLiveSyncContext.Provider
        value={{ edits, presence, focusString, leaveString } as unknown as ContentEditorLiveSync}
      >
        <ContentEditorPresenceField segmentIds={["a"]} targetLocale="fr" isOpen isPane>
          <p>Document</p>
        </ContentEditorPresenceField>
      </ContentEditorLiveSyncContext.Provider>,
    );
    graceIsOn("a", false);
    expect(screen.queryByText("Grace Hopper is on this string")).toBeNull();
    expect(focusString).toHaveBeenLastCalledWith(expect.anything(), {
      segmentIds: ["a"],
      targetLocale: "fr",
      editing: false,
    });
  });

  it("warns only while both are in the string and the other has typed", () => {
    renderWithContentEditorProviders(field("a"));
    const input = screen.getByRole("textbox");
    graceIsOn("a", true);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => input.focus());
    expect(screen.getByRole("status").textContent).toContain("Grace Hopper is also editing");
    graceIsOn("a", false);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("reports the focus, the first keystroke and leaving", () => {
    renderWithContentEditorProviders(field("a"));
    const input = screen.getByRole("textbox");
    act(() => input.focus());
    fireEvent.input(input, { target: { value: "B" } });
    fireEvent.input(input, { target: { value: "Bo" } });
    expect(focusString.mock.calls.map(([, focus]) => focus)).toEqual([
      { segmentIds: ["a"], targetLocale: "fr", editing: false },
      { segmentIds: ["a"], targetLocale: "fr", editing: true },
    ]);
    leaveString.mockClear();
    act(() => input.blur());
    expect(leaveString).toHaveBeenCalledTimes(1);
  });
});
