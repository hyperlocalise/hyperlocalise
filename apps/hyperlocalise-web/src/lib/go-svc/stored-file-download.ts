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
import type { GoSvcClient } from "./go-svc-client";

/** Downloads a stored file that the signed-in person may see. */
export async function fetchStoredFile(
  client: Pick<GoSvcClient, "storedFile">,
  organizationSlug: string,
  fileId: string,
): Promise<Blob> {
  const link = await client.storedFile.memberDownloadUrl(organizationSlug, fileId);
  const response = await fetch(link.url);
  if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
  return await response.blob();
}
