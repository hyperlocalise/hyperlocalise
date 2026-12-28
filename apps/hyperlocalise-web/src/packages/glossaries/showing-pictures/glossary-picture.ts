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

/** What a picture of a concept may be. go-svc keeps the same limits (internal/glossarypicture). */
export const GLOSSARY_PICTURE_ACCEPT = "image/png,image/jpeg,image/webp";
export const GLOSSARY_PICTURE_MAX_BYTES = 5 * 1024 * 1024;

const STORED_PICTURE_ID = /^file_[A-Za-z0-9-]+$/;

/**
 * The stored picture a concept's `figure` names, or null when it is empty or names something on
 * another site. Never load such an address on its own: it would tell that site who works on what.
 */
export function storedGlossaryPictureId(figure: string | null | undefined): string | null {
  return figure && STORED_PICTURE_ID.test(figure) ? figure : null;
}

/** Where the app serves a stored picture to people who may see the glossary's terms. */
export function glossaryPictureUrl(organizationSlug: string, fileId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/files/${encodeURIComponent(fileId)}`;
}
