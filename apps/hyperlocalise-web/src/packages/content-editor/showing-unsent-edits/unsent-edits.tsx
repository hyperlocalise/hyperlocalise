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

import { contentEditorSyncStatusMessages as messages } from "@/packages/content-editor/showing-unsent-edits/unsent-edits.messages";

/** An edit is normally confirmed well within this, and then says nothing. */
export const UNSYNCED_NOTICE_DELAY_MS = 1_000;

/** Text that no input may hold any more, with why it was not saved. */
export interface KeptEdit {
  id: string;
  text: string;
  reason: string;
  dismiss: () => void;
}

/**
 * Says when edits have not reached the server: that they wait, that the connection is down, or
 * that the server refused them. Shows nothing while all is well.
 */
export function UnsentEdits({
  isOffline,
  unsynced,
  kept,
}: {
  isOffline: boolean;
  /** How many edits wait for the server. */
  unsynced: number;
  kept: readonly KeptEdit[];
}) {
  const intl = useIntl();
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
      <SaveStatusForScreenReaders label={label} isSaving={isWaiting} />
      {label ? (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                tone={isOffline || kept.length > 0 ? "warning" : "muted"}
              />
            }
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </PopoverTrigger>
          <PopoverContent align="end" width="lg">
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
                          lang=""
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
}

/**
 * Reads out what the header says, and that a save is done, which others see in the string's row.
 * It is always there: a screen reader only reads what changes in a region it knows.
 */
export function SaveStatusForScreenReaders({
  label = "",
  isSaving,
  hasFailed = false,
}: {
  label?: string;
  isSaving: boolean;
  hasFailed?: boolean;
}) {
  const intl = useIntl();
  const [hasSaved, setHasSaved] = useState(false);
  useEffect(() => {
    if (!isSaving) return;
    return () => setHasSaved(true);
  }, [isSaving]);
  const isSaved = hasSaved && !isSaving && !hasFailed;
  return (
    <VisuallyHidden role="status">
      {label || (isSaved ? intl.formatMessage(messages.saved) : "")}
    </VisuallyHidden>
  );
}
