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

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { providerLabel, type MemoryListLinks, type MemoryListRow } from "../memory-list";
import { memoryRowActionsMessages as messages } from "./memory-row-actions.messages";

export type MemoryRowActionHandlers = {
  onRename: (memory: MemoryListRow) => void;
  onDelete: (memory: MemoryListRow) => void;
};

/** What a person can do with a memory in the library. Go-svc decides through its capabilities. */
export function MemoryRowActions({
  links,
  memory,
  onRename,
  onDelete,
}: { links: MemoryListLinks; memory: MemoryListRow } & MemoryRowActionHandlers) {
  const intl = useIntl();
  const { isLive } = memory;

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
        <DropdownMenuItem render={links.memory({ memoryId: memory.id })}>
          <FolderOpenIcon />
          <FormattedMessage {...messages.open} />
        </DropdownMenuItem>
        {memory.externalUrl ? (
          <DropdownMenuItem
            render={<a href={memory.externalUrl} target="_blank" rel="noreferrer" />}
          >
            <ArrowSquareOutIcon />
            <FormattedMessage
              {...messages.openInTms}
              values={{ provider: providerLabel(memory.externalProviderKind ?? "") }}
            />
          </DropdownMenuItem>
        ) : null}
        {isLive ? null : (
          <>
            {memory.capabilities?.edit.allowed ? (
              <DropdownMenuItem onClick={() => onRename(memory)}>
                <PencilSimpleIcon />
                <FormattedMessage {...messages.rename} />
              </DropdownMenuItem>
            ) : null}
            {memory.capabilities?.export.allowed ? (
              <DropdownMenuItem render={links.exportMemory(memory.id)}>
                <DownloadSimpleIcon />
                <FormattedMessage {...messages.export} />
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem render={links.importHistory(memory.id)}>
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
