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

import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AddMemoryEntryDialog } from "@/packages/memories/editing-entries/add-memory-entry-dialog";
import { addMemoryEntryDialogMessages as messages } from "@/packages/memories/editing-entries/add-memory-entry-dialog.messages";
import type { NewMemoryEntry } from "@/packages/memories/editing-entries/memory-entry-details";

import { useTranslationMemoryDetailStore } from "../store/translation-memory-detail-store-context";

/** Saves a new entry of a memory. */
export const WorkspaceAddMemoryEntryDialog = observer(function WorkspaceAddMemoryEntryDialog({
  organizationSlug,
  memoryId,
  localeCoverage,
  canReview,
  onAdded,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  /** Whether the entry can be saved as approved. */
  canReview: boolean;
  onAdded: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const store = useTranslationMemoryDetailStore();
  const { client } = useGoSvcClient();

  const add = async ({ key, ...entry }: NewMemoryEntry) => {
    try {
      await client.memory.entries.create(organizationSlug, memoryId, {
        ...entry,
        matchScore: 100,
        ...(key ? { key } : {}),
      });
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveEntryFailed)), {
        cause: error,
      });
    }
    // The dialog closes now, while the list loads again.
    void onAdded();
  };

  return (
    <AddMemoryEntryDialog
      open={store.dialog === "add-entry"}
      entry={store.entryForm}
      onEntryChange={(patch) => store.patchEntryForm(patch)}
      sourceLocaleOrigin={store.sourceLocaleOrigin}
      localeCoverage={localeCoverage}
      canReview={canReview}
      onAdd={add}
      onClose={() => store.closeDialog("add-entry")}
    />
  );
});
