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
import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

import { entriesFromHlOutput, type HlEntriesPayload } from "./hl-entries";

/**
 * The strings ingest stores for a file, from what `hl entries` read of it. The CLI applies the
 * file's import settings itself (`--import-settings`), so JSON, HTML and Excel entries arrive
 * keyed and filtered as stored. Ingest and anything that must predict it (a translation sent as
 * another project's source) both go through here.
 */
export async function applyIngestKeyLayout(
  extractedEntries: HlEntriesPayload,
): Promise<ProjectSourceStringEntry[]> {
  return entriesFromHlOutput(extractedEntries, true);
}
