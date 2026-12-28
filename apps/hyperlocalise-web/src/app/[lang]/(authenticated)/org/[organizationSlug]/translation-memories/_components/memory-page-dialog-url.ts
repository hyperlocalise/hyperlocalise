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
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent } from "react";

const OPEN_PARAM = "open";

/** The dialogs of a memory's page that a link from elsewhere can open. */
export type MemoryPageDialog = "export" | "import-history";

/** A link to a memory's page that opens one of its dialogs. */
export function buildMemoryDialogHref(
  organizationSlug: string,
  memoryId: string,
  dialog: MemoryPageDialog,
) {
  return `/org/${organizationSlug}/translation-memories/${memoryId}?${OPEN_PARAM}=${dialog}`;
}

/** Opens the dialog the address asks for. `ready` is false while the page cannot open it yet. */
export function useOpenMemoryDialogFromUrl(
  openDialog: (dialog: MemoryPageDialog) => void,
  { ready }: { ready: boolean },
) {
  const requested = useSearchParams()?.get(OPEN_PARAM);
  const open = useEffectEvent(openDialog);

  useEffect(() => {
    if (!requested || !ready) return;
    // Taken out of the address, so a reload or Back does not open the dialog again.
    const url = new URL(window.location.href);
    url.searchParams.delete(OPEN_PARAM);
    window.history.replaceState(null, "", url.toString());
    if (requested === "export" || requested === "import-history") open(requested);
  }, [requested, ready]);
}
