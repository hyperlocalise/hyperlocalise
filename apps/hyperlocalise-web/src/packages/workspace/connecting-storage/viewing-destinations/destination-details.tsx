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
import { useState, type ReactNode } from "react";
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { PageHeader } from "@/components/ui/page-header";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { probeReasonMessage } from "../destination-form";
import { DestinationFormSheet } from "../destination-form-sheet";
import { cdnDestinationFormMessages as formMessages } from "../destination-form.messages";
import type { DestinationChange, StorageDestination } from "../destinations";
import { cdnDestinationsPageContentMessages as messages } from "../destinations.messages";
import { ReplaceCredentialsDialog, TestConnectionDialog } from "./credential-dialogs";
import { DestinationStatus, DestinationUsageBadges, providerMessage } from "./destination-badges";
import {
  DestinationEditImpact,
  DestinationUsageOverview,
  RemoveDestinationDialog,
  type LoadedUsage,
  type RenderDistributionLink,
} from "./destination-usage";

/** One destination: what it is, what uses it, and what people can do with it. */
export function DestinationDetails({
  destination,
  canManage,
  usage,
  renderDistributionLink,
  onUpdate,
  onTest,
  onRemove,
  onReload,
}: {
  destination: StorageDestination;
  canManage: boolean;
  usage: LoadedUsage;
  renderDistributionLink: RenderDistributionLink;
  onUpdate: (change: DestinationChange) => Promise<void>;
  onTest: () => Promise<void>;
  onRemove: () => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState<"edit" | "test" | "replace" | "remove" | null>(null);
  const close = () => setOpen(null);
  const done = useDoneMark();
  const [testFailure, setTestFailure] = useState<{ error: unknown } | null>(null);
  const test = useAction({
    onStart: () => setTestFailure(null),
    run: async () => {
      try {
        await onTest();
      } finally {
        // A failure is saved too.
        await onReload();
      }
    },
    onFail: (_input: void, error) => setTestFailure({ error }),
  });
  const isInUse = (destination.activeDistributionCount ?? 0) > 0;

  return (
    <Box display="grid" spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={destination.name}
        badge={
          <>
            <DestinationStatus destination={destination} />
            {done.markAt()}
          </>
        }
        actions={
          canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOpen("test");
                  test.start();
                }}
              >
                <FormattedMessage {...messages.testConnection} />
              </Button>
              <Button
                type="button"
                onClick={() => {
                  usage.onReload();
                  setOpen("edit");
                }}
              >
                <PencilSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...messages.editDestination} />
              </Button>
            </>
          ) : null
        }
      />

      {destination.validationStatus === "invalid" ? (
        <Alert announce="static" intent="warning">
          <AlertDescription>
            {intl.formatMessage(probeReasonMessage(destination.validationMessage))}
          </AlertDescription>
        </Alert>
      ) : null}

      <DescriptionList frame="outline">
        <DetailRow label={messages.detailBucket}>
          <Text tagName="span" font="mono" breakBehavior="anywhere" size="inherit">
            {destination.bucket}
          </Text>
        </DetailRow>
        <DetailRow label={messages.detailProvider}>
          <FormattedMessage {...providerMessage(destination)} /> · {destination.region}
        </DetailRow>
        {destination.endpoint ? (
          <DetailRow label={messages.detailEndpoint}>
            <Text tagName="span" font="mono" breakBehavior="anywhere" size="inherit">
              {destination.endpoint}
            </Text>
          </DetailRow>
        ) : null}
        {destination.usePathStyle ? (
          <DetailRow label={formMessages.advanced}>
            <FormattedMessage {...messages.pathStyle} />
          </DetailRow>
        ) : null}
        <DetailRow label={messages.detailPublicBaseUrl}>
          <Text tagName="span" font="mono" breakBehavior="anywhere" size="inherit">
            {destination.publicBaseUrl}
          </Text>
        </DetailRow>
        <DetailRow label={messages.detailCredentials}>
          <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <Text tagName="span" font="mono" size="inherit">
              {destination.maskedSecretSuffix}
            </Text>
            {canManage ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setOpen("replace")}>
                <FormattedMessage {...formMessages.replaceCredentials} />
              </Button>
            ) : null}
            {done.markAt("credentials")}
          </Row>
        </DetailRow>
      </DescriptionList>

      <Box
        tagName="section"
        display="grid"
        spacing="1.5u"
        aria-label={intl.formatMessage(messages.usedByHeading)}
      >
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage {...messages.usedByHeading} />
        </Title>
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          <DestinationUsageBadges destination={destination} />
        </Row>
        {/* The server lists the distributions only for members who can change destinations. */}
        {canManage ? (
          <DestinationUsageOverview usage={usage} renderDistributionLink={renderDistributionLink} />
        ) : null}
      </Box>

      {canManage ? (
        <Button
          type="button"
          width="content"
          variant={isInUse ? "outline" : "destructive"}
          onClick={() => {
            // Someone may have linked a distribution since the page was opened.
            usage.onReload();
            setOpen("remove");
          }}
        >
          {isInUse ? null : <TrashIcon data-icon="inline-start" />}
          <FormattedMessage {...(isInUse ? messages.viewUsage : messages.removeDestination)} />
        </Button>
      ) : null}

      {open === "edit" ? (
        <DestinationFormSheet
          destination={destination}
          onClose={close}
          renderImpact={(change) => (
            <DestinationEditImpact destination={destination} usage={usage} change={change} />
          )}
          onSubmit={async (input) => {
            await onUpdate(input);
            close();
            await onReload();
            done.show(intl.formatMessage(doneMarkMessages.saved));
          }}
        />
      ) : null}
      {open === "test" ? (
        <TestConnectionDialog
          destination={destination}
          isRunning={test.isPending}
          failure={testFailure}
          onRetry={() => test.start()}
          onClose={close}
        />
      ) : null}
      {open === "replace" ? (
        <ReplaceCredentialsDialog
          destination={destination}
          onClose={close}
          onReplace={async (change) => {
            await onUpdate(change);
            close();
            await onReload();
            done.show(intl.formatMessage(doneMarkMessages.saved), "credentials");
          }}
        />
      ) : null}
      {open === "remove" ? (
        <RemoveDestinationDialog
          destination={destination}
          usage={usage}
          renderDistributionLink={renderDistributionLink}
          onClose={close}
          onRemove={onRemove}
        />
      ) : null}
    </Box>
  );
}

function DetailRow({ label, children }: { label: MessageDescriptor; children: ReactNode }) {
  return <DescriptionItem label={<FormattedMessage {...label} />}>{children}</DescriptionItem>;
}
