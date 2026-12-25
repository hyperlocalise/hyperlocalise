"use client";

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
import type { ImageTextLayers } from "@/lib/projects/files/image-text-layers";

/** How the app reads and saves the text found in one image. */
export interface ImageTextRequests {
  /** Null when nobody has looked for text in the image yet. */
  load: (signal: AbortSignal) => Promise<ImageTextLayers | null>;
  extract: (signal: AbortSignal) => Promise<ImageTextLayers>;
  /** Rejects with `ImageTextConflictError` when someone else saved the text first. */
  save: (layers: ImageTextLayers, signal: AbortSignal) => Promise<ImageTextLayers>;
}

export class ImageTextConflictError extends Error {
  constructor() {
    super("The text of the image was changed by someone else");
    this.name = "ImageTextConflictError";
  }
}
