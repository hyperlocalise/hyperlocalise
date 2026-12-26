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
    defaultMessage: "Drop an image to upload",
    id: "lLz8tKjJnv",
    description: "Title of the upload area in the insert-image dialog",
  },
  imageSourceDescription: {
    defaultMessage: "Upload an image, or link to one that is already online.",
    id: "y9MruKxfTn",
    description: "Read out by screen readers when the insert-image dialog opens",
  },
  imageSourceHint: {
    defaultMessage: "PNG, JPEG or WebP, up to 10 MB.",
    id: "DkGxGVJgD8",
    description: "Which image files can be uploaded, in the insert-image dialog",
  },
  imageSourceOrLink: {
    defaultMessage: "Or link to one",
    id: "L5ySdYkQmA",
    description: "Label of the image address in the insert-image dialog, below the upload area",
  },
  imageLink: {
    defaultMessage: "Link",
    id: "AQa0L4KI1u",
    description:
      "Label of the image address in the insert-image dialog, where no upload is possible",
  },
  imageLinkInvalid: {
    defaultMessage: "Enter a link to an image that starts with https://.",
    id: "yNMJWeC75Q",
    description: "Error in the insert-image dialog when the image address is missing or wrong",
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
  addImage: {
    defaultMessage: "Add image",
    id: "VpiMg7EVn1",
    description: "Tooltip and accessible label of the button that adds an image to a comment",
  },
  openImage: {
    defaultMessage: "Open image",
    id: "TYWNY9WIBi",
    description: "Accessible label of an image in a text, which opens at full size",
  },
  openNamedImage: {
    defaultMessage: "Open image: {name}",
    id: "g0s8Q53/nO",
    description: "Accessible label of an image in a text, with its name, which opens at full size",
  },
  image: {
    defaultMessage: "Image",
    id: "yG9sZ7E/58",
    description: "Title over an image without a name, shown at full size",
  },
  imageUploading: {
    defaultMessage: "Uploading image…",
    id: "TtLubrrGZM",
    description: "Status shown over the editor while an image upload is in progress",
  },
});
