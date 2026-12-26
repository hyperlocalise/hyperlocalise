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
import {
  GLOSSARY_SYNC_FILTERS,
  PROJECT_SOURCE_FILTERS,
  readWorkspaceFilterParam,
  TMS_PROVIDER_KINDS,
} from "../../_components/workspace-filter-params";
import type { MemoryAddressFilters } from "../store/translation-memories-page-store";

/** The filters a link to the list can set. Unknown values count as "all". */
export function readMemoryAddressFilters(searchParams: URLSearchParams): MemoryAddressFilters {
  return {
    sourceFilter: readWorkspaceFilterParam(searchParams, "source", PROJECT_SOURCE_FILTERS),
    providerFilter: readWorkspaceFilterParam(searchParams, "provider", TMS_PROVIDER_KINDS),
    syncFilter: readWorkspaceFilterParam(searchParams, "sync", GLOSSARY_SYNC_FILTERS),
  };
}
