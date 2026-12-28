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
"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import type { SelectionResult } from "@/components/ui/selection-result";
import type { MemoryEntryReplaceRequest } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { MemoryReplaceRequest } from "@/packages/memories/replacing-text/memory-replace";
import { ReplaceInMemoryDialog } from "@/packages/memories/replacing-text/replace-in-memory-dialog";

import {
  parseTmEntryListSearchParams,
  tmEntryListStateToBulkFilters,
} from "../store/tm-entry-list-state";
import { replaceInTmEntries } from "./tm-find-replace";

/** Finds and replaces in a memory, among the entries the list is filtered to unless told otherwise. */
export function WorkspaceReplaceInMemoryDialog({
  organizationSlug,
  memoryId,
  localeCoverage,
  onChanged,
  onReplaced,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  /** Runs after a failure too, which can have changed some entries. */
  onChanged: () => unknown;
  /** What was changed, to show with the entries. */
  onReplaced: (result: SelectionResult) => void;
  onClose: () => void;
}) {
  const { client } = useGoSvcClient();
  const searchParams = useSearchParams();
  // The filters the list had when this opened. The locale has its own field.
  const [{ targetLocale: listLocale, ...listFilters }] = useState(() =>
    tmEntryListStateToBulkFilters(
      parseTmEntryListSearchParams(new URLSearchParams(searchParams.toString())),
    ),
  );

  const toApi = ({
    onlyFiltered,
    targetLocale,
    ...request
  }: MemoryReplaceRequest): MemoryEntryReplaceRequest => ({
    ...request,
    filters: { ...(onlyFiltered ? listFilters : {}), ...(targetLocale ? { targetLocale } : {}) },
  });

  return (
    <ReplaceInMemoryDialog
      localeCoverage={localeCoverage}
      listLocale={listLocale}
      isListFiltered={Object.keys(listFilters).length > 0}
      onFind={async (request) => {
        try {
          const body = await client.memory.entries.previewReplace(
            organizationSlug,
            memoryId,
            toApi(request),
          );
          return body.replacePreview;
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, ""), { cause: error });
        }
      }}
      onReplace={async ({ request, ...options }) => {
        try {
          return await replaceInTmEntries({
            client,
            organizationSlug,
            memoryId,
            request: toApi(request),
            ...options,
          });
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, ""), { cause: error });
        }
      }}
      onChanged={onChanged}
      onReplaced={onReplaced}
      onClose={onClose}
    />
  );
}
