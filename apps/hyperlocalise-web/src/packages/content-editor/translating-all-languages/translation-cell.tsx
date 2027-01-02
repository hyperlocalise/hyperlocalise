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
import { contentLang } from "@/lib/i18n/content-language";
import { useEffect, useRef, type ComponentProps } from "react";
import { isComposing } from "@ui-sdk/core";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type {
  ContentEditorAllLanguagesConfig,
  ContentEditorMultilingualCellPlace,
  ContentEditorMultilingualOpenCell,
  ContentEditorSavedTranslationState,
} from "./all-languages";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { MultilingualCellRow } from "./showing-cells/cell-row";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { CharactersLeft } from "@/packages/strings/describing-strings/character-meter";
import { stringOverLimit } from "@/packages/strings/describing-strings/length-limit";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { HiddenCharacterMarks } from "@/packages/strings/showing-messages/hidden-character-marks";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { multilingualMessages as messages } from "./all-languages.messages";
import {
  cellStatus,
  cellStatusLabel,
  matchesHighlight,
  pluralFieldTakesTab,
} from "./showing-cells/cell-status";
import { ContentEditorMultilingualStatusIcon } from "./showing-cells/status-icon";

import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";
import { wordCompletionTakesKey } from "@/packages/content-editor/writing-translations/word-completion-keys";
import { ContentEditorPluralFormsGate } from "@/packages/content-editor/translating-plurals/plural-forms-gate";
import { saveMultilingualDraft } from "@/packages/content-editor/keeping-drafts/save-draft";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface ContentEditorMultilingualCellNeeds extends ContentEditorMultilingualCellPlace {
  segment: ContentEditorSegment;
  /** How many lines of text the row has room for. */
  lines: 1 | 2;
  onOpenCell?: (cell: ContentEditorMultilingualOpenCell) => void;
}

/** One string in one language: its translation, or the field to change it while it is open. */
export const ContentEditorMultilingualCell = observer(function ContentEditorMultilingualCell({
  config,
  segment,
  locale,
  pending,
  drafts,
  active,
  lines,
  highlight,
  onActivate,
  onFinish,
  onOpenTranslation,
  onOpenCell,
  saved,
  cellKey,
  completion,
}: ContentEditorMultilingualCellNeeds & {
  config: ContentEditorAllLanguagesConfig;
  saved: ContentEditorSavedTranslationState;
  /** Where the drafts keep this cell's unsaved text. */
  cellKey: string;
  /** Finishes words in the field, where the workspace has that. */
  completion?: ComponentProps<typeof ContentEditorTargetEditor>["completion"];
}) {
  const intl = useIntl();
  const draft = drafts.cells.get(cellKey);
  useEffect(() => {
    if (!active && draft && !draft.dirty && !draft.error) drafts.release(cellKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a draft is one object that changes in place
  }, [active, draft?.dirty, draft?.error, drafts]);
  // `isLocked` and `outsideTask` are for the queue's language only; other columns go by the server.
  const editable =
    config.canEdit !== false &&
    Boolean(config.onSaveTranslation) &&
    !segment.sourceReviewPending &&
    !((segment.isLocked || segment.outsideTask) && locale === segment.targetLocale);
  const openTranslation = config.onOpenTranslation ?? onOpenTranslation;
  const label = intl.formatMessage(messages.open, {
    key: segment.key,
    language: formatLocaleDisplayName(intl, locale),
  });
  useEffect(() => {
    if (active && editable && !pending && saved.data !== undefined) {
      drafts.get(cellKey, saved.data?.text ?? "");
    }
  }, [active, editable, pending, saved.data, drafts, cellKey]);
  const loadedText = saved.data === undefined ? undefined : (saved.data?.text ?? "");
  useEffect(() => {
    // Reports the open cell once its text is known, whether a click or Tab or Enter opened it.
    if (active && editable && loadedText !== undefined) {
      onOpenCell?.({ key: cellKey, text: loadedText });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reports once per opened cell, not when the callback changes
  }, [active, editable, loadedText, cellKey]);
  const save = () => {
    if (draft && editable && config.onSaveTranslation) {
      void saveMultilingualDraft(draft, (text) => config.onSaveTranslation!(segment, locale, text));
    }
  };
  const cancelled = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!active && cancelled.current) {
      buttonRef.current?.focus();
      cancelled.current = false;
    }
  }, [active]);
  if (pending || saved.isPending)
    return (
      <MultilingualCellRow>
        <Skeleton height={4} width="3/4" />
      </MultilingualCellRow>
    );
  if (saved.isError && saved.data === undefined) {
    return (
      <MultilingualCellRow>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"

                onClick={() => void saved.refetch()}
              />
            }
          >
            {intl.formatMessage(messages.retry)}
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(messages.failed)}</TooltipContent>
        </Tooltip>
      </MultilingualCellRow>
    );
  }
  const text = draft?.dirty || draft?.error ? draft.text : saved.data?.text;
  if (active && draft && editable) {
    return (
      <div
        className="absolute inset-x-1 top-1 z-30 min-h-[calc(100%-0.5rem)] rounded-md bg-background shadow-floating ring-2 ring-ring"
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          if (!cancelled.current) save();
          cancelled.current = false;
        }}
        onKeyDownCapture={(event) => {
          if (isComposing(event) || wordCompletionTakesKey(event)) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancelled.current = true;
            draft.cancel();
            onFinish();
          } else if (event.key === "Tab" && pluralFieldTakesTab(event)) {
            // Tab moves between a plural's form fields before it leaves the cell.
            return;
          } else if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
            event.preventDefault();
            event.stopPropagation();
            save();
            onFinish(event.key === "Enter" ? "down" : event.shiftKey ? "previous" : "next");
          }
        }}
      >
        <ContentEditorPresenceField segmentIds={[segment.id]} targetLocale={locale}>
          <ContentEditorPluralFormsGate
            layout="condensed"
            sourceText={segment.sourceText}
            messageFormat={segment.messageFormat}
            value={draft.text}
            maxLength={segment.maxLength}
            locale={locale}
            autoFocus
            className="px-3 py-2"
            onChange={(text) => draft.change(text)}
            renderRaw={() => (
              <ContentEditorTargetEditor
                locale={locale}
                sourceText={segment.sourceText}
                sourcePath={segment.sourcePath}
                value={draft.text}
                maxLength={segment.maxLength}
                messageFormat={segment.messageFormat}
                placeholderPatterns={segment.placeholderPatterns}
                completion={completion}
                onChange={(text) => draft.change(text)}
                compact
                inline
                autoFocus
                ariaLabel={label}
              />
            )}
          />
        </ContentEditorPresenceField>
        {draft.error ? (
          <Box
            tagName="p"
            role="alert"
            paddingX="1.5u"
            paddingY="0.5u"
            textSize="xsmall"
            textTone="critical"
          >
            {draft.error}
          </Box>
        ) : null}
        {draft.saving ? (
          <Box tagName="p" role="status" paddingX="1.5u" textSize="xsmall" textTone="subtle">
            {intl.formatMessage(messages.saving)}
          </Box>
        ) : null}
      </div>
    );
  }
  const status = cellStatus({
    text,
    status: saved.data?.status,
    isApproved: saved.data?.isApproved,
    dirty: draft?.dirty,
    error: draft?.error,
  });
  const overLimit = stringOverLimit({
    targetText: text ?? "",
    maxLength: segment.maxLength,
    messageFormat: segment.messageFormat,
  });
  const dimmed = !matchesHighlight(highlight, status, false);
  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={!editable && !openTranslation}
      data-status={status}
      className={cn(
        "relative row-span-full grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] grid-rows-subgrid gap-x-2 ps-2 pe-3 text-start text-sm transition-[opacity,background-color] hover:bg-accent-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        // Nobody can change it here, so it stays on the grey of the source.
        !editable && "bg-muted",
        !text && "text-muted-foreground",
        // oxlint-disable-next-line hyperlocalise/no-faded-content -- People asked to look at the other cells.
        dimmed && "opacity-35",
      )}
      aria-description={cellStatusLabel(intl, status)}
      onClick={() => {
        if (!editable) {
          openTranslation?.(segment, locale);
          return;
        }
        cancelled.current = false;
        drafts.get(cellKey, saved.data?.text ?? "");
        onActivate();
      }}
    >
      {/* Not an aria-label, which would hide the translation from screen readers. */}
      <VisuallyHidden>{label}</VisuallyHidden>{" "}
      <ContentEditorMultilingualStatusIcon
        status={status}
        // In the middle of the first line, at every text size.
        className="col-start-1 row-start-2 mt-[calc(0.625rem*var(--editor-text-scale,1)-0.5rem)]"
      />
      {text ? (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <span
                dir="auto"
                lang={contentLang(locale)}
                className={cn(
                  "col-start-2 row-start-2 min-w-0 self-start text-sm whitespace-pre-wrap break-words",
                  lines === 2 ? "line-clamp-2" : "line-clamp-1",
                )}
              />
            }
          >
            <MessageText
              text={text}
              source={segment.sourceText}
              placeholderPatterns={segment.placeholderPatterns}
              overLimit={overLimit}
              renderText={(piece, _key, matches) => (
                <HiddenCharacterMarks text={piece} locale={locale} matches={matches} />
              )}
            />
          </TooltipTrigger>
          <TooltipContent>{text}</TooltipContent>
        </Tooltip>
      ) : (
        <span className="col-start-2 row-start-2 min-w-0">
          <Box
            tagName="span"
            display="inline-flex"
            alignY="center"
            border="standard"
            borderStyle="dashed"
            borderRadius="standard"
            paddingX="1u"
            paddingY="0.25u"
            textSize="xsmall"
          >
            {intl.formatMessage(messages.missing)}
          </Box>
        </span>
      )}
      {draft?.saving || (overLimit > 0 && segment.maxLength && !draft?.error) ? (
        <span
          className="col-start-3 row-start-2 self-start"
          role={draft?.saving ? "status" : undefined}
        >
          {draft?.saving || !segment.maxLength ? (
            intl.formatMessage(messages.saving)
          ) : (
            <CharactersLeft count={segment.maxLength + overLimit} maxLength={segment.maxLength} />
          )}
        </span>
      ) : null}
      {draft?.error ? (
        <Tooltip>
          <TooltipTrigger
            render={<span role="alert" className="col-start-3 row-start-2 text-destructive" />}
          >
            {intl.formatMessage(messages.retry)}
          </TooltipTrigger>
          <TooltipContent>{draft.error}</TooltipContent>
        </Tooltip>
      ) : null}
    </button>
  );
});
