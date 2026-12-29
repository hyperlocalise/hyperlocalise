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
import type { IntlShape, MessageDescriptor } from "react-intl";

import type {
  GalleryItem,
  GalleryKind,
  GallerySource,
} from "@/packages/screenshots/describing-screenshots/gallery";
import { mediaTime } from "@/lib/primitives/media/media-time";

import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

export const GALLERY_SOURCE_LABELS: Record<GallerySource, MessageDescriptor> = {
  upload: messages.sourceUpload,
  figma: messages.sourceFigma,
  storybook: messages.sourceStorybook,
  extension: messages.sourceExtension,
  api: messages.sourceApi,
  capture: messages.sourceCapture,
};

export const GALLERY_KIND_LABELS: Record<GalleryKind, MessageDescriptor> = {
  image: messages.kindImages,
  html: messages.kindHtml,
  video: messages.kindVideos,
};

/** Where an item came from and who added it, such as "Uploaded by Ada". */
export function galleryItemOrigin(item: GalleryItem, intl: IntlShape) {
  const { source, createdBy } = item.type === "screenshot" ? item.screenshot : item.capture.cover;
  if (source !== "upload") return intl.formatMessage(GALLERY_SOURCE_LABELS[source]);
  return createdBy?.name
    ? intl.formatMessage(messages.uploadedBy, { name: createdBy.name })
    : intl.formatMessage(messages.uploaded);
}

/** When the picture that shows was added. */
export function galleryItemDate(item: GalleryItem) {
  if (item.type === "screenshot") return item.screenshot.createdAt;
  const { latest, failure, createdAt } = item.capture.cover;
  return latest?.uploadedAt ?? failure?.attemptedAt ?? createdAt;
}

/** The one fact on the picture: a video's length, or how many sizes and themes there are. */
export function galleryItemBadge(item: GalleryItem, intl: IntlShape) {
  if (item.type === "screenshot") return null;
  const { cover, viewports, variants } = item.capture;
  if (cover.latest?.durationMs) return mediaTime(cover.latest.durationMs / 1000);
  const parts = [
    viewports.length > 1 ? intl.formatMessage(messages.sizes, { count: viewports.length }) : null,
    variants.length > 1 ? intl.formatMessage(messages.themes, { count: variants.length }) : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The picture of an item for its card. */
export function galleryItemPicture(item: GalleryItem) {
  if (item.type === "screenshot") {
    const { imageUrl, width, height } = item.screenshot;
    return { src: imageUrl, width, height };
  }
  const { latest } = item.capture.cover;
  return { src: latest?.thumbnailUrl ?? null, isVideo: item.kind === "video" };
}
