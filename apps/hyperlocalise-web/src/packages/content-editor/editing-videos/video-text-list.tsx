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
import type { KeyboardEvent } from "react";
import { announce, isComposing } from "@ui-sdk/core";
import { TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProblemIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { contentLang } from "@/lib/i18n/content-language";
import { mediaTime } from "@/lib/primitives/media/media-time";
import type { VideoTextElement } from "@/lib/projects/files/video-refinements";
import {
  ImageTextStateBadge,
  imageTextFieldId,
} from "@/packages/content-editor/editing-images/image-text-list";
import { imageTextListMessages } from "@/packages/content-editor/editing-images/image-text-list.messages";
import {
  longerThanOriginal,
  type ImageTextState,
} from "@/packages/content-editor/editing-images/image-text-state";
import { videoTextListMessages as messages } from "./video-text-list.messages";
import { isAtMoment } from "./video-text-state";
import { videoWorkspaceMessages } from "./video-workspace.messages";

/** The id of the field with the original of one text, to move to it when people add a text. */
export function videoSourceFieldId(listId: string, elementId: string) {
  return `${imageTextFieldId(listId, elementId)}-source`;
}

const elementKey = (element: VideoTextElement) => element.id;

export type VideoTextListProps = {
  /** Makes the ids of the fields unique. */
  id: string;
  /** In time order: the number of each is on its frame and on the timeline. */
  elements: VideoTextElement[];
  sourceLocale: string;
  targetLocale: string;
  selectedId: string | null;
  /** Where the video stands, in seconds. */
  time: number;
  disabled: boolean;
  /** Where each text stands, or null while there is no translated video to compare with. */
  stateOf: (element: VideoTextElement) => ImageTextState | null;
  /** People moved to this text: the video goes to its moment. */
  onSelect: (id: string) => void;
  onChange: (id: string, change: Partial<VideoTextElement>) => void;
  onRemove: (id: string) => void;
  onRestore: (element: VideoTextElement, index: number) => void;
  /** Enter in a translation: `id` is the text after it. */
  onNext: (id: string) => void;
  /** Escape in a translation. */
  onLeave: (id: string) => void;
};

/**
 * Every text of a video with its translation, beside the video. Nothing is folded away, so picking
 * a text moves nothing.
 */
export function VideoTextList({
  id: listId,
  elements,
  sourceLocale,
  targetLocale,
  selectedId,
  time,
  disabled,
  stateOf,
  onSelect,
  onChange,
  onRemove,
  onRestore,
  onNext,
  onLeave,
}: VideoTextListProps) {
  const intl = useIntl();
  const removed = useRemovedRow(elements, elementKey);

  function onTranslationKeyDown(event: KeyboardEvent, index: number) {
    if (isComposing(event.nativeEvent)) return;
    if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      onNext(elements[(index + 1) % elements.length]!.id);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      onLeave(elements[index]!.id);
    }
  }

  return (
    <Box tagName="ol" role="list">
      {removed.rows.map((element, row) => {
        const mark = removed.markAt(element.id);
        if (mark) {
          return (
            <Box
              key={element.id}
              tagName="li"
              border="bottom"
              borderTone="faint"
              paddingX="2u"
              paddingY="1u"
            >
              <Row spacing="1u" alignX="spaceBetween" alignY="center">
                {mark}
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => {
                    onRestore(element, row);
                    removed.clear();
                    announce(intl.formatMessage(doneMarkMessages.restored));
                  }}
                >
                  <FormattedMessage {...doneMarkMessages.undo} />
                </Button>
              </Row>
            </Box>
          );
        }
        const index = elements.indexOf(element);
        const number = index + 1;
        const state = stateOf(element);
        const isSelected = element.id === selectedId;
        const timecode = mediaTime(element.timestamp, { tenths: true });
        const longer = element.keepOriginal
          ? null
          : longerThanOriginal(element.text, element.replacement);
        const keepId = `${listId}-${element.id}-keep`;
        return (
          <Box
            key={element.id}
            tagName="li"
            aria-current={isSelected || undefined}
            background={isSelected ? "primary" : "transparent"}
            border="bottom"
            borderTone="faint"
            paddingX="1u"
            paddingY="1.5u"
            onFocus={(event) => {
              // Only on the way in: moving between the fields of one text leaves the video alone.
              if (!event.currentTarget.contains(event.relatedTarget)) onSelect(element.id);
            }}
          >
            <Rows spacing="1u">
              <Box paddingStart="1u">
                <Row spacing="1u" alignY="center">
                  <Badge
                    variant={isAtMoment(element, time) ? "default" : "secondary"}
                    size="sm"
                    numeric="tabular"
                  >
                    {intl.formatNumber(number)}
                  </Badge>
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={intl.formatMessage(messages.goTo, {
                      index: number,
                      time: timecode,
                    })}
                    onClick={() => onSelect(element.id)}
                  >
                    <Text tagName="span" size="inherit" numeric="tabular">
                      {timecode}
                    </Text>
                  </Button>
                  <Box pushToEnd display="flex" alignY="center" spacing="0.5u">
                    {state ? <ImageTextStateBadge state={state} /> : null}
                    <EditOnly>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        tone="critical-on-hover"
                        disabled={disabled}
                        aria-label={intl.formatMessage(messages.remove, { index: number })}
                        onClick={() => {
                          removed.remove(element, intl.formatMessage(doneMarkMessages.removed), {
                            canUndo: true,
                          });
                          onRemove(element.id);
                        }}
                      >
                        <TrashIcon />
                      </Button>
                    </EditOnly>
                  </Box>
                </Row>
              </Box>
              <Textarea
                id={videoSourceFieldId(listId, element.id)}
                variant="inline"
                minHeight="line"
                maxHeight="medium"
                aria-label={intl.formatMessage(imageTextListMessages.sourceText, { index: number })}
                lang={contentLang(sourceLocale)}
                dir="auto"
                maxLength={4000}
                placeholder={intl.formatMessage(messages.emptySource)}
                value={element.text}
                disabled={disabled}
                onChange={(event) => onChange(element.id, { text: event.target.value })}
              />
              {element.keepOriginal ? null : (
                <Textarea
                  id={imageTextFieldId(listId, element.id)}
                  size="compact"
                  minHeight="line"
                  maxHeight="medium"
                  aria-label={intl.formatMessage(imageTextListMessages.replacement, {
                    index: number,
                    locale: targetLocale,
                  })}
                  lang={contentLang(targetLocale)}
                  dir="auto"
                  maxLength={4000}
                  placeholder={intl.formatMessage(videoWorkspaceMessages.replacementHint)}
                  value={element.replacement}
                  disabled={disabled}
                  onChange={(event) => onChange(element.id, { replacement: event.target.value })}
                  onKeyDown={(event) => onTranslationKeyDown(event, index)}
                />
              )}
              {longer === null ? null : (
                <Box paddingX="1u">
                  <Row spacing="0.5u" alignY="start">
                    <ProblemIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                    <Text size="small">
                      <FormattedMessage
                        {...messages.longer}
                        values={{ percent: intl.formatNumber(longer, { style: "percent" }) }}
                      />
                    </Text>
                  </Row>
                </Box>
              )}
              <Box paddingX="1u">
                <Row spacing="1u" alignY="center">
                  <Switch
                    id={keepId}
                    size="sm"
                    checked={element.keepOriginal}
                    disabled={disabled}
                    onCheckedChange={(keepOriginal) => onChange(element.id, { keepOriginal })}
                  />
                  <label htmlFor={keepId} className="text-sm">
                    <FormattedMessage {...videoWorkspaceMessages.keep} />
                  </label>
                </Row>
              </Box>
            </Rows>
          </Box>
        );
      })}
    </Box>
  );
}

/** The keys that work in a translation field. */
export function VideoTextKeys() {
  return (
    <Text size="xsmall" tone="subtle">
      <FormattedMessage
        {...messages.keys}
        values={{
          enter: () => <Kbd key="enter">↵</Kbd>,
          newLine: () => (
            <KbdGroup key="newLine">
              <Kbd>⇧</Kbd>
              <Kbd>↵</Kbd>
            </KbdGroup>
          ),
          escape: () => <Kbd key="escape">Esc</Kbd>,
        }}
      />
    </Text>
  );
}
