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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";

/** Reads a live TMS list. A workspace with no TMS connected has an empty one. */
export async function loadTmsLiveList<TItem>(
  load: () => Promise<TItem[]>,
  fallbackMessage: string,
): Promise<TItem[]> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof GoSvcClientError && error.code === "tms_not_connected") {
      return [];
    }
    // An internal error's message says nothing about the list.
    const message =
      error instanceof GoSvcClientError && error.code === "internal_error"
        ? fallbackMessage
        : goSvcErrorMessage(error, fallbackMessage);
    throw new Error(message, { cause: error });
  }
}
