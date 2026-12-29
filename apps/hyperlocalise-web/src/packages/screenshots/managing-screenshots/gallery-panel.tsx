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
import type { ReactNode } from "react";
import {
  ArrowsOutSimpleIcon,
  CaretDownIcon,
  CaretUpIcon,
  LinkIcon,
  PlayIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PictureFrame } from "@/components/ui/picture-card";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SidePanel, useRoomBeside } from "@/components/ui/side-panel";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import { mediaTime } from "@/lib/primitives/media/media-time";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";
import {
  GALLERY_KIND_FILES,
  galleryItemName,
  type GalleryItem,
  type GalleryString,
} from "@/packages/screenshots/describing-screenshots/gallery";
import {
  captureChoiceOf,
  groupProjectCaptures,
  selectCapture,
  type ProjectCaptureChoice,
} from "@/packages/screenshots/managing-captures/capture-groups";
import { CaptureFailureNotice } from "@/packages/screenshots/managing-captures/capture-problems";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { GalleryItemWork } from "./gallery-card";
import { galleryItemOrigin, galleryItemDate, galleryItemPicture } from "./gallery-labels";
import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

export const GALLERY_NEXT_KEY = "j";
export const GALLERY_PREVIOUS_KEY = "k";

export type GalleryPanelProps = {
  item: GalleryItem;
  /** Every capture of the screen, once they have loaded. */
  captures: ProjectCapture[];
  /** The one of them that shows. Null for a screenshot. */
  capture: ProjectCapture | null;
  onCaptureChange: (capture: ProjectCapture) => void;
  /** Leave it out for an item whose strings nobody can list. */
  strings?: {
    /** Undefined while they load. */
    items: GalleryString[] | undefined;
    isError: boolean;
    onRetry: () => void;
  };
  canChange: boolean;
  /** Opens the picture, the page or the video at full size. */
  onOpenFull?: () => void;
  /** Opens the list where each place of a page gets its string. */
  onChooseStrings?: () => void;
  onReplace?: () => void;
  menu: ReactNode;
  /** Slides in when a pointer opened it. */
  glides?: boolean;
  onMove: (step: -1 | 1) => void;
  canMove: { previous: boolean; next: boolean };
  onClose: () => void;
};

/** One image, web page or video beside the gallery: a larger picture and the strings on it. */
export function GalleryPanel(props: GalleryPanelProps) {
  const intl = useIntl();
  const name = galleryItemName(props.item) || intl.formatMessage(messages.untitled);
  return (
    <SidePanel
      label={name}
      open
      onClose={props.onClose}
      ownHeader
      layout="card"
      glides={props.glides}
    >
      <PanelContent {...props} name={name} />
    </SidePanel>
  );
}

function PanelContent({
  item,
  name,
  captures,
  capture,
  onCaptureChange,
  strings,
  canChange,
  onOpenFull,
  onChooseStrings,
  onReplace,
  menu,
  onMove,
  canMove,
  onClose,
}: GalleryPanelProps & { name: string }) {
  const intl = useIntl();
  const beside = useRoomBeside();
  const latest = capture?.latest ?? null;
  const picture = capture
    ? { src: latest?.thumbnailUrl ?? null, isVideo: item.kind === "video" }
    : galleryItemPicture(item);
  const facts = [
    galleryItemOrigin(item, intl),
    formatRelativeTimestamp(latest?.uploadedAt ?? galleryItemDate(item), intl, undefined, {
      inSentence: true,
    }),
    latest ? intl.formatMessage(messages.panelVersion, { version: latest.revision }) : null,
    latest?.durationMs ? mediaTime(latest.durationMs / 1000) : null,
  ].filter(Boolean);
  const buttons =
    onOpenFull || (canChange && onReplace) ? (
      <Box paddingX="1.5u" paddingY="1u">
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {onOpenFull ? (
            <Button size="sm" variant="outline" onClick={onOpenFull}>
              {item.kind === "video" ? <PlayIcon /> : <ArrowsOutSimpleIcon />}
              <FormattedMessage
                {...(item.kind === "video"
                  ? messages.panelPlay
                  : item.type === "screenshot" && canChange
                    ? messages.tagStrings
                    : messages.panelFullSize)}
              />
            </Button>
          ) : null}
          {canChange && onReplace ? (
            <Button size="sm" variant="outline" onClick={onReplace}>
              <FormattedMessage {...messages.panelReplace} />
            </Button>
          ) : null}
        </Row>
      </Box>
    ) : null;

  return (
    <>
      <Box border="bottom" paddingX="1.5u" paddingY="1u">
        <Row spacing="1u" alignY="center">
          <FileKindIcon path={GALLERY_KIND_FILES[item.kind]} />
          <Column>
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={<Title tagName="h2" typographyRole="card-title" lineClamp={1} />}
              >
                {name}
              </TooltipTrigger>
              <TooltipContent>{name}</TooltipContent>
            </Tooltip>
          </Column>
          <Box display="flex" flexSize="fixed">
            {menu}
            <PanelButton
              label={intl.formatMessage(messages.panelPrevious)}
              keys={GALLERY_PREVIOUS_KEY}
              disabled={!canMove.previous}
              onClick={() => onMove(-1)}
            >
              <CaretUpIcon />
            </PanelButton>
            <PanelButton
              label={intl.formatMessage(messages.panelNext)}
              keys={GALLERY_NEXT_KEY}
              disabled={!canMove.next}
              onClick={() => onMove(1)}
            >
              <CaretDownIcon />
            </PanelButton>
            <PanelButton label={intl.formatMessage(messages.panelClose)} onClick={onClose}>
              <XIcon />
            </PanelButton>
          </Box>
        </Row>
      </Box>
      {/* Beside the list the panel can run past the fold, so its actions come first. In the sheet
          they stay at the bottom, near the thumb. */}
      {beside && buttons ? <Box border="bottom">{buttons}</Box> : null}
      <Box flexSize="fill" overflow="scrollY" padding="1.5u">
        <Rows spacing="1.5u">
          <PictureFrame
            {...picture}
            openLabel={intl.formatMessage(messages.openViewer, { name })}
            onOpen={onOpenFull}
          />
          {capture ? (
            <CaptureChoices captures={captures} shown={capture} onChange={onCaptureChange} />
          ) : null}
          <Rows spacing="0.5u">
            <GalleryItemWork item={item} />
            <Text size="xsmall" tone="subtle">
              {facts.join(" · ")}
            </Text>
          </Rows>
          {capture?.failure ? (
            <CaptureFailureNotice capture={capture} problems={capture.failure.problems} />
          ) : null}
          {strings ? (
            <PanelStrings {...strings} canChange={canChange} onChoose={onChooseStrings} />
          ) : null}
        </Rows>
      </Box>
      {!beside && buttons ? <Box border="top">{buttons}</Box> : null}
    </>
  );
}

/** The sizes, themes and languages of a screen. What has only one is left out. */
function CaptureChoices({
  captures,
  shown,
  onChange,
}: {
  captures: ProjectCapture[];
  shown: ProjectCapture;
  onChange: (capture: ProjectCapture) => void;
}) {
  const [group] = groupProjectCaptures(captures);
  if (!group || captures.length < 2) return null;
  const choice = captureChoiceOf(shown);
  const choose = (field: keyof ProjectCaptureChoice) => (value: string) => {
    const next = selectCapture(group, { ...choice, [field]: value }, field);
    if (next) onChange(next);
  };
  return (
    <Rows spacing="1u">
      <ChoiceRow
        label={messages.panelSize}
        options={group.viewports}
        value={choice.viewport}
        onChange={choose("viewport")}
      />
      <ChoiceRow
        label={messages.panelTheme}
        options={group.variants}
        value={choice.variant}
        onChange={choose("variant")}
      />
      <ChoiceRow
        label={messages.panelLanguage}
        options={group.locales}
        renderOption={(locale) => <Language locale={locale} show="code" />}
        value={choice.locale}
        onChange={choose("locale")}
      />
    </Rows>
  );
}

function ChoiceRow({
  label,
  options,
  value,
  onChange,
  renderOption,
}: {
  label: MessageDescriptor;
  options: string[];
  /** What people see for an option, when it is more than its text. */
  renderOption?: (option: string) => ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  if (options.length < 2) return null;
  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <Column tagName="span" width="4.5rem" alignY="center" textSize="xsmall" textTone="subtle">
        <FormattedMessage {...label} />
      </Column>
      <SegmentedControl
        size="compact"
        variant="outline"
        aria-label={intl.formatMessage(label)}
        value={value}
        onValueChange={onChange}
      >
        {options.map((option) => (
          <SegmentedControlItem key={option} value={option}>
            {renderOption ? renderOption(option) : option}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </Row>
  );
}

function PanelStrings({
  items,
  isError,
  onRetry,
  canChange,
  onChoose,
}: NonNullable<GalleryPanelProps["strings"]> & {
  canChange: boolean;
  onChoose?: () => void;
}) {
  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <Title tagName="h3" typographyRole="group-title">
          <FormattedMessage {...messages.panelStrings} />
        </Title>
        {canChange && onChoose && items?.length ? (
          <Button size="xs" variant="ghost" onClick={onChoose}>
            <FormattedMessage {...messages.panelChange} />
          </Button>
        ) : null}
      </Row>
      {isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.panelLoadFailed} />}
          onRetry={onRetry}
        />
      ) : !items ? (
        <LoadingRows />
      ) : items.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.panelNoStrings} />
        </Text>
      ) : (
        <List variant="divided" density="compact">
          {items.map((string) => (
            <ListItem key={string.id}>
              <PanelString string={string} onChoose={canChange ? onChoose : undefined} />
            </ListItem>
          ))}
        </List>
      )}
    </Rows>
  );
}

function PanelString({ string, onChoose }: { string: GalleryString; onChoose?: () => void }) {
  const needsString = string.state === "choose";
  return (
    <Row spacing="1u" alignY="center">
      <Column>
        {needsString ? (
          <Text size="small" weight="medium" tone="warn">
            {string.candidateCount ? (
              <FormattedMessage
                {...messages.panelCandidates}
                values={{ count: string.candidateCount }}
              />
            ) : (
              <FormattedMessage {...messages.panelNoString} />
            )}
          </Text>
        ) : (
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text lineClamp={1} size="small" />}>
              <MessageText text={string.text} />
            </TooltipTrigger>
            <TooltipContent>{string.text}</TooltipContent>
          </Tooltip>
        )}
        <Text lineClamp={1} font="mono" size="xsmall" tone="subtle">
          {string.time ? `${string.time} · ` : ""}
          {string.key}
        </Text>
      </Column>
      {string.state === "review" ? (
        <Box tagName="span" display="inline-flex" spacing="0.5u" alignY="center" flexSize="fixed">
          <StatusDot tone="warning" />
          <Text tagName="span" size="xsmall" weight="medium" tone="warn">
            <FormattedMessage {...messages.panelToReview} />
          </Text>
        </Box>
      ) : needsString && onChoose ? (
        <Button size="xs" variant="outline" onClick={onChoose}>
          <LinkIcon />
          <FormattedMessage {...messages.panelChoose} />
        </Button>
      ) : null}
    </Row>
  );
}

function PanelButton({
  label,
  keys,
  disabled,
  onClick,
  children,
}: {
  label: string;
  keys?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={label}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {keys ? <Shortcut keys={keys} /> : null}
      </TooltipContent>
    </Tooltip>
  );
}
