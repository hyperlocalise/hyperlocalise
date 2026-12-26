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
import { WarningCircleIcon } from "@phosphor-icons/react";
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

/** Text that no input may hold any more, with why it was not saved. */
export interface KeptEdit {
  id: string;
  text: string;
  reason: string;
  dismiss: () => void;
}

/**
 * Lists text that the server refused, so that nobody loses it. Shows nothing while there is none.
 * Edits that only wait for the connection are in the app's header (`ConnectionSign`).
 */
export function UnsentEdits({
  isSaving,
  kept,
}: {
  /** Whether edits wait for the server. Only a screen reader hears when they are saved. */
  isSaving: boolean;
  kept: readonly KeptEdit[];
}) {
  const intl = useIntl();
  const label =
    kept.length > 0 ? intl.formatMessage(messages.notSaved, { count: kept.length }) : "";

  return (
    <Box data-testid="content-editor-sync-status">
      <SaveStatusForScreenReaders label={label} isSaving={isSaving} />
      {label ? (
        <Popover>
          <PopoverTrigger
            render={<Button type="button" variant="ghost" size="sm" tone="warning" />}
          >
            <WarningCircleIcon className="size-4" aria-hidden />
            {label}
          </PopoverTrigger>
          <PopoverContent align="end" width="lg">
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
