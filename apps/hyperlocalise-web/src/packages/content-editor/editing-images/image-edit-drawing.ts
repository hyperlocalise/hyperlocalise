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
import type { ImageEditRequest } from "@/lib/projects/files/image-edit";

/** A point on the image, as shares of its width and height. */
export type ImageEditPoint = { x: number; y: number };

/** A brush stroke; `size` is its width as a share of the image's width. */
export type ImageEditStroke = { points: ImageEditPoint[]; size: number };

/** A note pinned to a point of the image, with images for the model to take from. */
export type ImageEditPin = ImageEditPoint & { text: string; references?: Blob[] };

/** What the editor drew, ready to send with the edit request. */
export type ImageEditDrawing =
  | { kind: "markup"; strokes: ImageEditStroke[]; instruction: string }
  | { kind: "comment"; pins: ImageEditPin[] }
  | { kind: "erase"; strokes: ImageEditStroke[]; instruction?: string }
  | { kind: "removeBackground" };

/** What the model is asked to do; the canvas draws the marks and the mask. */
export function imageEditRequest(drawing: ImageEditDrawing): ImageEditRequest {
  switch (drawing.kind) {
    case "markup":
      return { kind: "markup", instruction: drawing.instruction.trim() };
    case "comment": {
      const noteReferences = drawing.pins.map((pin) => pin.references?.length ?? 0);
      return {
        kind: "comment",
        notes: drawing.pins.map((pin) => pin.text.trim()),
        ...(noteReferences.some(Boolean) ? { noteReferences } : {}),
      };
    }
    case "erase":
      return {
        kind: "erase",
        ...(drawing.instruction?.trim() ? { instruction: drawing.instruction.trim() } : {}),
      };
    case "removeBackground":
      return { kind: "removeBackground" };
  }
}

/** What the app gets to run one edit. */
export type ContentEditorImageEditInput = {
  request: ImageEditRequest;
  image: Blob;
  mask: Blob | null;
  references: Blob[];
  force?: boolean;
  /** The image the person drew on, so an edit never replaces one they have not seen. */
  baseFileId?: string;
  signal?: AbortSignal;
};
