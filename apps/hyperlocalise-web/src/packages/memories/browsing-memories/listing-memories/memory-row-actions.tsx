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
  DownloadSimpleIcon,
  FolderOpenIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { RowMenuLinkItems } from "@/components/ui/row-menu";

import { providerLabel, type MemoryListLinks, type MemoryListRow } from "../memory-list";
import { memoryRowActionsMessages as messages } from "./memory-row-actions.messages";

export type MemoryRowActionHandlers = {
  onRename: (memory: MemoryListRow) => void;
  onDelete: (memory: MemoryListRow) => void;
};

/**
 * What a person can do with a memory in the library, for its `RowMenu`. Go-svc decides through its
 * capabilities.
 */
export function MemoryRowMenuItems({
  links,
  memory,
  onRename,
  onDelete,
}: { links: MemoryListLinks; memory: MemoryListRow } & MemoryRowActionHandlers) {
  const { isLive } = memory;

  return (
    <>
      <RowMenuLinkItems link={links.memory({ memoryId: memory.id })} icon={<FolderOpenIcon />}>
        <FormattedMessage {...messages.open} />
      </RowMenuLinkItems>
      {memory.externalUrl ? (
        <DropdownMenuItem render={<a href={memory.externalUrl} target="_blank" rel="noreferrer" />}>
          <ArrowSquareOutIcon />
          <FormattedMessage
            {...messages.openInTms}
            values={{ provider: providerLabel(memory.externalProviderKind ?? "") }}
          />
        </DropdownMenuItem>
      ) : null}
      {isLive ? null : (
        <>
          <DropdownMenuSeparator />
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
    </>
  );
}
