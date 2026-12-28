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
import type { HlEntriesPayload } from "@/lib/projects/files/hl-entries";

/** What `hl entries` prints for a PDF without text of its own (`ErrPDFNoTextLayer`). */
const NO_TEXT_LAYER_MESSAGE = "pdf has no readable text layer";

export function isScannedPdfCliOutput(output: string | null | undefined): boolean {
  return Boolean(output?.includes(NO_TEXT_LAYER_MESSAGE));
}

/**
 * The text blocks of each page under the keys `hl entries` gives the blocks of a PDF with text.
 * go-svc numbers them the same way (`PDFScanEntries`).
 */
export function scannedPdfEntries(pages: readonly (readonly string[])[]): HlEntriesPayload {
  let position = 0;
  return Object.fromEntries(
    pages.flatMap((blocks, page) =>
      blocks.map((text, block) => {
        position += 1;
        return [
          `page-${page + 1}#${block + 1}`,
          { text, context: `Page ${page + 1}, block ${block + 1}`, position },
        ] as const;
      }),
    ),
  );
}
