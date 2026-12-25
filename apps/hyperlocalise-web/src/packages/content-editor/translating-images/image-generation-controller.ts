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
import {
  ContentEditorStaleFileError,
  storedFileIdFromAssetSrc,
} from "@/packages/content-editor/working-together/file-save";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { ImageEditRequest } from "@/lib/projects/files/image-edit";

import {
  imageEditRequest,
  type ImageEditDrawing,
} from "@/packages/content-editor/editing-images/image-edit-drawing";
import type { ContentEditorImageGenerationStore } from "./image-generation-store";

/** Asks for a new image for one locale. */
export type ContentEditorRegenerateImage = (
  segment: ContentEditorSegment,
  locale: string,
  options?: { force?: boolean; signal?: AbortSignal },
) => Promise<void>;

export type ContentEditorPreparedImageEdit = {
  image: Blob;
  mask: Blob | null;
  references: Blob[];
};

/** Asks for a targeted edit of one locale's image. */
export type ContentEditorEditImage = (
  segment: ContentEditorSegment,
  locale: string,
  input: ContentEditorPreparedImageEdit & {
    request: ImageEditRequest;
    force?: boolean;
    /** The image the person drew on, so an edit never replaces one they have not seen. */
    baseFileId?: string;
    signal?: AbortSignal;
  },
) => Promise<void>;

export type ContentEditorImageEditPorts = {
  loadImage: (src: string, signal: AbortSignal) => Promise<Blob>;
  /** Sizes the image for the model and draws the mask from what the person drew. */
  prepareEdit: (image: Blob, drawing: ImageEditDrawing) => Promise<ContentEditorPreparedImageEdit>;
  editImage: ContentEditorEditImage;
};

/**
 * Runs the image generations and edits of the multilingual gallery, one at a time per segment and
 * locale. Lives on the workspace, so requests keep going while the gallery is off screen.
 */
export class ContentEditorImageGenerationController {
  private readonly requests = new Set<AbortController>();

  constructor(
    private readonly store: ContentEditorImageGenerationStore,
    /** Whether a request was refused because the workspace has no AI credit left. */
    private readonly isAiCreditExhausted: (error: unknown) => boolean,
  ) {}

  generate(
    segment: ContentEditorSegment,
    locale: string,
    regenerateImage: ContentEditorRegenerateImage,
    options?: { force?: boolean },
  ) {
    return this.run(segment, locale, (signal) =>
      regenerateImage(segment, locale, { ...options, signal }),
    );
  }

  /** Loads the locale's current image, prepares it with the drawing, and sends both. */
  edit(
    segment: ContentEditorSegment,
    locale: string,
    { imageSrc, drawing, force }: { imageSrc: string; drawing: ImageEditDrawing; force?: boolean },
    { loadImage, prepareEdit, editImage }: ContentEditorImageEditPorts,
  ) {
    return this.run(segment, locale, async (signal) => {
      const { image, mask, references } = await prepareEdit(
        await loadImage(imageSrc, signal),
        drawing,
      );
      signal.throwIfAborted();
      await editImage(segment, locale, {
        request: imageEditRequest(drawing),
        image,
        mask,
        references,
        force,
        baseFileId: storedFileIdFromAssetSrc(imageSrc),
        signal,
      });
    });
  }

  /** Aborts every request and drops all progress, including failures. */
  cancelAll() {
    for (const request of this.requests) {
      request.abort();
    }
    this.requests.clear();
    this.store.clear();
  }

  /** Aborts rather than orphans requests, so returning to the file cannot start a second one. */
  invalidateFileScope() {
    this.cancelAll();
  }

  dispose() {
    this.cancelAll();
  }

  private async run(
    segment: ContentEditorSegment,
    locale: string,
    work: (signal: AbortSignal) => Promise<void>,
  ) {
    const generation = this.store.start(segment.id, locale);
    if (!generation) {
      return;
    }
    const request = new AbortController();
    this.requests.add(request);
    try {
      await work(request.signal);
      this.store.finish(generation);
    } catch (error) {
      this.store.fail(generation, {
        aiCreditExhausted: this.isAiCreditExhausted(error),
        imageChanged: error instanceof ContentEditorStaleFileError,
      });
    } finally {
      this.requests.delete(request);
    }
  }
}
