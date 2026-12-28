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

import { ArrowSquareOutIcon, CheckCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import type { ReleaseCachePurge, ReleaseReceipt } from "../release-review";
import { releaseReviewDialogMessages } from "../release-review-dialog.messages";

function CacheNote({ cachePurge }: { cachePurge: ReleaseCachePurge }) {
  switch (cachePurge) {
    case "failed":
    case "not_configured":
      return (
        <Alert announce="polite" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...releaseReviewDialogMessages.cacheWarningTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...releaseReviewDialogMessages.cacheWarningDescription} />
          </AlertDescription>
        </Alert>
      );
    case "customer_cdn":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...releaseReviewDialogMessages.cacheCustomerCdn} />
        </TypographyP>
      );
    case "purged":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...releaseReviewDialogMessages.cachePurged} />
        </TypographyP>
      );
    case null:
      return null;
    default:
      return assertNever(cachePurge);
  }
}

function ReceiptRow({
  label,
  value,
  copyable,
  href,
}: {
  label: MessageDescriptor;
  value: string;
  copyable?: boolean;
  href?: string;
}) {
  const intl = useIntl();
  const labelText = intl.formatMessage(label);
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-3">
      <dt className="text-xs text-muted-foreground">{labelText}</dt>
      <dd className="flex min-w-0 items-center gap-1">
        <Text
          tagName="span"
          size={copyable ? "xsmall" : "small"}
          font={copyable ? "mono" : "sans"}
          breakBehavior={copyable ? "anywhere" : "normal"}
          flexSize={copyable ? "grow" : undefined}
          minWidth={copyable ? "0" : undefined}
        >
          {value}
        </Text>
        {copyable ? (
          <CopyButton
            value={value}
            label={intl.formatMessage(releaseReviewDialogMessages.copyValue, { label: labelText })}
          />
        ) : null}
        {href ? (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={intl.formatMessage(releaseReviewDialogMessages.openExample)}
            render={<a href={href} target="_blank" rel="noreferrer" />}
          >
            <ArrowSquareOutIcon />
          </Button>
        ) : null}
      </dd>
    </div>
  );
}

/** What the reviewer needs to confirm the release and hand it to the app team. */
export function ReleaseReceiptView({
  receipt,
  cachePurge,
  alreadyPublished,
}: {
  receipt: ReleaseReceipt;
  cachePurge: ReleaseCachePurge;
  alreadyPublished: boolean;
}) {
  const intl = useIntl();
  const destination =
    receipt.destination.kind === "hosted"
      ? intl.formatMessage(releaseReviewDialogMessages.hostedDestination)
      : (receipt.destination.name ??
        intl.formatMessage(releaseReviewDialogMessages.customDestination));
  return (
    <Rows spacing="2u" data-testid="release-receipt">
      <Alert announce="polite" intent="success">
        <CheckCircleIcon />
        <AlertTitle>
          <FormattedMessage
            {...releaseReviewDialogMessages.publishedTitle}
            values={{ sequence: receipt.sequence }}
          />
        </AlertTitle>
        {alreadyPublished ? (
          <AlertDescription>
            <FormattedMessage {...releaseReviewDialogMessages.alreadyPublishedDescription} />
          </AlertDescription>
        ) : null}
      </Alert>
      <CacheNote cachePurge={cachePurge} />
      <dl
        aria-label={intl.formatMessage(releaseReviewDialogMessages.receiptLabel)}
        className="flex flex-col divide-y rounded-lg border px-3"
      >
        <ReceiptRow
          label={releaseReviewDialogMessages.receiptPublishedAt}
          value={formatTimestamp(receipt.releasedAt, intl, { seconds: true })}
        />
        <ReceiptRow
          label={releaseReviewDialogMessages.receiptVersion}
          value={intl.formatMessage(releaseReviewDialogMessages.receiptVersionValue, {
            sequence: receipt.sequence,
            timestamp: String(receipt.timestamp),
          })}
        />
        <ReceiptRow label={releaseReviewDialogMessages.receiptDestination} value={destination} />
        <ReceiptRow
          label={releaseReviewDialogMessages.receiptHash}
          value={receipt.publicHash}
          copyable
        />
        <ReceiptRow
          label={releaseReviewDialogMessages.receiptManifest}
          value={receipt.manifestUrl}
          copyable
        />
        {receipt.exampleContentUrl ? (
          <ReceiptRow
            label={releaseReviewDialogMessages.receiptExample}
            value={receipt.exampleContentUrl}
            copyable
            href={receipt.exampleContentUrl}
          />
        ) : null}
      </dl>
    </Rows>
  );
}
