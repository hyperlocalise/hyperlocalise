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
import { CloudArrowUpIcon, CloudSlashIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ownText } from "@/lib/harmonia/replica";
import { cn } from "@/lib/primitives/cn";

import { rejectionMessage } from "../project-file/live-sync/content-editor-rejection-message";
import { useContentEditorWorkspace } from "../workspace/content-editor-workspace-context";
import { contentEditorSyncStatusMessages as messages } from "./content-editor-sync-status.messages";
import { useCopyText } from "./use-copy-text";

/** An edit is normally confirmed well within this, and then says nothing. */
export const UNSYNCED_NOTICE_DELAY_MS = 1_000;

/**
 * Says in the editor's header when edits have not reached the server: that they wait, that the
 * connection is down, or that the server refused them. Shows nothing while all is well.
 */
export const ContentEditorSyncStatus = observer(function ContentEditorSyncStatus() {
  // Calls store methods: the React Compiler would cache their answers.
  "use no memo";
  const intl = useIntl();
  const copyText = useCopyText();
  const { edits } = useContentEditorWorkspace();
  const unsynced = edits?.unsyncedCount ?? 0;
  const refused = edits?.refused ?? [];
  const isOffline = edits?.isOffline ?? false;

  const isWaiting = unsynced > 0;
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setIsSlow(true), UNSYNCED_NOTICE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isWaiting]);

  let label = "";
  if (isOffline) {
    label = isWaiting
      ? intl.formatMessage(messages.offlineUnsynced, { count: unsynced })
      : intl.formatMessage(messages.offline);
  } else if (refused.length > 0) {
    label = intl.formatMessage(messages.notSaved, { count: refused.length });
  } else if (isWaiting && isSlow) {
    label = intl.formatMessage(messages.unsynced, { count: unsynced });
  }
  const Icon = isOffline
    ? CloudSlashIcon
    : refused.length > 0
      ? WarningCircleIcon
      : CloudArrowUpIcon;

  return (
    <div data-testid="content-editor-sync-status">
      {/* Always there, so that a change in it is read out. */}
      <span role="status" className="sr-only">
        {label}
      </span>
      {label ? (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(
                  "shrink-0",
                  isOffline || refused.length > 0 ? "text-warning" : "text-muted-foreground",
                )}
              />
            }
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80">
            {isOffline || isWaiting ? (
              <p className="text-pretty text-muted-foreground">
                {intl.formatMessage(isOffline ? messages.offlineDetail : messages.unsyncedDetail)}
              </p>
            ) : null}
            {refused.length > 0 ? (
              <div className="flex flex-col gap-2">
                <PopoverTitle>{intl.formatMessage(messages.notSavedTitle)}</PopoverTitle>
                <ul className="flex max-h-72 flex-col gap-3 overflow-y-auto">
                  {refused.map((edit) => {
                    const { mutationId } = edit.mutation;
                    const text = ownText(edit) ?? "";
                    return (
                      <li key={mutationId} className="flex flex-col gap-1">
                        <p dir="auto" className="line-clamp-4 break-words whitespace-pre-wrap">
                          {text}
                        </p>
                        <p className="text-xs text-pretty text-muted-foreground">
                          {rejectionMessage(intl, edit.rejection)}
                        </p>
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => void copyText(text)}
                          >
                            {intl.formatMessage(messages.copy)}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => edits?.dismiss([mutationId])}
                          >
                            {intl.formatMessage(messages.dismiss)}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
});
