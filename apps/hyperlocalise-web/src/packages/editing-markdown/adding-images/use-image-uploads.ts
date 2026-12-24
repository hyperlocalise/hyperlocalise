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
import { useCallback, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";

import type { MarkdownImages } from "../markdown-editor.types";
import { addingImagesMessages } from "./adding-images.messages";
import {
  collectImageFilesFromDataTransfer,
  createMarkdownEditorMappedPosTracker,
  insertMarkdownEditorImage,
  uploadMarkdownEditorImage,
} from "./image-upload";

/** Uploads images that someone picks, pastes or drops, one group at a time. */
export function useImageUploads(images: MarkdownImages | null) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { show: showFailure, clear: clearFailure } = failure;
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const [isUploading, setIsUploading] = useState(false);
  const isUploadingRef = useRef(false);

  const uploadImageFiles = useCallback(
    async (editorInstance: Editor, files: File[], options?: { pos?: number }) => {
      const currentImages = imagesRef.current;
      if (!currentImages || files.length === 0 || isUploadingRef.current) {
        return false;
      }
      isUploadingRef.current = true;
      clearFailure();
      setIsUploading(true);
      const insertPosTracker = createMarkdownEditorMappedPosTracker(
        editorInstance,
        options?.pos ?? editorInstance.state.selection.from,
      );
      try {
        for (const file of files) {
          try {
            const uploaded = await uploadMarkdownEditorImage(file, currentImages);
            const alt = file.name.replace(/\.[^.]+$/, "");
            const nextPos = insertMarkdownEditorImage(editorInstance, {
              src: uploaded.url,
              alt: alt || undefined,
              pos: insertPosTracker.getPos(),
            });
            if (typeof nextPos === "number") {
              insertPosTracker.setPos(nextPos);
            }
          } catch (error) {
            const code = error instanceof Error ? error.message : "image_upload_failed";
            const reason =
              code === "unsupported_image_type"
                ? intl.formatMessage(addingImagesMessages.imageUnsupportedType)
                : code === "image_too_large"
                  ? intl.formatMessage(addingImagesMessages.imageTooLarge)
                  : undefined;
            showFailure(
              intl.formatMessage(addingImagesMessages.imageUploadFailed, { filename: file.name }),
              reason,
            );
          }
        }
        return true;
      } finally {
        insertPosTracker.stop();
        isUploadingRef.current = false;
        setIsUploading(false);
      }
    },
    [clearFailure, intl, showFailure],
  );

  /** Takes the images from a paste or a drop. Returns false to let the editor handle it. */
  const takeImages = useCallback(
    (
      editor: Editor | null,
      event: ClipboardEvent | DragEvent,
      dataTransfer: DataTransfer | null,
      pos?: number,
    ) => {
      const files = collectImageFilesFromDataTransfer(dataTransfer);
      if (files.length === 0 || !imagesRef.current) {
        return false;
      }
      event.preventDefault();
      if (editor) {
        void uploadImageFiles(editor, files, { pos });
      }
      return true;
    },
    [uploadImageFiles],
  );

  return { failure: failure.notice, isUploading, takeImages, uploadImageFiles };
}
