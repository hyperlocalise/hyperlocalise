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
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StatusPanelPropertyActions, StatusPanelPropertyField } from "@/components/ui/status-panel";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { contentEditorKeyDetailsMessages } from "@/components/content-editor/intelligence/content-editor-key-details.messages";
import { useUndoToast } from "@/components/content-editor/intelligence/use-undo-toast";

import { ContentEditorCharacterMeter } from "./content-editor-character-meter";

const MAX_SEGMENT_LENGTH = 100_000;

export function parseMaxLengthDraft(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (!/^\d+$/.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_SEGMENT_LENGTH) {
    return null;
  }

  return parsed;
}

export function ContentEditorSegmentMaxLengthEditor({
  maxLength,
  canEdit,
  isSaving = false,
  characterCount,
  onSave,
  onFinishEditing,
  compact = false,
}: {
  maxLength?: number;
  canEdit: boolean;
  isSaving?: boolean;
  characterCount?: number;
  /** One-line layout for a row that already shows the "Character limit" label. */
  compact?: boolean;
  onSave: (maxLength: number | null) => void | Promise<void>;
  onFinishEditing?: () => void;
}) {
  const intl = useIntl();
  const showUndo = useUndoToast();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(maxLength != null ? String(maxLength) : "");
  const [error, setError] = useState<string | null>(null);
  const showEditor = canEdit && isEditing;

  useEffect(() => {
    setDraft(maxLength != null ? String(maxLength) : "");
    setError(null);
    setIsEditing(false);
  }, [maxLength]);

  useEffect(() => {
    if (showEditor) {
      inputRef.current?.focus();
    }
  }, [showEditor]);

  function validateDraft(): number | null | undefined {
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      return null;
    }

    const input = inputRef.current;
    if (input && !input.checkValidity()) {
      setError(intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthInvalid));
      return undefined;
    }

    const parsed = parseMaxLengthDraft(trimmed);
    if (parsed == null) {
      setError(intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthInvalid));
      return undefined;
    }

    return parsed;
  }

  async function saveLimit(next: number | null) {
    await onSave(next);
    if (next === null && maxLength != null) {
      showUndo(contentEditorKeyDetailsMessages.limitRemoved, () => onSave(maxLength));
    }
  }

  async function commitDraft() {
    const parsed = validateDraft();
    if (parsed === undefined) {
      return;
    }

    const nextValue = parsed;
    const currentValue = maxLength ?? null;
    if (nextValue === currentValue) {
      setIsEditing(false);
      onFinishEditing?.();
      return;
    }

    setError(null);
    try {
      await saveLimit(nextValue);
      setIsEditing(false);
      onFinishEditing?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthSaveFailed),
      );
    }
  }

  async function handleClear() {
    setDraft("");
    setError(null);
    try {
      await saveLimit(null);
      setIsEditing(false);
      onFinishEditing?.();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthSaveFailed),
      );
    }
  }

  const parsedDraft = parseMaxLengthDraft(draft);
  const hasChanges = (maxLength ?? null) !== (draft.trim().length === 0 ? null : parsedDraft);
  const usedCountClassName =
    maxLength != null && characterCount != null && characterCount > maxLength
      ? "text-sm font-medium text-destructive tabular-nums"
      : "text-sm text-subtle-foreground tabular-nums";

  const inputProps = {
    ref: inputRef,
    "aria-invalid": error ? true : undefined,
    min: 1,
    max: MAX_SEGMENT_LENGTH,
    inputMode: "numeric",
    value: draft,
    placeholder: intl.formatMessage(
      contentEditorIntelligencePanelMessages.maxLengthInputPlaceholder,
    ),
    "aria-label": intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthTitle),
    numeric: "tabular",
    disabled: isSaving,
    onChange: (event) => {
      setDraft(event.currentTarget.value);
      setError(null);
    },
    onBlur: (event) => {
      const nextFocus = event.relatedTarget;
      if (nextFocus instanceof Element && nextFocus.closest("[data-max-length-clear]")) {
        return;
      }
      if (hasChanges) {
        void commitDraft();
        return;
      }
      setIsEditing(false);
      onFinishEditing?.();
    },
    onKeyDown: (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void commitDraft();
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDraft(maxLength != null ? String(maxLength) : "");
        setError(null);
        setIsEditing(false);
        onFinishEditing?.();
      }
    },
  } satisfies ComponentProps<typeof Input>;

  if (compact) {
    const hasLimit = maxLength != null && maxLength > 0;
    // The bar follows the number being typed, so its effect shows before it is saved.
    const shownLimit = showEditor ? (parsedDraft ?? maxLength) : maxLength;
    return (
      <Rows spacing={showEditor ? "1u" : "0"}>
        <Row spacing="0.75u" alignY="center" minWidth="0">
          {characterCount != null ? (
            <ContentEditorCharacterMeter
              count={characterCount}
              maxLength={shownLimit}
              variant="inline"
              unit={false}
              countOnly={showEditor}
              // As tall as the label's line, so they stay level without the buttons beside it.
              className="h-5"
            />
          ) : showEditor ? null : (
            <Text tagName="span" size="small" tone="subtlest">
              <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthPlaceholder} />
            </Text>
          )}
          {showEditor ? (
            <StatusPanelPropertyField>
              <Input
                {...inputProps}
                // The steppers of a number field take the room the limit needs.
                type="text"
                size="compact"
                width="4xs"
                aria-describedby={hintId}
              />
            </StatusPanelPropertyField>
          ) : canEdit ? (
            <StatusPanelPropertyActions end>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={intl.formatMessage(
                        contentEditorIntelligencePanelMessages.maxLengthEdit,
                      )}
                      disabled={isSaving}
                      onClick={() => setIsEditing(true)}
                    />
                  }
                >
                  <PencilSimpleIcon className="size-3" />
                </TooltipTrigger>
                <TooltipContent>
                  {intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthEdit)}
                </TooltipContent>
              </Tooltip>
              {hasLimit ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={intl.formatMessage(contentEditorKeyDetailsMessages.removeLimit)}
                        pending={isSaving}
                        onClick={() => void handleClear()}
                      />
                    }
                  >
                    <XIcon className="size-3" />
                  </TooltipTrigger>
                  <TooltipContent>
                    {intl.formatMessage(contentEditorKeyDetailsMessages.removeLimit)}
                  </TooltipContent>
                </Tooltip>
              ) : null}
            </StatusPanelPropertyActions>
          ) : null}
        </Row>
        {error ? (
          <FieldError id={hintId} size="xsmall">
            {error}
          </FieldError>
        ) : showEditor ? (
          <Text id={hintId} size="xxsmall" tone="subtlest">
            <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthHint} />
          </Text>
        ) : null}
      </Rows>
    );
  }

  if (!showEditor) {
    return (
      <div className="flex items-center gap-3">
        {characterCount != null ? (
          <ContentEditorCharacterMeter
            count={characterCount}
            maxLength={maxLength}
            variant="panel"
            className="flex-1"
          />
        ) : (
          <p className="flex-1 text-sm text-foreground">
            {maxLength != null && maxLength > 0 ? (
              <FormattedMessage
                {...contentEditorIntelligencePanelMessages.maxLengthCurrent}
                values={{ maxLength }}
              />
            ) : (
              <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthPlaceholder} />
            )}
          </p>
        )}
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-7"
            aria-label={intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthEdit)}
            onClick={() => setIsEditing(true)}
          >
            <PencilSimpleIcon className="size-3.5 text-warning" />
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Input {...inputProps} type="number" width="3xs" />
        <Text tagName="span" size="small" tone="subtlest">
          <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthUnit} />
        </Text>
        {characterCount != null ? (
          <span className={usedCountClassName}>
            <FormattedMessage
              {...contentEditorIntelligencePanelMessages.maxLengthUsed}
              values={{ count: characterCount }}
            />
          </span>
        ) : null}
        {hasChanges ? (
          <Button type="button" size="sm" pending={isSaving} onClick={() => void commitDraft()}>
            <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthSave} />
          </Button>
        ) : null}
        {maxLength != null && maxLength > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isSaving}
            data-max-length-clear=""
            onClick={() => void handleClear()}
          >
            <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthClear} />
          </Button>
        ) : null}
      </Row>
      {error ? (
        <Text size="xsmall" tone="critical">
          {error}
        </Text>
      ) : null}
    </Rows>
  );
}
