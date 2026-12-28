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
import { IconTile } from "@/components/ui/icon-tile";
import { useId, type ReactElement } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { QaAttention } from "./qa-attention";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";

import { qaAttentionCardMessages as messages } from "./qa-attention-card.messages";

/** Errors or failed scans in the latest QA reports; nothing when QA is clean. */
export function QaAttentionCard({
  attention,
  reviewLink,
  scope,
}: {
  attention: QaAttention;
  /** The link to the QA page. Its label is added to it. */
  reviewLink: ReactElement;
  scope: "workspace" | "project";
}) {
  const intl = useIntl();
  const titleId = useId();
  const { errors, projectsWithErrors, failedScans } = attention;
  if (errors === 0 && failedScans === 0) return null;

  const failedTitle = intl.formatMessage(messages.failedTitle, { count: failedScans });
  const title =
    errors > 0 ? intl.formatMessage(messages.errorsTitle, { count: errors }) : failedTitle;
  const detail =
    errors === 0
      ? intl.formatMessage(messages.failedDetail)
      : scope === "workspace"
        ? intl.formatMessage(messages.workspaceErrorsDetail, { count: projectsWithErrors })
        : intl.formatMessage(messages.projectErrorsDetail);

  return (
    <Box
      aria-labelledby={titleId}
      tagName="section"
      display="flex"
      spacing="1.5u"
      alignY="center"
      collapseBelow="small"
      border="standard"
      borderRadius="panel"
      background="surface"
      paddingX="2u"
      paddingY="1.5u"
    >
      <IconTile tone="destructive">
        <WarningIcon className="size-4" />
      </IconTile>
      <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.25u">
        <Title tagName="h2" id={titleId} typographyRole="row-title" tone="content">
          {title}
        </Title>
        <Text size="small" wrapStyle="pretty" tone="subtle">
          {detail}
        </Text>
        {errors > 0 && failedScans > 0 ? (
          <Text size="small" weight="medium" wrapStyle="pretty" tone="critical">
            {failedTitle}
          </Text>
        ) : null}
      </Box>
      <Button render={reviewLink} size="sm" variant="outline" width="full-on-mobile">
        {intl.formatMessage(messages.reviewQa)}
      </Button>
    </Box>
  );
}
