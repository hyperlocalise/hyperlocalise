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
import { isComposing } from "@ui-sdk/core";
import { useEffect, useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { RelativeTime } from "@/components/ui/relative-time";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { SteadyLabel } from "@/components/ui/steady-label";
import { Text, Title } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";
import { highlightTmDifferences } from "@/packages/content-editor/reusing-translations/tm-differences";
import {
  HiddenCharacterMarks,
  ShowSpacesProvider,
} from "@/packages/strings/showing-messages/hidden-character-marks";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { MemoryEntryOrigin } from "../describing-entries/memory-entry-origin";
import { MemoryEntryReviewBadge } from "../describing-entries/memory-entry-review";
import {
  approvedCount,
  archivedBy,
  differsInSpaces,
  KEEP_ALL,
  type Choice,
  type DifferingText,
  type DifferingTranslation,
} from "./differing-texts";
import { textQuestionMessages as messages } from "./text-question.messages";

/** A longer text gets lines of its own above the question. */
const LONGEST_IN_QUESTION = 60;

/** Why a translation is chosen already, or how to choose when none is. */
function Reason({ text, choice }: { text: DifferingText; choice: Choice | undefined }) {
  const count = text.translations.length;
  const approved = approvedCount(text);
  if (choice === KEEP_ALL) return <FormattedMessage {...messages.keptAll} values={{ count }} />;
  if (choice) return <FormattedMessage {...messages.keptOne} />;
  if (approved === 1) return <FormattedMessage {...messages.ourPick} />;
  if (approved === 0) {
    return <FormattedMessage {...messages.noneApproved} values={{ count }} />;
  }
  return approved === count && count > 2 ? (
    <FormattedMessage {...messages.allApproved} values={{ count }} />
  ) : (
    <FormattedMessage {...messages.severalApproved} values={{ count: approved }} />
  );
}

function TranslationFacts({ translation }: { translation: DifferingTranslation }) {
  const { entry, entryCount, suggestedCount, createdByName } = translation;
  return (
    <Row
      tagName="span"
      spacing="1.5u"
      spacingY="0.5u"
      wrap="wrap"
      alignY="center"
      constrainChildren={false}
    >
      <MemoryEntryReviewBadge status={entry.reviewStatus} />
      <Row
        tagName="span"
        spacing="0.5u"
        spacingY="0"
        wrap="wrap"
        alignY="center"
        width="auto"
        constrainChildren={false}
      >
        <MemoryEntryOrigin origin={entry.provenance} />
        {createdByName ? (
          <FormattedMessage {...messages.writtenBy} values={{ name: createdByName }} />
        ) : null}
      </Row>
      <FormattedMessage
        {...(suggestedCount === 0 ? messages.neverSuggested : messages.suggested)}
        values={{ count: suggestedCount }}
      />
      <RelativeTime value={entry.updatedAt} />
      {entryCount > 1 ? (
        <FormattedMessage {...messages.entries} values={{ count: entryCount }} />
      ) : entry.externalKey ? (
        <Text tagName="span" size="inherit" font="mono" breakBehavior="anywhere">
          {entry.externalKey}
        </Text>
      ) : null}
    </Row>
  );
}

/** Asks which of the translations of a text a memory should suggest. */
export function TextQuestion({
  text,
  choice,
  marked,
  byPointer,
  onMark,
  onMoveMark,
  onDecide,
  onSkip,
}: {
  text: DifferingText;
  /** What people chose before, when they open the text again. */
  choice: Choice | undefined;
  marked: Choice | null;
  /** Whether a pointer brought the text, which then fades in. */
  byPointer: boolean;
  onMark: (choice: Choice) => void;
  onMoveMark: (step: 1 | -1) => void;
  onDecide: (choice: Choice, byPointer: boolean) => void;
  /** Left out when no other text is left. */
  onSkip?: (byPointer: boolean) => void;
}) {
  const intl = useIntl();
  const count = text.translations.length;
  const kept = marked === KEEP_ALL ? null : marked;
  const archives = archivedBy(text, kept ?? undefined);
  const showsSpaces = differsInSpaces(text);
  const comparedTo = text.translations.find(({ entry }) => entry.id === kept);

  // The next question takes focus, so screen readers say it and the keys go on working.
  const questionRef = useRef<HTMLSpanElement>(null);
  const shownId = useRef(text.id);
  useEffect(() => {
    if (shownId.current === text.id) return;
    shownId.current = text.id;
    questionRef.current?.focus();
  }, [text.id]);

  useShortcutGroup({
    id: "choose-translations",
    label: intl.formatMessage(messages.shortcuts),
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: [
      {
        id: "choose-down",
        label: intl.formatMessage(messages.chooseDown),
        keys: "arrowdown",
        run: () => onMoveMark(1),
      },
      {
        id: "choose-up",
        label: intl.formatMessage(messages.chooseUp),
        keys: "arrowup",
        run: () => onMoveMark(-1),
      },
      {
        id: "choose-keep",
        label: intl.formatMessage(messages.keepShortcut),
        keys: "enter",
        run: () => {
          if (kept) onDecide(kept, false);
        },
      },
      {
        id: "choose-keep-all",
        label: intl.formatMessage(messages.keepAllShortcut),
        keys: "b",
        run: () => onDecide(KEEP_ALL, false),
      },
      ...(onSkip
        ? [
            {
              id: "choose-skip",
              label: intl.formatMessage(messages.skip),
              keys: "s",
              run: () => onSkip(false),
            },
          ]
        : []),
    ],
  });

  const source: ReactNode = (
    <Text tagName="span" size="inherit" lang={contentLang(text.sourceLocale)} dir="auto">
      <MessageText text={text.sourceText} />
    </Text>
  );
  const isLong = text.sourceText.length > LONGEST_IN_QUESTION;

  return (
    <Box border="standard" borderRadius="large" padding={{ base: "2u", small: "4u" }}>
      <Rows spacing="3u">
        <Box key={text.id} entrance={byPointer ? "fade" : undefined}>
          <Rows spacing="3u">
            <Rows spacing="1u">
              <Text size="small" tone="subtle">
                <Language locale={text.targetLocale} />
              </Text>
              {isLong ? (
                <Text breakBehavior="anywhere" preserveWhitespace>
                  {source}
                </Text>
              ) : null}
              <Rows spacing="0.5u">
                <Title tagName="h2" typographyRole="section-title" breakBehavior="anywhere">
                  {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- Title takes no ref, and focus goes here. */}
                  <span ref={questionRef} tabIndex={-1} className="outline-none">
                    <FormattedMessage
                      {...(isLong ? messages.questionLong : messages.question)}
                      values={{ text: source }}
                    />
                  </span>
                </Title>
                <Text size="small" tone="subtle">
                  <Reason text={text} choice={choice} />
                </Text>
              </Rows>
            </Rows>
            <RadioGroup
              variant="card"
              animated={false}
              aria-label={intl.formatMessage(messages.translations)}
              value={kept}
              onValueChange={onMark}
              onKeyDownCapture={(event) => {
                // On a focused radio Enter would only press the radio, after a click on it.
                if (event.key !== "Enter" || !kept || isComposing(event.nativeEvent)) return;
                event.preventDefault();
                event.stopPropagation();
                onDecide(kept, false);
              }}
            >
              {text.translations.map((translation) => {
                const { id, targetText } = translation.entry;
                return (
                  <RadioGroupItem
                    key={id}
                    value={id}
                    description={<TranslationFacts translation={translation} />}
                  >
                    <Text
                      tagName="span"
                      size="inherit"
                      lang={contentLang(text.targetLocale)}
                      dir="auto"
                      breakBehavior="anywhere"
                      preserveWhitespace
                    >
                      {showsSpaces ? (
                        <ShowSpacesProvider value>
                          <MessageText
                            text={targetText}
                            source={text.sourceText}
                            renderText={(piece, key) => (
                              <HiddenCharacterMarks
                                key={key}
                                text={piece}
                                locale={text.targetLocale}
                              />
                            )}
                          />
                        </ShowSpacesProvider>
                      ) : comparedTo && comparedTo !== translation ? (
                        highlightTmDifferences(
                          targetText,
                          comparedTo.entry.targetText,
                          text.targetLocale,
                        )
                      ) : (
                        <MessageText text={targetText} source={text.sourceText} />
                      )}
                    </Text>
                  </RadioGroupItem>
                );
              })}
            </RadioGroup>
          </Rows>
        </Box>
        <Rows spacing="1.5u">
          <Row spacing="1u" wrap="wrap" alignY="center" constrainChildren={false}>
            <Button
              disabled={!kept}
              onClick={(event) => {
                if (kept) onDecide(kept, event.detail > 0);
              }}
            >
              <SteadyLabel shown={kept ? 1 : 0}>
                <FormattedMessage {...messages.pickOne} />
                <FormattedMessage
                  {...messages.keep}
                  values={{ count: kept ? archives : count - 1 }}
                />
              </SteadyLabel>
              <Shortcut keys="enter" tone="onPrimary" hideBelow="small" />
            </Button>
            <Button variant="outline" onClick={(event) => onDecide(KEEP_ALL, event.detail > 0)}>
              <FormattedMessage {...messages.keepAll} values={{ count }} />
              <Shortcut keys="b" hideBelow="small" />
            </Button>
            {onSkip ? (
              <Button variant="quiet" onClick={(event) => onSkip(event.detail > 0)}>
                <FormattedMessage {...messages.skip} />
                <Shortcut keys="s" hideBelow="small" />
              </Button>
            ) : null}
          </Row>
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.effect} values={{ count: count - 1 }} />
          </Text>
        </Rows>
      </Rows>
    </Box>
  );
}
