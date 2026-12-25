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
import { defineMessages } from "react-intl";

export const addingImagesMessages = defineMessages({
  imagePrompt: {
    defaultMessage: "Enter image URL",
    id: "nU96BLMwJI",
    description: "Label for the image URL field in the insert-image dialog",
  },
  imageSourceDialogTitle: {
    defaultMessage: "Insert image",
    id: "YhyWgKMwTp",
    description: "Title of the dialog for choosing how to insert an image",
  },
  imageSourceUpload: {
    defaultMessage: "Upload image",
    id: "BWdxr7XQ2f",
    description: "Dialog action to upload an image file",
  },
  imageSourceEnterUrl: {
    defaultMessage: "Enter URL",
    id: "3poXpaPEFu",
    description: "Dialog action to switch to entering an image URL",
  },
  imageSourceUrlPlaceholder: {
    defaultMessage: "https://",
    id: "CGcIng445f",
    description: "Placeholder shown in the image URL input",
  },
  imageSourceInsert: {
    defaultMessage: "Insert",
    id: "Qnl5usEJ9F",
    description: "Confirm button to insert an image from a URL",
  },
  imageSourceCancel: {
    defaultMessage: "Cancel",
    id: "ze9bxcwl8T",
    description: "Cancel button on the insert-image dialog",
  },
  imageUnsupportedType: {
    defaultMessage: "Only PNG, JPEG, and WebP images are supported.",
    id: "wem2T5DJ9n",
    description: "Toast when an unsupported image type is uploaded",
  },
  imageTooLarge: {
    defaultMessage: "Image must be 10 MB or smaller.",
    id: "f3IEqEzc4J",
    description: "Toast when an uploaded image exceeds the size limit",
  },
  imageUploadFailed: {
    defaultMessage: "Couldn't upload {filename}",
    id: "oizd+BhCXo",
    description: "Toast when image upload to storage fails",
  },
  imageUploading: {
    defaultMessage: "Uploading image…",
    id: "TtLubrrGZM",
    description: "Status shown over the editor while an image upload is in progress",
  },
});
