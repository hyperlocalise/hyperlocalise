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
import type { StorageProvider } from "@/packages/workspace/connecting-storage/destination-form";

/** The shared S3 destinations. `destination` opens one, `add` opens the form for a provider. */
export function storageSettingsPath(
  organizationSlug: string,
  options: { destination?: string; add?: StorageProvider } = {},
): string {
  const params = new URLSearchParams();
  if (options.destination) params.set("destination", options.destination);
  if (options.add) params.set("add", options.add);
  const query = params.toString();
  return `/org/${organizationSlug}/settings/integrations/storage${query ? `?${query}` : ""}`;
}

export function cdnDestinationsQueryKey(organizationSlug: string) {
  return ["cdn-destinations", organizationSlug];
}
