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
import { describe, expect, it } from "vite-plus/test";

import { imageEditRequest } from "./content-editor-image-edit-drawing";

describe("imageEditRequest", () => {
  it("trims what the person wrote, and leaves out an empty erase instruction", () => {
    expect(imageEditRequest({ kind: "markup", strokes: [], instruction: " Make it red " })).toEqual(
      { kind: "markup", instruction: "Make it red" },
    );
    expect(imageEditRequest({ kind: "erase", strokes: [], instruction: "  " })).toEqual({
      kind: "erase",
    });
    expect(imageEditRequest({ kind: "removeBackground" })).toEqual({ kind: "removeBackground" });
  });

  it("counts the references of each note only when a note has some", () => {
    const pin = { x: 0.5, y: 0.5 };
    expect(imageEditRequest({ kind: "comment", pins: [{ ...pin, text: " Logo " }] })).toEqual({
      kind: "comment",
      notes: ["Logo"],
    });
    expect(
      imageEditRequest({
        kind: "comment",
        pins: [
          { ...pin, text: "Logo", references: [new Blob(["a"]), new Blob(["b"])] },
          { ...pin, text: "Sky" },
        ],
      }),
    ).toEqual({ kind: "comment", notes: ["Logo", "Sky"], noteReferences: [2, 0] });
  });
});
