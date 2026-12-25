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
"use client";

import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import type { PublishPhase } from "../release-review";
import { releaseReviewDialogMessages } from "../release-review-dialog.messages";

/** Where an unfinished or failed publish stands, above the buttons. */
export function PublishStatus({
  phase,
  destination,
}: {
  phase: PublishPhase;
  destination: string;
}) {
  const intl = useIntl();
  switch (phase.kind) {
    case "idle":
    case "published":
      return null;
    case "publishing":
      return (
        <Alert announce="polite" intent="info">
          <Spinner aria-hidden />
          <AlertDescription>
            <FormattedMessage
              {...releaseReviewDialogMessages.publishingStatus}
              values={{ destination }}
            />
          </AlertDescription>
        </Alert>
      );
    case "checking":
      return (
        <Alert announce="polite" intent="info">
          <Spinner aria-hidden />
          <AlertDescription>
            <FormattedMessage {...releaseReviewDialogMessages.checkingStatus} />
          </AlertDescription>
        </Alert>
      );
    case "unconfirmed":
      return (
        <Alert announce="urgent" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...releaseReviewDialogMessages.unconfirmedTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...releaseReviewDialogMessages.unconfirmedDescription} />
          </AlertDescription>
        </Alert>
      );
    case "stale":
      return (
        <Alert announce="urgent" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...releaseReviewDialogMessages.staleTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...releaseReviewDialogMessages.staleDescription} />
          </AlertDescription>
        </Alert>
      );
    case "failed":
      return (
        <Alert announce="urgent" intent="destructive">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...releaseReviewDialogMessages.failedTitle} />
          </AlertTitle>
          <AlertDescription spacing="0.5u">
            <Text size="inherit">{phase.message}</Text>
            {phase.liveRelease ? (
              <Text size="inherit">
                <FormattedMessage
                  {...releaseReviewDialogMessages.stillLive}
                  values={{
                    sequence: phase.liveRelease.sequence,
                    releasedAt: intl.formatDate(phase.liveRelease.releasedAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                  }}
                />
              </Text>
            ) : phase.liveRelease === null ? (
              <Text size="inherit">
                <FormattedMessage {...releaseReviewDialogMessages.stillUnpublished} />
              </Text>
            ) : null}
          </AlertDescription>
        </Alert>
      );
    default:
      return assertNever(phase);
  }
}
