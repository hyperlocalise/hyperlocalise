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
import { useId, useState, type ReactNode } from "react";
import { PencilSimpleIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/primitives/cn";
import { countRunes } from "@/lib/qa/count-runes";

import { useKeyDetailsEditingFor } from "./content-editor-key-details";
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
  children,
}: {
  segmentId?: string;
  context?: string;
  children: ReactNode;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const hintId = useId();
  const editing = useKeyDetailsEditingFor(segmentId);
  const onSetContext = editing?.onSetContext;
  const current = context?.trim() ?? "";
  const [isEditing, setIsEditing] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState<string | null>(null);

  if (!onSetContext || !segmentId) {
    return <>{children}</>;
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
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor={fieldId} className="text-xs font-medium text-muted-foreground">
          <FormattedMessage {...messages.contextLabel} />
        </label>
        <Textarea
          id={fieldId}
          value={draft}
          autoFocus
          rows={3}
          placeholder={intl.formatMessage(messages.contextPlaceholder)}
          aria-invalid={error || isTooLong ? true : undefined}
          aria-describedby={hintId}
          className="max-h-60 min-h-20"
          readOnly={isPending}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            // Keep the editor's own shortcuts from acting on this field's keys.
            event.stopPropagation();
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
          <span id={hintId}>
            <FormattedMessage {...messages.contextHint} />
          </span>
          <span className={cn("tabular-nums", isTooLong && "font-medium text-destructive")}>
            <FormattedMessage
              {...messages.contextCount}
              values={{ count, max: KEY_CONTEXT_MAX_LENGTH }}
            />
          </span>
        </Row>
        {error ? (
          <Text size="xsmall" tone="critical" role="alert">
            {error}
          </Text>
        ) : null}
        <Row spacing="1u" alignY="center">
          <Button
            type="submit"
            size="sm"
            className="h-7"
            pending={isPending}
            disabled={isBusy || isTooLong}
          >
            <FormattedMessage {...messages.save} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7"
            disabled={isPending}
            onClick={cancel}
          >
            <FormattedMessage {...messages.cancel} />
          </Button>
        </Row>
      </form>
    );
  }

  return (
    <div className="space-y-2">
      {children}
      <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
        {current ? (
          <>
            <Button
              type="button"
              variant="quiet"
              size="xs"

              disabled={isBusy}
              onClick={startEditing}
            >
              <PencilSimpleIcon />
              <FormattedMessage {...messages.editContext} />
            </Button>
            <Button
              type="button"
              variant="quiet"
              size="xs"

              pending={isPending}
              disabled={isBusy}
              onClick={() => void save(null)}
            >
              <XIcon data-icon="inline-start" />
              <FormattedMessage {...messages.removeContext} />
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="xs"
            tone="muted"
            className="rounded-md border-dashed bg-transparent px-2 hover:border-foreground/30 hover:bg-transparent"
            disabled={isBusy}
            onClick={startEditing}
          >
            <PlusIcon />
            <FormattedMessage {...messages.addContext} />
          </Button>
        )}
      </Row>
      {error ? (
        <Text size="xsmall" tone="critical" role="alert">
          {error}
        </Text>
      ) : null}
    </div>
  );
}
