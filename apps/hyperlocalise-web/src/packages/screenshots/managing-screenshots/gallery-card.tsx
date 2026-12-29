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
import { WarningCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { PictureCard } from "@/components/ui/picture-card";
import { Spinner } from "@/components/ui/spinner";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";
import {
  GALLERY_KIND_FILES,
  galleryItemId,
  galleryItemName,
  galleryItemWork,
  type GalleryItem,
} from "@/packages/screenshots/describing-screenshots/gallery";
import type { ProjectScreenshotMatchStatus } from "@/packages/screenshots/describing-screenshots/screenshot";

import {
  galleryItemBadge,
  galleryItemDate,
  galleryItemOrigin,
  galleryItemPicture,
} from "./gallery-labels";
import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

/** Languages on a card before "+2". */
const VISIBLE_LANGUAGES = 4;

export type ProjectScreenshotMatchOutcome =
  | { status: "matched"; count: number }
  | { status: "failed" };

/** Words with the colour cue they always have, on one line. */
function Cue({
  tone,
  mark,
  children,
}: {
  tone: "warn" | "critical" | "info" | "positive" | "subtle";
  mark?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box
      tagName="span"
      display="inline-flex"
      spacing="0.5u"
      alignY="center"
      flexSize="fixed"
      textTone={tone}
    >
      {mark}
      <Text
        tagName="span"
        size="small"
        weight={tone === "subtle" ? undefined : "medium"}
        tone={tone}
      >
        {children}
      </Text>
    </Box>
  );
}

/** How many strings an item shows and what they need, most urgent last. */
export function GalleryItemWork({
  item,
  matchStatus = null,
  matchOutcome = null,
}: {
  item: GalleryItem;
  matchStatus?: ProjectScreenshotMatchStatus | null;
  matchOutcome?: ProjectScreenshotMatchOutcome | null;
}) {
  const { strings, toReview, unresolved, refused } = galleryItemWork(item);
  return (
    <Row spacing="1.5u" spacingY="0" alignY="center" wrap="wrap" constrainChildren={false}>
      {matchStatus ? (
        <Box role="status" display="inline-flex">
          <Cue tone="info" mark={<Spinner size="sm" />}>
            <FormattedMessage
              {...(matchStatus === "queued" ? messages.statusMatchQueued : messages.statusMatching)}
            />
          </Cue>
        </Box>
      ) : strings > 0 ? (
        <Text tagName="span" size="small">
          <FormattedMessage {...messages.stringCount} values={{ count: strings }} />
        </Text>
      ) : (
        <Cue tone="subtle" mark={<StatusDot appearance="ring" />}>
          <FormattedMessage {...messages.noStrings} />
        </Cue>
      )}
      {!matchStatus && matchOutcome ? (
        <Box role="status" display="inline-flex">
          {matchOutcome.status === "failed" ? (
            <Cue tone="critical">
              <FormattedMessage {...messages.cardMatchFailed} />
            </Cue>
          ) : (
            <Cue tone={matchOutcome.count > 0 ? "positive" : "subtle"}>
              <FormattedMessage {...messages.cardMatched} values={{ count: matchOutcome.count }} />
            </Cue>
          )}
        </Box>
      ) : null}
      {toReview > 0 ? (
        <Cue tone="warn" mark={<StatusDot tone="warning" />}>
          <FormattedMessage {...messages.toReview} values={{ count: toReview }} />
        </Cue>
      ) : null}
      {unresolved > 0 ? (
        <Cue tone="warn" mark={<StatusDot tone="warning" />}>
          <FormattedMessage {...messages.needStrings} values={{ count: unresolved }} />
        </Cue>
      ) : null}
      {refused > 0 ? (
        <Cue tone="critical" mark={<WarningCircleIcon weight="fill" aria-hidden />}>
          <FormattedMessage {...messages.uploadRefused} />
        </Cue>
      ) : null}
    </Row>
  );
}

/** One image, web page or video in the gallery. */
export function GalleryCard({
  item,
  isOpen,
  isSelected,
  canSelect,
  isBulkRunning,
  matchStatus,
  matchOutcome,
  deletedMark,
  onSelectedChange,
  onOpen,
  menu,
}: {
  item: GalleryItem;
  isOpen: boolean;
  isSelected: boolean;
  canSelect: boolean;
  isBulkRunning: boolean;
  matchStatus: ProjectScreenshotMatchStatus | null;
  matchOutcome: ProjectScreenshotMatchOutcome | null;
  /** The item is gone: the card only says so. */
  deletedMark: ReactNode;
  onSelectedChange: (selected: boolean, shiftKey: boolean) => void;
  onOpen: () => void;
  menu: ReactNode;
}) {
  const intl = useIntl();
  const name = galleryItemName(item) || intl.formatMessage(messages.untitled);
  const origin = galleryItemOrigin(item, intl);
  // Moves to the next line as a whole.
  const date = formatRelativeTimestamp(galleryItemDate(item), intl, undefined, {
    inSentence: true,
  }).replaceAll(" ", "\u00a0");
  const locales = item.type === "capture" ? item.capture.locales : [];
  const branchName =
    item.type === "screenshot" ? item.screenshot.branchName : item.capture.cover.branchName;

  return (
    <PictureCard
      data-testid="project-screenshot"
      data-picture-id={galleryItemId(item)}
      picture={{ ...galleryItemPicture(item), badge: galleryItemBadge(item, intl) }}
      openLabel={intl.formatMessage(messages.openViewer, { name })}
      onOpen={deletedMark ? undefined : onOpen}
      isOpen={isOpen}
      isSelected={isSelected}
      checkbox={
        canSelect ? (
          <Checkbox
            checked={isSelected}
            disabled={isBulkRunning || Boolean(deletedMark)}
            onCheckedChange={(checked, { shiftKey }) =>
              onSelectedChange(checked === true, shiftKey)
            }
            aria-label={intl.formatMessage(messages.selectScreenshot, { name })}
          />
        ) : null
      }
      icon={<FileKindIcon path={GALLERY_KIND_FILES[item.kind]} />}
      title={
        <Tooltip whenTruncated>
          <TooltipTrigger render={<Text lineClamp={1} size="small" weight="medium" />}>
            {name}
          </TooltipTrigger>
          <TooltipContent>{name}</TooltipContent>
        </Tooltip>
      }
      actions={deletedMark ?? menu}
    >
      <GalleryItemWork item={item} matchStatus={matchStatus} matchOutcome={matchOutcome} />
      <Row
        spacing="1u"
        spacingY="0.5u"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        textSize="xsmall"
        textTone="subtle"
      >
        <Text tagName="span" size="inherit" tone="inherit" wrapStyle="pretty">
          {`${origin}\u00a0· ${date}`}
        </Text>
        {locales.length > 1 ? (
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            {locales.slice(0, VISIBLE_LANGUAGES).map((locale) => (
              <LanguageFlag key={locale} locale={locale} />
            ))}
            {locales.length > VISIBLE_LANGUAGES ? (
              <Text tagName="span" size="xsmall" tone="subtle">
                {`+${intl.formatNumber(locales.length - VISIBLE_LANGUAGES)}`}
              </Text>
            ) : null}
          </Row>
        ) : null}
        {branchName ? (
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Badge variant="outline" />}>
              <BranchesIcon data-icon="inline-start" />
              <Text tagName="span" maxWidth="6rem" lineClamp={1} size="inherit">
                {branchName}
              </Text>
            </TooltipTrigger>
            <TooltipContent>{branchName}</TooltipContent>
          </Tooltip>
        ) : null}
      </Row>
    </PictureCard>
  );
}
