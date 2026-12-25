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
import { Box } from "@/components/ui/layout/box";
import { useId, useState, type ReactNode } from "react";
import { isComposing } from "@ui-sdk/core";
import { PencilSimpleIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { countRunes } from "@/lib/qa/count-runes";

import { useKeyDetailsEditingFor } from "./content-editor-key-details";
import { contentEditorKeyDetailsMessages } from "./content-editor-key-details.messages";
import { useUndoToast } from "@/packages/content-editor/changing-strings/use-undo-toast";
import { contentEditorKeyContextEditorMessages as messages } from "./content-editor-key-context-editor.messages";

/** The longest context note, in characters; go-svc checks the same limit (keymeta.MaxContextLength). */
export const KEY_CONTEXT_MAX_LENGTH = 4000;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * A string's context note for translators. Shows `children` (the note as translators read it),
 * and, for people who may edit the string's details, a way to write, change or remove it.
 */
export function ContentEditorKeyContextEditor({
  segmentId,
  context,
  title,
  emptyAction,
  children,
}: {
  segmentId?: string;
  context?: string;
  /** Names the note. The buttons that change it sit at the end of its line. */
  title: ReactNode;
  /** Shown under an empty note, to everyone: another way to find out about the string. */
  emptyAction?: ReactNode;
  children: ReactNode;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const hintId = useId();
  const showUndo = useUndoToast();
  const editing = useKeyDetailsEditingFor(segmentId);
  const onSetContext = editing?.onSetContext;
  const current = context?.trim() ?? "";
  const [isEditing, setIsEditing] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState<string | null>(null);

  if (!onSetContext || !segmentId) {
    return (
      <Rows spacing="1u">
        {title}
        {children}
        {current || !emptyAction ? null : <Row spacing="0">{emptyAction}</Row>}
      </Rows>
    );
  }

  const count = countRunes(draft.trim());
  const isTooLong = count > KEY_CONTEXT_MAX_LENGTH;
  const isBusy = isPending || (editing?.isSaving ?? false);

  async function save(next: string | null) {
    if (!onSetContext || !segmentId) {
      return;
    }
    setError(null);
    setIsPending(true);
    try {
      await onSetContext({ segmentId, context: next });
      setIsEditing(false);
      if (next === null) {
        showUndo(contentEditorKeyDetailsMessages.contextRemoved, () =>
          onSetContext({ segmentId, context: current }),
        );
      }
    } catch (saveError) {
      setError(errorMessage(saveError, intl.formatMessage(messages.contextFailed)));
    } finally {
      setIsPending(false);
    }
  }

  function startEditing() {
    setDraft(current);
    setError(null);
    setIsEditing(true);
  }

  function cancel() {
    setDraft(current);
    setError(null);
    setIsEditing(false);
  }

  function submit() {
    const trimmed = draft.trim();
    if (countRunes(trimmed) > KEY_CONTEXT_MAX_LENGTH) {
      setError(intl.formatMessage(messages.contextTooLong, { max: KEY_CONTEXT_MAX_LENGTH }));
      return;
    }
    if (trimmed === current) {
      cancel();
      return;
    }
    void save(trimmed === "" ? null : trimmed);
  }

  if (isEditing) {
    return (
      <form
        className="space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {title}
        <VisuallyHidden>
          <label htmlFor={fieldId}>
            <FormattedMessage {...messages.contextLabel} />
          </label>
        </VisuallyHidden>
        <Textarea
          id={fieldId}
          value={draft}
          autoFocus
          rows={3}
          placeholder={intl.formatMessage(messages.contextPlaceholder)}
          aria-invalid={error || isTooLong ? true : undefined}
          aria-describedby={hintId}
          minHeight="medium"
          maxHeight="large"
          readOnly={isPending}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            // Keep the editor's own shortcuts from acting on this field's keys.
            event.stopPropagation();
            if (isComposing(event)) return;
            if (event.key === "Escape") {
              event.preventDefault();
              cancel();
            }
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          textSize="xxsmall"
          textTone="subtlest"
        >
          <Text id={hintId} tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...messages.contextHint} />
          </Text>
          <Text
            tagName="span"
            size="inherit"
            numeric="tabular"
            weight={isTooLong ? "medium" : undefined}
            tone={isTooLong ? "critical" : "inherit"}
          >
            <FormattedMessage
              {...messages.contextCount}
              values={{ count, max: KEY_CONTEXT_MAX_LENGTH }}
            />
          </Text>
        </Row>
        {error ? (
          <Text size="xsmall" tone="critical" role="alert">
            {error}
          </Text>
        ) : null}
        <Row spacing="1u" alignY="center">
          <Button
            type="submit"
            variant="outline"
            size="xs"
            pending={isPending}
            disabled={isBusy || isTooLong}
          >
            <FormattedMessage {...messages.save} />
          </Button>
          <Button type="button" variant="quiet" size="xs" disabled={isPending} onClick={cancel}>
            <FormattedMessage {...messages.cancel} />
          </Button>
        </Row>
      </form>
    );
  }

  return (
    <Rows spacing="1u">
      <div className="flex min-h-6 items-center justify-between gap-2">
        {title}
        {current ? (
          <Box tagName="span" display="flex" flexSize="fixed" alignY="center">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={intl.formatMessage(messages.editContext)}
                    disabled={isBusy}
                    onClick={startEditing}
                  />
                }
              >
                <PencilSimpleIcon />
              </TooltipTrigger>
              <TooltipContent>{intl.formatMessage(messages.editContext)}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={intl.formatMessage(messages.removeContext)}
                    pending={isPending}
                    disabled={isBusy}
                    onClick={() => void save(null)}
                  />
                }
              >
                <XIcon />
              </TooltipTrigger>
              <TooltipContent>{intl.formatMessage(messages.removeContext)}</TooltipContent>
            </Tooltip>
          </Box>
        ) : null}
      </div>
      {children}
      {current ? null : (
        // On its own line: beside the title it would push the title onto two lines.
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <Button variant="outline" size="xs" disabled={isBusy} onClick={startEditing}>
            <PlusIcon />
            <FormattedMessage {...messages.addContext} />
          </Button>
          {emptyAction}
        </Row>
      )}
      {error ? (
        <Text size="xsmall" tone="critical" role="alert">
          {error}
        </Text>
      ) : null}
    </Rows>
  );
}
