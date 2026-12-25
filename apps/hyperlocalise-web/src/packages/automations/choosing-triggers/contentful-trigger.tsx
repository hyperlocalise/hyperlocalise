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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";
import type { ContentfulTriggerContentTypes } from "./contentful-content-types";
import { Prose, TriggerDetailRow } from "./reading-as-prose/trigger-line";

/** Read-only: the content types whose publish reaches this automation. */
export function ContentfulTriggerFields({
  contentTypes: resolved,
}: {
  contentTypes: ContentfulTriggerContentTypes;
}) {
  if (resolved.state === "connection_unavailable") {
    return null;
  }

  if (resolved.any) {
    return (
      <Prose>
        <FormattedMessage {...messages.contentfulAnyType} />
      </Prose>
    );
  }

  if (resolved.contentTypeIds.length === 0) {
    return null;
  }

  return (
    <>
      <Prose>
        <FormattedMessage {...messages.contentfulOfType} />
      </Prose>
      {resolved.contentTypeIds.map((contentTypeId) => (
        <span
          key={contentTypeId}
          className="flex h-8 max-w-xs items-center truncate rounded-lg border border-border px-3 text-sm text-muted-foreground"
        >
          {contentTypeId}
        </span>
      ))}
    </>
  );
}

/** Why some or all publishes don't start the automation, and how to fix it. */
export function ContentfulTriggerDetails({
  contentTypes: resolved,
  connected,
  connectionContentTypeIds,
  disabled,
  onContentTypesChange,
}: {
  contentTypes: ContentfulTriggerContentTypes;
  /** Whether the workspace has any Contentful connection. */
  connected: boolean;
  /** The content types the connection sends, offered when none of the saved ones is left. */
  connectionContentTypeIds: string[];
  disabled?: boolean;
  onContentTypesChange: (contentTypeIds: string[]) => void;
}) {
  const intl = useIntl();

  if (!connected) {
    return (
      <TriggerDetailRow>
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage {...messages.contentfulWebhookDisconnectedDescription} />
        </Text>
      </TriggerDetailRow>
    );
  }

  if (resolved.state === "connection_unavailable") {
    return (
      <TriggerDetailRow>
        <Text tagName="span" size="xsmall" tone="critical">
          <FormattedMessage {...messages.contentfulConnectionUnavailable} />
        </Text>
      </TriggerDetailRow>
    );
  }

  if (resolved.staleContentTypeIds.length === 0) {
    return null;
  }

  // With no type left, nothing starts a run, so the only way forward is the connection's list.
  // Otherwise dropping the stale types changes nothing about which publishes start a run.
  const startsNothing = resolved.contentTypeIds.length === 0;

  return (
    <TriggerDetailRow>
      <Text tagName="span" size="xsmall" tone={startsNothing ? "critical" : "subtle"}>
        {startsNothing ? (
          <FormattedMessage {...messages.contentfulNoStartingType} />
        ) : (
          <FormattedMessage
            {...messages.contentfulStaleTypes}
            values={{
              types: intl.formatList(resolved.staleContentTypeIds, { type: "conjunction" }),
            }}
          />
        )}
      </Text>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        shape="pill"
        onClick={() =>
          onContentTypesChange(
            startsNothing ? [...connectionContentTypeIds] : resolved.contentTypeIds,
          )
        }
      >
        <FormattedMessage
          {...(startsNothing
            ? messages.contentfulUseConnectionTypes
            : messages.contentfulRemoveStaleTypes)}
        />
      </Button>
    </TriggerDetailRow>
  );
}
