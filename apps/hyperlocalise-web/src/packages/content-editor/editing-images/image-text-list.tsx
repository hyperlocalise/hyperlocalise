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
import type { KeyboardEvent, ReactNode } from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { ProblemIcon } from "@/components/ui/app-icons";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { contentLang } from "@/lib/i18n/content-language";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import type {
  ImageTextRegion,
  ImageTextRegionTranslation,
} from "@/lib/projects/files/image-text-layers";
import { imageTextListMessages as messages } from "./image-text-list.messages";
import { longerThanOriginal, type ImageTextState } from "./image-text-state";
import { imageViewerMessages } from "./image-viewer.messages";
import { TextNumber } from "./text-number";

/** The kind of status of each state, also for the frames on the image. */
export const IMAGE_TEXT_STATUS = {
  outdated: "waiting",
  mismatch: "failed",
  matches: "done",
  unchecked: "queued",
} as const satisfies Record<Exclude<ImageTextState, "adapted">, StatusKind>;

/** Where one text stands: what a person has to look at has a color. */
export function ImageTextStateBadge({ state }: { state: ImageTextState }) {
  if (state === "adapted") {
    return (
      <Row spacing="0.5u" alignY="center" width="auto">
        <UnicornIcon aria-hidden className="size-3.5 shrink-0" />
        <Text tagName="span" size="xsmall" weight="medium">
          <FormattedMessage {...messages.adapted} />
        </Text>
      </Row>
    );
  }
  return (
    <StatusBadge status={IMAGE_TEXT_STATUS[state]}>
      <FormattedMessage {...messages[state]} />
    </StatusBadge>
  );
}

/** The id of the translation field of one text, to move to it from its frame on the image. */
export function imageTextFieldId(listId: string, regionId: string) {
  return `${listId}-${regionId}`;
}

export type ImageTextListProps = {
  /** Makes the ids of the fields unique. */
  id: string;
  regions: ImageTextRegion[];
  sourceLocale: string;
  targetLocale: string;
  selectedId: string | null;
  canEdit: boolean;
  disabled: boolean;
  /** Where each text stands, or null while there is no localised image to compare with. */
  stateOf: (region: ImageTextRegion) => ImageTextState | null;
  onSelect: (id: string) => void;
  onTextChange: (id: string, text: string) => void;
  onTranslationChange: (
    id: string,
    change: Partial<Pick<ImageTextRegionTranslation, "text" | "instructions">>,
  ) => void;
  /** Enter in a translation: `id` is the text after it. */
  onNext: (id: string) => void;
  /** Escape in a translation. */
  onLeave: (id: string) => void;
  /** What the agent changed in a text, under its translation. */
  agentChangeOf?: (id: string, number: number) => ReactNode;
};

/**
 * Every text of an image with its translation, beside the picture. The number of each is on its
 * frame in the picture. Nothing is folded away, so picking a text moves nothing.
 */
export function ImageTextList({
  id: listId,
  regions,
  sourceLocale,
  targetLocale,
  selectedId,
  canEdit,
  disabled,
  stateOf,
  onSelect,
  onTextChange,
  onTranslationChange,
  onNext,
  onLeave,
  agentChangeOf,
}: ImageTextListProps) {
  const intl = useIntl();

  function onTranslationKeyDown(event: KeyboardEvent, index: number) {
    if (isComposing(event.nativeEvent)) return;
    if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      onNext(regions[(index + 1) % regions.length]!.id);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      onLeave(regions[index]!.id);
    }
  }

  return (
    <ViewOnlyFields when={!canEdit}>
      <Box tagName="ol" role="list">
        {regions.map((region, index) => {
          const number = index + 1;
          const translation = region.translations[targetLocale];
          const state = stateOf(region);
          const inImage = state === "mismatch" ? translation?.targetText : undefined;
          const longer = longerThanOriginal(region.text, translation?.text ?? "");
          const isSelected = region.id === selectedId;
          return (
            <Box
              key={region.id}
              tagName="li"
              aria-current={isSelected || undefined}
              background={isSelected ? "primary" : "transparent"}
              border="bottom"
              borderTone="faint"
              paddingX="1u"
              paddingY="1.5u"
              onFocus={() => {
                if (!isSelected) onSelect(region.id);
              }}
            >
              <Rows spacing="1u">
                {/* Lines up with the text inside the fields. */}
                <Box paddingX="1u">
                  <Row spacing="1u" alignX="spaceBetween" alignY="center">
                    <TextNumber state={state} mayNotFit={longer !== null} isPicked={isSelected}>
                      {intl.formatNumber(number)}
                    </TextNumber>
                    {state ? <ImageTextStateBadge state={state} /> : null}
                  </Row>
                </Box>
                <Textarea
                  variant="inline"
                  minHeight="line"
                  aria-label={intl.formatMessage(messages.sourceText, { index: number })}
                  lang={contentLang(sourceLocale)}
                  dir="auto"
                  maxHeight="medium"
                  placeholder={intl.formatMessage(messages.sourceTextMissing)}
                  value={region.text}
                  maxLength={4000}
                  disabled={disabled}
                  onChange={(event) => onTextChange(region.id, event.target.value)}
                />
                <Textarea
                  id={imageTextFieldId(listId, region.id)}
                  size="compact"
                  maxHeight="medium"
                  minHeight="line"
                  aria-label={intl.formatMessage(messages.replacement, {
                    index: number,
                    locale: targetLocale,
                  })}
                  lang={contentLang(targetLocale)}
                  dir="auto"
                  value={translation?.text ?? ""}
                  maxLength={4000}
                  disabled={disabled}
                  placeholder={intl.formatMessage(imageViewerMessages.replacementHint)}
                  onChange={(event) => onTranslationChange(region.id, { text: event.target.value })}
                  onKeyDown={(event) => onTranslationKeyDown(event, index)}
                />
                {agentChangeOf?.(region.id, number)}
                {inImage ? (
                  <Box paddingX="1u">
                    <Text size="small">
                      <FormattedMessage
                        {...messages.inImage}
                        values={{
                          text: () => (
                            <Text
                              key="text"
                              tagName="span"
                              size="inherit"
                              weight="semibold"
                              lang={contentLang(targetLocale)}
                            >
                              <MessageText text={inImage} />
                            </Text>
                          ),
                        }}
                      />
                    </Text>
                  </Box>
                ) : null}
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
                {canEdit || translation?.instructions ? (
                  <Textarea
                    variant="inline"
                    minHeight="line"
                    aria-label={intl.formatMessage(messages.instructions, {
                      index: number,
                      locale: targetLocale,
                    })}
                    lang=""
                    dir="auto"
                    maxHeight="medium"
                    value={translation?.instructions ?? ""}
                    maxLength={2000}
                    disabled={disabled}
                    placeholder={intl.formatMessage(messages.instructionsHint)}
                    onChange={(event) =>
                      onTranslationChange(region.id, { instructions: event.target.value })
                    }
                  />
                ) : null}
              </Rows>
            </Box>
          );
        })}
      </Box>
    </ViewOnlyFields>
  );
}

/** How many texts need a person, for the title above the list. */
export function ImageTextSummary({ states }: { states: (ImageTextState | null)[] }) {
  const count = (state: ImageTextState) => states.filter((each) => each === state).length;
  return (["mismatch", "outdated"] as const).map((state) =>
    count(state) > 0 ? (
      <StatusBadge key={state} status={IMAGE_TEXT_STATUS[state]}>
        <FormattedMessage {...messages[`${state}Count`]} values={{ count: count(state) }} />
      </StatusBadge>
    ) : null,
  );
}

/** The keys that work in a translation field. */
export function ImageTextKeys() {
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
