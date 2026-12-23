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
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { List, ListItem } from "@/components/ui/list";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { editText } from "@/lib/harmonia/replica";
import { cn } from "@/lib/primitives/cn";

import { rejectionMessage } from "../project-file/live-sync/content-editor-rejection-message";
import type { ContentEditorEditsStore } from "../project-file/live-sync/content-editor-edits-store";
import { useContentEditorUnsentEdits } from "../project-file/live-sync/use-content-editor-unsent-edits";
import { useContentEditorWorkspace } from "../workspace/content-editor-workspace-context";
import { contentEditorSyncStatusMessages as messages } from "./content-editor-sync-status.messages";

/** An edit is normally confirmed well within this, and then says nothing. */
export const UNSYNCED_NOTICE_DELAY_MS = 1_000;

/**
 * Says in the editor's header when edits have not reached the server: that they wait, that the
 * connection is down, or that the server refused them. Shows nothing while all is well.
 */
export const ContentEditorSyncStatus = observer(function ContentEditorSyncStatus() {
  const unsentEdits = useContentEditorUnsentEdits();
  const edits = useContentEditorWorkspace().edits ?? unsentEdits;
  return edits ? <EditsStatus edits={edits} /> : null;
});

const EditsStatus = observer(function EditsStatus({ edits }: { edits: ContentEditorEditsStore }) {
  // Calls store methods: the React Compiler would cache their answers.
  "use no memo";
  const intl = useIntl();
  const unsynced = edits.unsyncedCount;
  // Text that no input may hold any more: refused by the server, or typed in a deleted string.
  const kept = [
    ...edits.refused.map((edit) => ({
      id: edit.mutation.mutationId,
      text: editText(edit) ?? "",
      reason: edit.isUnsent
        ? intl.formatMessage(messages.unsent)
        : rejectionMessage(intl, edit.rejection),
      dismiss: () => edits.discard(edit),
    })),
    ...edits.conflicts.deletedWithText.map(({ notice, text }) => ({
      id: `${notice.segmentId}:${notice.targetLocale}`,
      text,
      reason: intl.formatMessage(messages.deleted),
      dismiss: () => edits.conflicts.dismissDeleted(notice),
    })),
  ];
  const isOffline = edits.isOffline;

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
  } else if (kept.length > 0) {
    label = intl.formatMessage(messages.notSaved, { count: kept.length });
  } else if (isWaiting && isSlow) {
    label = intl.formatMessage(messages.unsynced, { count: unsynced });
  }
  const Icon = isOffline ? CloudSlashIcon : kept.length > 0 ? WarningCircleIcon : CloudArrowUpIcon;

  return (
    <Box data-testid="content-editor-sync-status">
      {/* Always there, so that a change in it is read out. */}
      <VisuallyHidden role="status">{label}</VisuallyHidden>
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
                  isOffline || kept.length > 0 ? "text-warning" : "text-muted-foreground",
                )}
              />
            }
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80">
            {isOffline || isWaiting ? (
              <Text wrapStyle="pretty" tone="subtle" size="inherit">
                {intl.formatMessage(isOffline ? messages.offlineDetail : messages.unsyncedDetail)}
              </Text>
            ) : null}
            {kept.length > 0 ? (
              <Rows spacing="1u">
                <PopoverTitle>{intl.formatMessage(messages.notSavedTitle)}</PopoverTitle>
                <List spacing="1.5u" maxHeight="medium">
                  {kept.map(({ id, text, reason, dismiss }) => (
                    <ListItem key={id}>
                      <Rows spacing="0.5u">
                        <Text
                          dir="auto"
                          lineClamp={4}
                          breakBehavior="word"
                          preserveWhitespace
                          size="inherit"
                        >
                          {text}
                        </Text>
                        <Text size="xsmall" wrapStyle="pretty" tone="subtle">
                          {reason}
                        </Text>
                        <Row spacing="0.5u">
                          <CopyButton value={text} size="xs">
                            {intl.formatMessage(messages.copy)}
                          </CopyButton>
                          <Button type="button" variant="ghost" size="xs" onClick={dismiss}>
                            {intl.formatMessage(messages.dismiss)}
                          </Button>
                        </Row>
                      </Rows>
                    </ListItem>
                  ))}
                </List>
              </Rows>
            ) : null}
          </PopoverContent>
        </Popover>
      ) : null}
    </Box>
  );
});
