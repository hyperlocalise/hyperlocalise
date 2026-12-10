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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  contentEditorDropPlaceFromModel,
  formatContentEditorDropPlace,
  type ContentEditorDropPlace,
} from "./content-editor-workspace-drop-place";
import {
  createDefaultContentEditorLayout,
  type ContentEditorLayoutModel,
} from "./views/content-editor-workspace-layout-model";

const intl = createIntl({ locale: "en", messages: {} });
const caption = (place: ContentEditorDropPlace | null) =>
  place ? formatContentEditorDropPlace(intl, place) : null;

function withRight(model: ContentEditorLayoutModel, patch: Record<string, unknown>) {
  const copy: ContentEditorLayoutModel = JSON.parse(JSON.stringify(model));
  if (copy.root.type === "split") {
    copy.root.children = copy.root.children.map((child) =>
      child.id === "right" ? { ...child, ...patch } : child,
    );
  }
  return copy;
}

describe("content editor drop places", () => {
  const model = createDefaultContentEditorLayout("strings");

  it("names splits by the panel the area shows", () => {
    expect(
      caption(contentEditorDropPlaceFromModel(model, { tabsetId: "center", region: "bottom" })),
    ).toBe("Below Grid");
    expect(
      caption(contentEditorDropPlaceFromModel(model, { tabsetId: "center", region: "top" })),
    ).toBe("Above Grid");
    expect(
      caption(contentEditorDropPlaceFromModel(model, { tabsetId: "center", region: "right" })),
    ).toBe("Next to Grid, on the right");
    expect(
      caption(contentEditorDropPlaceFromModel(model, { tabsetId: "right", region: "left" })),
    ).toMatch(/^Next to .+, on the left$/);
  });

  it("adds as a tab in the area's shown panel", () => {
    const place = contentEditorDropPlaceFromModel(model, { tabsetId: "right", region: "center" });
    expect(place).toEqual({ kind: "tab", panel: "tm" });
    expect(caption(place)).toMatch(/^Add as a tab in /);
  });

  it("drops into a rail when the target is its icons", () => {
    expect(caption(contentEditorDropPlaceFromModel(model, { tabsetId: "right", index: 2 }))).toBe(
      "Into the right rail",
    );
    // In a right-to-left layout the sidebar after the centre is on the left.
    expect(
      caption(
        contentEditorDropPlaceFromModel(model, { tabsetId: "right", index: 0 }, { isRtl: true }),
      ),
    ).toBe("Into the left rail");
    const collapsed = withRight(model, { collapsed: true });
    expect(
      caption(contentEditorDropPlaceFromModel(collapsed, { tabsetId: "right", region: "center" })),
    ).toBe("Into the right rail");
  });

  it("names the editor's edges", () => {
    expect(caption(contentEditorDropPlaceFromModel(model, { edge: "right" }))).toBe(
      "Along the right of the editor",
    );
    expect(caption(contentEditorDropPlaceFromModel(model, { edge: "bottom" }))).toBe(
      "Along the bottom of the editor",
    );
    expect(caption(contentEditorDropPlaceFromModel(model, { edge: "left" }))).toBe(
      "Along the left of the editor",
    );
    expect(caption(contentEditorDropPlaceFromModel(model, { edge: "top" }))).toBe(
      "Along the top of the editor",
    );
  });

  it("knows nothing about tabsets the model doesn't have", () => {
    expect(contentEditorDropPlaceFromModel(model, { tabsetId: "gone", region: "top" })).toBeNull();
  });
});
