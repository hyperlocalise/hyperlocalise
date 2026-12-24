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
import { useEffect, useRef, useState } from "react";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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

  if (!showEditor) {
    return (
      <div className={compact ? "group flex h-5 items-center gap-1" : "flex items-center gap-3"}>
        {characterCount != null ? (
          <ContentEditorCharacterMeter
            count={characterCount}
            maxLength={maxLength}
            variant={compact ? "inline" : "panel"}
            unit={!compact}
            className={compact ? undefined : "flex-1"}
          />
        ) : (
          <p
            className={
              compact ? "text-sm text-subtle-foreground" : "flex-1 text-sm text-foreground"
            }
          >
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
            variant={compact ? "ghost" : "outline"}
            size={compact ? "icon-xs" : "icon-sm"}
            className={compact ? undefined : "size-7"}
            aria-label={intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthEdit)}
            onClick={() => setIsEditing(true)}
          >
            <PencilSimpleIcon className={compact ? "size-3" : "size-3.5 text-warning"} />
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <Rows spacing={compact ? "0.5u" : "1u"}>
      <Row
        spacing={compact ? "0.5u" : "1u"}
        alignY="center"
        wrap={compact ? "nowrap" : "wrap"}
        constrainChildren={false}
      >
        {compact && characterCount != null ? (
          <Text
            tagName="span"
            size="small"
            tone={maxLength != null && characterCount > maxLength ? "critical" : "subtlest"}
          >
            <FormattedNumber value={characterCount} /> /
          </Text>
        ) : null}
        <Input
          ref={inputRef}
          // The steppers of a number field take the room the limit needs.
          type={compact ? "text" : "number"}
          size={compact ? "compact" : undefined}
          aria-invalid={error ? true : undefined}
          min={1}
          max={MAX_SEGMENT_LENGTH}
          inputMode="numeric"
          value={draft}
          placeholder={intl.formatMessage(
            contentEditorIntelligencePanelMessages.maxLengthInputPlaceholder,
          )}
          aria-label={intl.formatMessage(contentEditorIntelligencePanelMessages.maxLengthTitle)}
          numeric="tabular"
          width={compact ? "4xs" : "3xs"}
          disabled={isSaving}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setError(null);
          }}
          onBlur={(event) => {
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
          }}
          onKeyDown={(event) => {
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
          }}
        />
        {compact ? null : (
          <>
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
          </>
        )}
        {hasChanges && !compact ? (
          <Button
            type="button"
            size="sm"

            pending={isSaving}
            onClick={() => void commitDraft()}
          >
            <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthSave} />
          </Button>
        ) : null}
        {/* Without a Save button, Tab must leave the field to save what was typed. */}
        {maxLength != null && maxLength > 0 && !(compact && hasChanges) ? (
          <Button
            type="button"
            variant={compact ? "quiet" : "ghost"}
            size={compact ? "xs" : "sm"}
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
      ) : compact ? (
        <Text size="xxsmall" tone="subtlest">
          <FormattedMessage {...contentEditorIntelligencePanelMessages.maxLengthHint} />
        </Text>
      ) : null}
    </Rows>
  );
}
