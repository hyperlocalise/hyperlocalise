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
import { CheckIcon, WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { formatTimeOfDay } from "@/lib/time-zone/format-timestamp";

import type { DocumentAutosaveStatus } from "./document-autosave";
import { documentEditorMessages as messages } from "./document-editor.messages";

/** Says whether a document that saves by itself is saved. */
export function DocumentSaveStatus({
  status,
  onRetry,
}: {
  status: DocumentAutosaveStatus;
  onRetry: () => void;
}) {
  const intl = useIntl();
  if (status.kind === "error") {
    return (
      <Box
        tagName="span"
        role="alert"
        display="inline-flex"
        alignY="center"
        spacing="1u"
        textSize="xsmall"
        textTone="critical"
      >
        <WarningIcon className="size-3.5" />
        {intl.formatMessage(messages.statusFailed)}
        <Button size="xs" variant="outline" onClick={onRetry}>
          {intl.formatMessage(messages.retry)}
        </Button>
      </Box>
    );
  }
  return (
    <Box
      tagName="span"
      role="status"
      display="inline-flex"
      alignY="center"
      spacing="1u"
      textSize="xsmall"
      textTone="subtle"
    >
      {status.kind === "saving" ? (
        <>
          <Spinner size="sm" />
          {intl.formatMessage(messages.statusSaving)}
        </>
      ) : status.kind === "dirty" ? (
        <>
          <span className="size-1.5 rounded-full bg-warning-solid" aria-hidden />
          {intl.formatMessage(messages.statusUnsaved)}
        </>
      ) : status.kind === "saved" ? (
        <>
          <CheckIcon className="size-3.5" />
          {intl.formatMessage(messages.statusSavedAt, {
            time: formatTimeOfDay(status.at, intl),
          })}
        </>
      ) : (
        <>
          <CheckIcon className="size-3.5" />
          {intl.formatMessage(messages.statusSaved)}
        </>
      )}
    </Box>
  );
}
