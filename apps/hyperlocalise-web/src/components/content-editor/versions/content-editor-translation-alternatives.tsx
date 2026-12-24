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
import { CheckIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useEffect, useRef } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import { isContentEditorSegmentReadOnly } from "@/components/content-editor/shared/content-editor-segment-read-only";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";

import type { ContentEditorTranslationVersions } from "./content-editor-translation-versions-context";
import { contentEditorTranslationVersionsMessages as messages } from "./content-editor-translation-versions.messages";
import {
  useDeleteTranslationAlternative,
  useKeepTranslationAlternative,
  useTranslationAlternatives,
} from "./use-translation-alternatives";

/**
 * The other translations kept for a string, to pick one. Shows nothing while there are none:
 * the string's menu adds the first. Render it with the string's id as its `key`.
 */
export const ContentEditorTranslationAlternatives = observer(
  function ContentEditorTranslationAlternatives({
    segment,
    versions,
    onUse,
  }: {
    segment: ContentEditorSegment;
    versions: ContentEditorTranslationVersions;
    onUse: (text: string) => void;
  }) {
    const intl = useIntl();
    const { targetText, targetLocale } = segment;
    const alternatives = useTranslationAlternatives(versions, segment);
    const keep = useKeepTranslationAlternative(versions, segment);
    const remove = useDeleteTranslationAlternative(versions, segment);
    const liveText = useRef<string | null>(targetText);
    useEffect(() => {
      liveText.current = targetText;
      return () => {
        liveText.current = null;
      };
    }, [targetText]);

    if (alternatives.isError) {
      return (
        <Row role="alert" spacing="1u" alignY="center" textSize="xsmall">
          <FormattedMessage {...messages.alternativesLoadError} />
          <Button size="xs" variant="outline" onClick={() => void alternatives.refetch()}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </Row>
      );
    }
    const items = alternatives.data ?? [];
    if (items.length === 0) return null;

    const canEdit = versions.canEdit && !isContentEditorSegmentReadOnly(segment);
    const isKept = items.some((alternative) => alternative.text === targetText);
    const canKeep = canEdit && !isKept && targetText.trim() !== "";

    /** Nothing is lost by trying one: the text it replaces joins the list first. */
    const pick = async (text: string) => {
      if (canKeep) {
        try {
          await keep.mutateAsync(targetText);
        } catch {
          return;
        }
        // The person typed on, or opened another string, while it was being kept.
        if (liveText.current !== targetText) return;
      }
      onUse(text);
    };

    return (
      <Box
        tagName="section"
        borderRadius="medium"
        background="faint"
        paddingX="1.5u"
        paddingY="1u"
        aria-label={intl.formatMessage(messages.alternatives)}
        data-translation-alternatives=""
      >
        <Rows spacing="1u">
          <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap">
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.alternatives} />
            </Text>
            {canKeep ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                pending={keep.isPending}
                onClick={() => keep.mutate(targetText)}
              >
                <PlusIcon className="size-3" aria-hidden />
                <FormattedMessage {...messages.keepCurrent} />
              </Button>
            ) : null}
          </Row>
          <List spacing="1u">
            {items.map((alternative, index) => {
              const position = index + 1;
              const isInUse = alternative.text === targetText;
              return (
                <Box tagName="li" key={alternative.id}>
                  <Text size="editor" dir="auto" lang={targetLocale} wrapStyle="pretty">
                    {formatInternalMarkupForDisplay(alternative.text)}
                  </Text>
                  <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                    <Text tagName="span" size="xsmall" tone="subtle">
                      {alternative.author.displayName} ·{" "}
                      <RelativeTime value={alternative.createdAt} />
                    </Text>
                    <Row spacing="0.5u" alignY="center" pushToEnd width="auto">
                      {isInUse ? (
                        <Badge variant="success">
                          <FormattedMessage {...messages.inUse} />
                        </Badge>
                      ) : canEdit ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={keep.isPending}
                          aria-label={intl.formatMessage(messages.useAlternativeLabel, {
                            position,
                          })}
                          onClick={() => void pick(alternative.text)}
                        >
                          <CheckIcon className="size-3" aria-hidden />
                          <FormattedMessage {...messages.useAlternative} />
                        </Button>
                      ) : null}
                      {alternative.canDelete ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={remove.isPending}
                          aria-label={intl.formatMessage(messages.deleteAlternativeLabel, {
                            position,
                          })}
                          onClick={() => remove.mutate(alternative)}
                        >
                          <TrashIcon className="size-3" aria-hidden />
                        </Button>
                      ) : null}
                    </Row>
                  </Row>
                </Box>
              );
            })}
          </List>
        </Rows>
      </Box>
    );
  },
);
