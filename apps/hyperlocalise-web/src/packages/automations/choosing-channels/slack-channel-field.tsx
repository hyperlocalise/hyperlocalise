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
import { useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { slackChannelFieldMessages as messages } from "./slack-channel-field.messages";

/** What is known about the channel ID in the field. */
export type SlackChannelLookup =
  | { status: "unknown" }
  | { status: "malformed" }
  | { status: "checking" }
  | { status: "found"; name: string; private: boolean }
  | { status: "not_found" }
  | { status: "failed" };

/** The Slack channel to post in, by its ID, and what Slack says about it. */
export function SlackChannelField({
  value,
  lookup,
  error,
  disabled,
  onChange,
}: {
  value: string;
  lookup: SlackChannelLookup;
  /** Why the automation was not saved. */
  error?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const channelFieldId = useId();
  const showInvalidFormat = lookup.status === "malformed";
  const showNotFound = lookup.status === "not_found";
  // The field's own message for a bad ID or a missing channel says more than the save's.
  const saveError = showInvalidFormat || showNotFound ? undefined : error;
  const helperError =
    saveError ??
    (lookup.status === "failed"
      ? intl.formatMessage(messages.slackChannelVerifyFailed)
      : undefined);
  const verifiedLabel =
    lookup.status === "found"
      ? intl.formatMessage(
          lookup.private ? messages.privateChannelSuffix : messages.publicChannelLabel,
          { name: lookup.name },
        )
      : null;

  return (
    <Box display="grid" spacing="1u">
      <Label htmlFor={channelFieldId} size="xsmall" tone="subtle">
        <FormattedMessage {...messages.channelLabel} />
      </Label>
      <Input
        id={channelFieldId}
        aria-invalid={Boolean(helperError || showInvalidFormat || showNotFound) || undefined}
        disabled={disabled}
        placeholder={intl.formatMessage(messages.channelIdPlaceholder)}
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        spellCheck={false}
        autoComplete="off"
        font="mono"
        size="sm"
      />
      {lookup.status === "checking" ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.verifyingChannel} />
        </Text>
      ) : null}
      {verifiedLabel ? (
        <Text size="xsmall" tone="subtle">
          {verifiedLabel}
        </Text>
      ) : null}
      {/* The ones a save is refused for carry the mark the editor scrolls to. */}
      {showInvalidFormat ? (
        <Text data-slot="field-error" size="xsmall" tone="critical">
          <FormattedMessage {...messages.invalidChannelId} />
        </Text>
      ) : null}
      {showNotFound ? (
        <Text data-slot="field-error" size="xsmall" tone="critical">
          <FormattedMessage {...messages.channelNotFound} />
        </Text>
      ) : null}
      {helperError ? (
        <Text data-slot={saveError ? "field-error" : undefined} size="xsmall" tone="critical">
          {helperError}
        </Text>
      ) : null}
      {!helperError && !showInvalidFormat && !showNotFound && !verifiedLabel ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.channelIdHelp} />
        </Text>
      ) : null}
    </Box>
  );
}
