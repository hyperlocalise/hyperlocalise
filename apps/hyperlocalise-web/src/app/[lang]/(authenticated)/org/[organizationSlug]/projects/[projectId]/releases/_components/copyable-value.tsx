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
import { CopyIcon } from "@phosphor-icons/react";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { releaseReviewDialogMessages as messages } from "./release-review-dialog.messages";

export async function copyToClipboard(intl: IntlShape, value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(intl.formatMessage(messages.copied));
  } catch {
    toast.error(intl.formatMessage(messages.copyFailed));
  }
}

/** A labelled hash or URL with a copy button. */
export function CopyableValue({ label, value }: { label: MessageDescriptor; value: string }) {
  const intl = useIntl();
  const labelText = intl.formatMessage(label);
  return (
    <Box display="grid" spacing="0.5u">
      <Text tagName="span" size="xsmall" tone="subtle">
        {labelText}
      </Text>
      <Box
        display="flex"
        minWidth="0"
        alignY="center"
        spacing="0.5u"
        borderRadius="medium"
        border="standard"
        paddingX="1.5u"
        paddingY="0.75u"
      >
        <span className="min-w-0 font-mono text-xs break-all">{value}</span>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="ms-auto"
          aria-label={intl.formatMessage(messages.copyValue, { label: labelText })}
          onClick={() => void copyToClipboard(intl, value)}
        >
          <CopyIcon />
        </Button>
      </Box>
    </Box>
  );
}
