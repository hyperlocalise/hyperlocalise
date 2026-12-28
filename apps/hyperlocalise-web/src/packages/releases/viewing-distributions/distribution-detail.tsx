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

import { BackIcon } from "@/components/ui/app-icons";
import { LanguageList } from "@/components/ui/language";
import { NoValue } from "@/components/ui/no-value";
import { type ReactNode, useState } from "react";
import { GearIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import {} from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Title } from "@/components/ui/typography";
import {
  distributionStatus,
  type Distribution,
} from "@/packages/releases/browsing-distributions/distribution";
import { DISTRIBUTION_FORMAT_MESSAGES } from "@/packages/releases/browsing-distributions/distribution-formats";
import { DistributionStatusBadge } from "@/packages/releases/browsing-distributions/distribution-status-badge";
import { distributionsMessages as tabMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import { distributionChangeDialogsMessages } from "@/packages/releases/changing-distributions/distribution-change-dialogs.messages";
import { distributionIntegrationMessages } from "@/packages/releases/connecting-apps/distribution-integration.messages";
import { distributionDeliveryMessages } from "@/packages/releases/delivering-languages/distribution-delivery.messages";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

import { distributionDetailMessages as messages } from "./distribution-detail.messages";
import { DetailSection } from "./showing-overview/detail-section";

/** The tabs of a distribution. */
export type DistributionView = "overview" | "history" | "delivery" | "integration";

/** What people can do to a distribution that apps already read. */
export type DistributionChange = "move" | "rotate" | "revoke";

/** One distribution: what is live, what stops its first release, and where apps read it. */
export function DistributionDetail({
  distribution,
  sourcePaths,
  canManage,
  view,
  settingsMark,
  renderActivityLink,
  history,
  delivery,
  integration,
  readiness,
  experiments,
  previousAddresses,
  renderChangeDialog,
  onViewChange,
  onBack,
  onOpenSettings,
  onReview,
}: {
  distribution: Distribution;
  /** The files it delivers, without those that are gone. */
  sourcePaths: readonly string[];
  canManage: boolean;
  view: DistributionView;
  /** "Saved" beside the Settings button. */
  settingsMark?: ReactNode;
  /** Opens this distribution's part of the activity. */
  renderActivityLink: (link: { className: string; children: ReactNode }) => ReactNode;
  /** What the other tabs show. */
  history: ReactNode;
  delivery: ReactNode;
  integration: ReactNode;
  /** Parts of the overview, such as `TranslationReadiness` for a first release. */
  readiness: ReactNode;
  experiments: ReactNode;
  previousAddresses: ReactNode;
  /** Shows the dialog of a change until it calls `onClose`. */
  renderChangeDialog: (change: DistributionChange, onClose: () => void) => ReactNode;
  onViewChange: (view: DistributionView) => void;
  onBack: () => void;
  onOpenSettings: () => void;
  onReview: () => void;
}) {
  const intl = useIntl();
  const [dialog, setDialog] = useState<DistributionChange | null>(null);
  const status = distributionStatus(distribution);
  const isRevoked = status === "revoked";
  const isEditable = canManage && !isRevoked;
  const isUnreleased = !isRevoked && distribution.latestRelease === null;
  const isLive = distribution.manifestUrl !== null;

  return (
    <Rows tagName="article" spacing="3u" data-testid="distribution-detail">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
      >
        <Rows spacing="1u" alignX="start" minWidth="0">
          <Button type="button" size="sm" variant="ghost" onClick={onBack}>
            <BackIcon data-icon="inline-start" />
            <FormattedMessage {...messages.back} />
          </Button>
          <Row
            spacing="1u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
            minWidth="0"
          >
            <Title tagName="h2" minWidth="0" typographyRole="section-title" breakBehavior="word">
              {distribution.name}
            </Title>
            <DistributionStatusBadge status={status} />
            {!isRevoked && (distribution.unreleasedChanges?.length ?? 0) > 0 ? (
              <Badge variant="outline">
                <FormattedMessage {...tabMessages.unreleasedBadge} />
              </Badge>
            ) : null}
          </Row>
        </Rows>
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          {settingsMark}
          <Button type="button" size="sm" variant="outline" onClick={onOpenSettings}>
            <GearIcon data-icon="inline-start" />
            <FormattedMessage {...messages.settings} />
          </Button>
          {isRevoked ? null : (
            <Button type="button" size="sm" onClick={onReview}>
              <FormattedMessage
                {...(!canManage
                  ? tabMessages.openReviewReadOnly
                  : isUnreleased
                    ? messages.reviewFirst
                    : tabMessages.openReview)}
              />
            </Button>
          )}
        </Row>
      </Row>

      {canManage || isRevoked ? null : (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      )}

      <Tabs
        spacing="3u"
        value={view}
        onValueChange={(value) =>
          onViewChange(
            value === "history" || value === "delivery" || value === "integration"
              ? value
              : "overview",
          )
        }
      >
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <TabsList variant="line" aria-label={intl.formatMessage(messages.viewsLabel)}>
            <TabsTrigger value="overview">
              <FormattedMessage {...messages.overviewTab} />
            </TabsTrigger>
            <TabsTrigger value="history">
              <FormattedMessage {...messages.historyTab} />
            </TabsTrigger>
            <TabsTrigger value="delivery">
              <FormattedMessage {...distributionDeliveryMessages.tab} />
            </TabsTrigger>
            <TabsTrigger value="integration">
              <FormattedMessage {...distributionIntegrationMessages.tab} />
            </TabsTrigger>
          </TabsList>
          {renderActivityLink({
            className: "text-sm text-muted-foreground underline-offset-4 hover:underline",
            children: <FormattedMessage {...messages.viewActivity} />,
          })}
        </Row>
        <TabsContent value="history">{history}</TabsContent>
        <TabsContent value="delivery">{delivery}</TabsContent>
        <TabsContent value="integration">{integration}</TabsContent>
        <TabsContent value="overview" spacing="3u">
          {isRevoked ? (
            <Alert announce="static" intent="neutral">
              <AlertTitle>
                <FormattedMessage
                  {...messages.revokedTitle}
                  values={{
                    date: formatFullDay(distribution.revokedAt!, intl),
                  }}
                />
              </AlertTitle>
              <AlertDescription>
                <FormattedMessage {...messages.revokedDescription} />
              </AlertDescription>
            </Alert>
          ) : isUnreleased ? (
            <>
              <Alert announce="static" intent="info">
                <AlertTitle>
                  <FormattedMessage {...messages.unreleasedTitle} />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage {...messages.unreleasedDescription} />
                </AlertDescription>
              </Alert>
              {readiness}
            </>
          ) : null}

          {distribution.manifestUrl ? (
            <DetailSection title={messages.publicAccess}>
              <CopyField
                label={intl.formatMessage(messages.manifestUrl)}
                value={distribution.manifestUrl}
              />
              <CopyField
                label={intl.formatMessage(messages.publicHash)}
                value={distribution.publicHash}
              />
            </DetailSection>
          ) : null}

          <DetailSection title={messages.configuration}>
            <DescriptionList labelWidth="wide" frame="outline">
              <DescriptionItem label={<FormattedMessage {...tabMessages.columnFormat} />}>
                <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[distribution.format]} />
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.columnBranch} />}>
                {distribution.branchName}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.filesLabel} />} mono>
                {sourcePaths.length > 0 ? (
                  intl.formatList(sourcePaths, { type: "unit" })
                ) : (
                  <NoValue />
                )}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.localesLabel} />}>
                <LanguageList locales={distribution.locales} show="code" />
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.destinationLabel} />}>
                <Row
                  tagName="span"
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  {distribution.destinationName ?? intl.formatMessage(messages.destinationMissing)}
                  {isEditable && isLive ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDialog("move")}
                    >
                      <FormattedMessage {...messages.move} />
                    </Button>
                  ) : null}
                </Row>
              </DescriptionItem>
            </DescriptionList>
          </DetailSection>

          {experiments}

          {previousAddresses}

          {isEditable ? (
            <DetailSection
              title={messages.dangerZone}
              description={<FormattedMessage {...messages.dangerDescription} />}
            >
              <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog("rotate")}
                >
                  <FormattedMessage {...distributionChangeDialogsMessages.rotate} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setDialog("revoke")}
                >
                  <FormattedMessage {...messages.revoke} />
                </Button>
              </Row>
            </DetailSection>
          ) : null}
        </TabsContent>
      </Tabs>

      {dialog ? renderChangeDialog(dialog, () => setDialog(null)) : null}
    </Rows>
  );
}
