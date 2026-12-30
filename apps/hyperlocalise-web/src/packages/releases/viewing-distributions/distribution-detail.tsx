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

import { type ReactElement, type ReactNode, useState } from "react";
import {
  ArrowsClockwiseIcon,
  CodeIcon,
  DotsThreeIcon,
  FileTextIcon,
  GearIcon,
  GitBranchIcon,
  HardDrivesIcon,
  HashIcon,
  LinkIcon,
  ProhibitIcon,
  SwapIcon,
  WarningIcon,
  BracketsCurlyIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { NoValue } from "@/components/ui/no-value";
import { PageHeader } from "@/components/ui/page-header";
import { Text, Title } from "@/components/ui/typography";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";
import {
  distributionStatus,
  truncateHash,
  type Distribution,
} from "@/packages/releases/browsing-distributions/distribution";
import { DISTRIBUTION_FORMAT_MESSAGES } from "@/packages/releases/browsing-distributions/distribution-formats";
import { DistributionStatusBadge } from "@/packages/releases/browsing-distributions/distribution-status-badge";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";
import { distributionChangeDialogsMessages } from "@/packages/releases/changing-distributions/distribution-change-dialogs.messages";
import type { ReleaseSummary } from "@/packages/releases/comparing-releases/release-comparisons";
import type { LanguageDelivery } from "@/packages/releases/delivering-languages/language-delivery";

import { distributionDetailMessages as messages } from "./distribution-detail.messages";
import { LiveAndNext, type NextRelease } from "./live-and-next";

/** What people can do to a distribution that apps already read. */
export type DistributionChange = "move" | "rotate" | "revoke";

/** One distribution: what apps get, what waits for the next release, and its facts at the side. */
export function DistributionDetail({
  distribution,
  sourcePaths,
  canManage,
  settingsMark,
  delivery,
  liveRelease,
  next,
  languages,
  releases,
  experiments,
  previousAddresses,
  connectLink,
  renderChangeDialog,
  onOpenSettings,
  onReview,
}: {
  distribution: Distribution;
  /** The files it delivers, without those that are gone. */
  sourcePaths: readonly string[];
  canManage: boolean;
  /** "Saved" beside the Settings button. */
  settingsMark?: ReactNode;
  delivery: ReleaseLoad<LanguageDelivery>;
  /** The live release as the history has it. */
  liveRelease: ReleaseSummary | undefined;
  /** What the next release would change. A revoked distribution has none. */
  next: ReleaseLoad<NextRelease>;
  /** The languages apps may load. */
  languages: ReactNode;
  /** Every release so far. It shows from the first one on. */
  releases: ReactNode;
  experiments: ReactNode;
  previousAddresses: ReactNode;
  /** The link to how an app loads it, without children. */
  connectLink: ReactElement;
  /** Shows the dialog of a change until it calls `onClose`. */
  renderChangeDialog: (change: DistributionChange, onClose: () => void) => ReactNode;
  onOpenSettings: () => void;
  onReview: () => void;
}) {
  const intl = useIntl();
  const [dialog, setDialog] = useState<DistributionChange | null>(null);
  const status = distributionStatus(distribution);
  const isRevoked = status === "revoked";
  const isUnreleased = distribution.latestRelease === null;

  return (
    <Rows tagName="article" spacing="3u" data-testid="distribution-detail">
      <PageHeader
        titleVisibility="visible"
        title={distribution.name}
        badge={<DistributionStatusBadge status={status} />}
        controls={
          <>
            {settingsMark}
            {isRevoked ? null : (
              <Button size="sm" variant="outline" render={connectLink}>
                <CodeIcon data-icon="inline-start" />
                <FormattedMessage {...messages.connectApp} />
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={onOpenSettings}>
              <GearIcon data-icon="inline-start" />
              <FormattedMessage {...messages.settings} />
            </Button>
            {canManage && !isRevoked ? (
              <ChangeMenu distribution={distribution} onChoose={setDialog} />
            ) : null}
          </>
        }
        actions={
          isRevoked ? null : (
            <Button type="button" size="sm" onClick={onReview}>
              <FormattedMessage
                {...(!canManage
                  ? distributionsMessages.openReviewReadOnly
                  : isUnreleased
                    ? messages.reviewFirst
                    : distributionsMessages.openReview)}
              />
            </Button>
          )
        }
      />

      {canManage || isRevoked ? null : (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      )}

      <Columns spacing="4u" collapseBelow="large">
        <Column width="fluid">
          <Rows spacing="4u">
            {isRevoked ? (
              <Alert announce="static" intent="neutral">
                <ProhibitIcon />
                <AlertTitle>
                  <FormattedMessage
                    {...messages.revokedTitle}
                    values={{ date: formatFullDay(distribution.revokedAt!, intl) }}
                  />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage {...messages.revokedDescription} />
                </AlertDescription>
              </Alert>
            ) : (
              <Rows spacing="2u">
                {status === "failed" ? (
                  <Alert announce="static" intent="destructive">
                    <WarningIcon />
                    <AlertTitle>
                      <FormattedMessage {...messages.releaseFailedTitle} />
                    </AlertTitle>
                    <AlertDescription>
                      <FormattedMessage {...messages.releaseFailedDescription} />
                    </AlertDescription>
                  </Alert>
                ) : null}
                <LiveAndNext
                  distribution={distribution}
                  delivery={delivery}
                  release={liveRelease}
                  next={next}
                />
              </Rows>
            )}
            {languages}
            {isUnreleased ? null : releases}
          </Rows>
        </Column>
        <Column width="19rem">
          <Rows spacing="3u">
            <DistributionFacts distribution={distribution} sourcePaths={sourcePaths} />
            {experiments}
            {previousAddresses}
          </Rows>
        </Column>
      </Columns>

      {dialog ? renderChangeDialog(dialog, () => setDialog(null)) : null}
    </Rows>
  );
}

/** The changes people rarely make, and can't take back. */
function ChangeMenu({
  distribution,
  onChoose,
}: {
  distribution: Distribution;
  onChoose: (change: DistributionChange) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.moreActions, { name: distribution.name });
  return (
    <DropdownMenu presentation="auto">
      <DropdownMenuTrigger
        render={<Button type="button" size="icon-sm" variant="quiet" aria-label={label} />}
      >
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={label}>
        {distribution.manifestUrl ? (
          <DropdownMenuItem onClick={() => onChoose("move")}>
            <SwapIcon />
            <FormattedMessage {...messages.move} />
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => onChoose("rotate")}>
          <ArrowsClockwiseIcon />
          <FormattedMessage {...distributionChangeDialogsMessages.rotate} />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => onChoose("revoke")}>
          <ProhibitIcon />
          <FormattedMessage {...messages.revoke} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FactLabel({ icon: FactIcon, label }: { icon: Icon; label: MessageDescriptor }) {
  return (
    // On the baseline, so the label lines up with its value and not the icon.
    <Row tagName="span" spacing="1u" alignY="baseline" constrainChildren={false} width="auto">
      <FactIcon className="size-4 shrink-0 self-center" aria-hidden />
      <Text tagName="span" size="inherit" tone="inherit">
        <FormattedMessage {...label} />
      </Text>
    </Row>
  );
}

/** A value that is too long for the column, and that people need as a whole. */
function CopiedFact({ value, shown, label }: { value: string; shown: string; label: string }) {
  return (
    <Row tagName="span" spacing="0.5u" alignY="center" constrainChildren={false} minWidth="0">
      <Text tagName="span" font="mono" size="xsmall" lineClamp={1} minWidth="0">
        {shown}
      </Text>
      <CopyButton value={value} label={label} size="icon-xs" />
    </Row>
  );
}

/** Every file by its name, with the folder below it. */
function SourceFiles({ paths }: { paths: readonly string[] }) {
  return (
    <Rows spacing="1u">
      {paths.map((path) => {
        const nameStart = path.lastIndexOf("/") + 1;
        return (
          <Rows key={path} spacing="0">
            <Text tagName="span" size="inherit" breakBehavior="anywhere">
              {path.slice(nameStart)}
            </Text>
            {nameStart > 1 ? (
              <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                {path.slice(0, nameStart - 1)}
              </Text>
            ) : null}
          </Rows>
        );
      })}
    </Rows>
  );
}

function DistributionFacts({
  distribution,
  sourcePaths,
}: {
  distribution: Distribution;
  sourcePaths: readonly string[];
}) {
  const intl = useIntl();
  const { manifestUrl, publicHash } = distribution;
  return (
    <Rows tagName="section" spacing="1.5u" aria-label={intl.formatMessage(messages.details)}>
      <Title tagName="h2" typographyRole="label-title">
        <FormattedMessage {...messages.details} />
      </Title>
      <DescriptionList>
        {manifestUrl ? (
          <DescriptionItem label={<FactLabel icon={LinkIcon} label={messages.address} />}>
            <CopiedFact
              value={manifestUrl}
              shown={manifestUrl.replace(/^https?:\/\//, "")}
              label={intl.formatMessage(distributionsMessages.copyUrl)}
            />
          </DescriptionItem>
        ) : null}
        <DescriptionItem label={<FactLabel icon={HashIcon} label={messages.publicHash} />}>
          <CopiedFact
            value={publicHash}
            shown={truncateHash(publicHash)}
            label={intl.formatMessage(distributionsMessages.copyHash, {
              name: distribution.name,
            })}
          />
        </DescriptionItem>
        <DescriptionItem
          label={<FactLabel icon={HardDrivesIcon} label={distributionsMessages.destinationLabel} />}
        >
          {distribution.destinationName ?? intl.formatMessage(messages.destinationMissing)}
        </DescriptionItem>
        <DescriptionItem
          label={<FactLabel icon={BracketsCurlyIcon} label={distributionsMessages.columnFormat} />}
        >
          <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[distribution.format]} />
        </DescriptionItem>
        <DescriptionItem
          label={<FactLabel icon={GitBranchIcon} label={distributionsMessages.columnBranch} />}
        >
          <Text tagName="span" size="inherit" breakBehavior="anywhere">
            {distribution.branchName}
          </Text>
        </DescriptionItem>
        <DescriptionItem
          label={<FactLabel icon={FileTextIcon} label={distributionsMessages.filesLabel} />}
        >
          {sourcePaths.length > 0 ? <SourceFiles paths={sourcePaths} /> : <NoValue />}
        </DescriptionItem>
      </DescriptionList>
    </Rows>
  );
}
