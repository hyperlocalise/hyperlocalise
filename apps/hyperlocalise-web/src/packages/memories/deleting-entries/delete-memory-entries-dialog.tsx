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
import type { ReactNode } from "react";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { TypographyP } from "@/components/ui/typography";
import type { MemoryEntry } from "@/packages/memories/describing-entries/memory-entry";

import { deleteMemoryEntriesDialogMessages as messages } from "./delete-memory-entries-dialog.messages";
import { MemoryEntryPair } from "./naming-entries/memory-entry-pair";

/** How many entries the dialog lists before it counts the rest. */
export const MEMORY_ENTRY_DELETE_PREVIEW_LIMIT = 3;

/** Why these entries: picked one by one, all that match the filters, or a clean up action. */
export type MemoryEntriesDeleteReason = "selected" | "matching" | "rejected" | "sameAsSource";

const BODY_MESSAGES = {
  selected: messages.confirmBulkDeleteBody,
  matching: messages.confirmBulkDeleteMatchingBody,
  rejected: messages.confirmCleanupRejectedBody,
  sameAsSource: messages.confirmCleanupSameAsSourceBody,
} satisfies Record<MemoryEntriesDeleteReason, unknown>;

/** The locales the filters allow, or those of the picked entries. */
function localesLabel(
  intl: IntlShape,
  entries: readonly MemoryEntry[],
  filters: { sourceLocale?: string; targetLocale?: string } | null,
): string {
  if (filters) {
    const { sourceLocale, targetLocale } = filters;
    if (sourceLocale && targetLocale) {
      return intl.formatMessage(messages.localePair, { sourceLocale, targetLocale });
    }
    if (sourceLocale) {
      return intl.formatMessage(messages.deleteScopeSourceLocale, { locale: sourceLocale });
    }
    return targetLocale
      ? intl.formatMessage(messages.deleteScopeTargetLocale, { locale: targetLocale })
      : intl.formatMessage(messages.deleteScopeAllLocales);
  }
  const pairs = new Set(
    entries.map(({ sourceLocale, targetLocale }) =>
      intl.formatMessage(messages.localePair, { sourceLocale, targetLocale }),
    ),
  );
  return pairs.size === 1
    ? [...pairs][0]!
    : intl.formatMessage(messages.deleteScopeManyPairs, { count: pairs.size });
}

/** Asks before it deletes many entries, and shows how far that is. */
export function DeleteMemoryEntriesDialog({
  open,
  reason,
  count,
  total,
  entries,
  filters = null,
  pending,
  progress,
  failure,
  onExport,
  onDelete,
  onClose,
}: {
  open: boolean;
  reason: MemoryEntriesDeleteReason;
  /** How many entries go. */
  count: number;
  /** Out of how many: those that match the filters, or the whole memory for a clean up. */
  total: number;
  /** The entries that go, or the first of them. */
  entries: readonly MemoryEntry[];
  /** What the entries have in common, when they were not picked one by one. */
  filters?: { sourceLocale?: string; targetLocale?: string } | null;
  pending: boolean;
  /** How many are gone, while they go in batches. It can stop between two. */
  progress: { completed: number; isStopping: boolean; onStop: () => void } | null;
  failure: ReactNode;
  /** Left out for people who can't export. */
  onExport?: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const isCleanup = reason === "rejected" || reason === "sameAsSource";
  // For a selection across pages, the first entries stand for the rest.
  const shown = entries.slice(0, MEMORY_ENTRY_DELETE_PREVIEW_LIMIT);
  const more = shown.length > 0 ? count - shown.length : 0;
  return (
    <DeleteDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title={<FormattedMessage {...messages.confirmBulkDeleteTitle} values={{ count }} />}
      description={<FormattedMessage {...BODY_MESSAGES[reason]} values={{ count }} />}
      warning={onExport ? <FormattedMessage {...messages.deleteExportHint} /> : undefined}
      confirmLabel={<FormattedMessage {...messages.confirmBulkDeleteAction} values={{ count }} />}
      confirmDisabled={count === 0}
      pending={pending}
      failure={failure}
      otherAction={
        onExport ? (
          <Button type="button" variant="outline" disabled={pending} onClick={onExport}>
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.exportSelected} />
          </Button>
        ) : null
      }
      onConfirm={onDelete}
    >
      <DeleteDialogAffected
        title={
          <FormattedMessage
            {...(isCleanup ? messages.deleteScopeWholeMemory : messages.deleteScope)}
            values={{ count, total, locales: localesLabel(intl, entries, filters) }}
          />
        }
        items={shown.map((entry) => ({ id: entry.id, name: <MemoryEntryPair entry={entry} /> }))}
        note={
          more > 0 ? (
            <FormattedMessage {...messages.deletePreviewMore} values={{ count: more }} />
          ) : null
        }
      />
      {progress ? (
        <Box display="grid" spacing="1u">
          <OperationProgress
            label={intl.formatMessage(messages.bulkDeletingLabel)}
            completed={progress.completed}
            total={count}
            onStop={progress.onStop}
            isStopping={progress.isStopping}
          />
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.bulkDeletingHint} />
          </TypographyP>
        </Box>
      ) : null}
    </DeleteDialog>
  );
}
