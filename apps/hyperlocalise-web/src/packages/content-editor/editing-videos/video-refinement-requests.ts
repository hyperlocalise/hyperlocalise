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
import type { SavedVideoRefinements } from "@/lib/projects/files/video-refinements";

/** How the app keeps what people want from the translation of one video into one language. */
export interface VideoRefinementRequests {
  load: (signal: AbortSignal) => Promise<SavedVideoRefinements>;
  /** Rejects with `VideoRefinementsConflictError` when someone else saved first. */
  save: (saved: SavedVideoRefinements) => Promise<SavedVideoRefinements>;
}

export class VideoRefinementsConflictError extends Error {
  constructor() {
    super("The refinements of the video were changed by someone else");
    this.name = "VideoRefinementsConflictError";
  }
}
