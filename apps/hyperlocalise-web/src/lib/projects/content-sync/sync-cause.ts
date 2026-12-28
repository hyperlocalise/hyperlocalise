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

/** Why a sync stopped, where the reason is short enough to stand in place of its status. */
export type SyncCause =
  | "sign_in_expired"
  | "could_not_connect"
  | "folder_not_found"
  | "branch_not_found"
  | "repository_not_found"
  | "file_not_found";

const CAUSES: Record<string, SyncCause> = {
  content_sync_service_needs_reconnect: "sign_in_expired",
  content_sync_connection_required: "could_not_connect",
  content_sync_service_not_connected: "could_not_connect",
  content_sync_service_unavailable: "could_not_connect",
  content_sync_folder_invalid: "folder_not_found",
  content_sync_branch_not_found: "branch_not_found",
  content_sync_repository_not_found: "repository_not_found",
  content_sync_file_not_found: "file_not_found",
};

/** The cause that an error code of a run stands for, or null when only its message explains it. */
export function syncCause(errorCode: string | null | undefined): SyncCause | null {
  return (errorCode && CAUSES[errorCode]) || null;
}
