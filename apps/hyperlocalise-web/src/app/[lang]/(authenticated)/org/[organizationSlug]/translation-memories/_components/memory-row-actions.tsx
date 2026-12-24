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
import {
  ArrowSquareOutIcon,
  ClockIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FolderOpenIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { MemoryListRow } from "./memory-list";
import { buildMemoryDialogHref } from "./memory-page-dialog-url";
import { memoryRowActionsMessages as messages } from "./memory-row-actions.messages";

export type MemoryRowActionHandlers = {
  onRename: (memory: MemoryListRow) => void;
  onDelete: (memory: MemoryListRow) => void;
};

/** What a person can do with a memory in the library. Go-svc decides through its capabilities. */
export function MemoryRowActions({
  organizationSlug,
  memory,
  onRename,
  onDelete,
}: { organizationSlug: string; memory: MemoryListRow } & MemoryRowActionHandlers) {
  const intl = useIntl();
  const isLive = isLiveProviderMemoryId(memory.id);
  // A memory read live from a TMS opens there, like its name in the table.
  if (isLive && !memory.externalUrl) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="quiet"
            aria-label={intl.formatMessage(messages.trigger, { memoryName: memory.name })}
          />
        }
      >
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {isLive ? (
          <DropdownMenuItem
            render={<a href={memory.externalUrl ?? undefined} target="_blank" rel="noreferrer" />}
          >
            <ArrowSquareOutIcon />
            <FormattedMessage {...messages.open} />
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem
              render={
                <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memory.id}`} />
              }
            >
              <FolderOpenIcon />
              <FormattedMessage {...messages.open} />
            </DropdownMenuItem>
            {memory.capabilities?.edit.allowed ? (
              <DropdownMenuItem onClick={() => onRename(memory)}>
                <PencilSimpleIcon />
                <FormattedMessage {...messages.rename} />
              </DropdownMenuItem>
            ) : null}
            {memory.capabilities?.export.allowed ? (
              <DropdownMenuItem
                render={
                  <OrgNavLink href={buildMemoryDialogHref(organizationSlug, memory.id, "export")} />
                }
              >
                <DownloadSimpleIcon />
                <FormattedMessage {...messages.export} />
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              render={
                <OrgNavLink
                  href={buildMemoryDialogHref(organizationSlug, memory.id, "import-history")}
                />
              }
            >
              <ClockIcon />
              <FormattedMessage {...messages.importHistory} />
            </DropdownMenuItem>
            {memory.capabilities?.delete.allowed ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => onDelete(memory)}>
                  <TrashIcon />
                  <FormattedMessage {...messages.delete} />
                </DropdownMenuItem>
              </>
            ) : null}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
