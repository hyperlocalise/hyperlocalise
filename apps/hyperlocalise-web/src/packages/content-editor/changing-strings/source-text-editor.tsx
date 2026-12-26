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
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";

import { contentEditorSourceTextEditorMessages as messages } from "./source-text-editor.messages";

export type ContentEditorSourceTextEditing = {
  /** The project lets source text be edited here and this person may do it. */
  canEdit: boolean;
  /** The project sends approved translations to review on a source change, so offer the skip. */
  offerSmallFix: boolean;
  isSaving: boolean;
  onSave: (input: {
    segmentId: string;
    sourceText: string;
    keepApproved: boolean;
  }) => Promise<void>;
};

/** Set by a workspace whose project may let source text be edited; absent elsewhere. */
export const ContentEditorSourceTextEditingContext =
  createContext<ContentEditorSourceTextEditing | null>(null);

// A text field hands back every line break as "\n". Strings that store them as "\r\n" or "\r"
// (Lottie text keeps "\r") get their own style back, so an edit doesn't rewrite every line break.
function withLineBreaksOf(original: string, edited: string): string {
  if (original.includes("\r\n")) {
    return edited.replace(/\r?\n/g, "\r\n");
  }
  if (original.includes("\r")) {
    return edited.replace(/\r?\n/g, "\r");
  }
  return edited;
}

export function useContentEditorSourceTextEditing() {
  return useContext(ContentEditorSourceTextEditingContext);
}

export function ContentEditorSourceTextEditor({
  segmentId,
  sourceText,
  isLocked,
  readOnly = false,
  editing,
  locale,
}: {
  /** The language of the source. */
  locale?: string;
  segmentId: string;
  sourceText: string;
  isLocked: boolean;
  /** This person may not edit this string here, as the translation editor has it. */
  readOnly?: boolean;
  editing: ContentEditorSourceTextEditing;
}) {
  const intl = useIntl();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const smallFixId = useId();
  const errorId = useId();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(sourceText);
  const [keepApproved, setKeepApproved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The saved text coming back starts the control over, unless an edit is under way.
  useEffect(() => {
    if (!isEditing) {
      setDraft(sourceText);
    }
  }, [isEditing, sourceText]);

  useEffect(() => {
    if (isEditing) {
      textareaRef.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      editButtonRef.current?.focus();
    }
  }, [isEditing]);

  function close() {
    setDraft(sourceText);
    setKeepApproved(false);
    setError(null);
    returnFocus.current = true;
    setIsEditing(false);
  }

  // The same rule as the translation: no edit rights here, or a locked string, shows it only.
  const canEdit = editing.canEdit && !isLocked && !readOnly;
  const blank = draft.trim().length === 0;

  async function save() {
    if (blank) {
      setError(intl.formatMessage(messages.blank));
      return;
    }
    const text = withLineBreaksOf(sourceText, draft);
    if (text === sourceText) {
      close();
      return;
    }
    setError(null);
    try {
      await editing.onSave({
        segmentId,
        sourceText: text,
        keepApproved: editing.offerSmallFix && keepApproved,
      });
      // A small fix covers this save only; the next edit starts unticked.
      setKeepApproved(false);
      setError(null);
      returnFocus.current = true;
      setIsEditing(false);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : intl.formatMessage(messages.saveFailed),
      );
    }
  }

  if (!isEditing) {
    return (
      <Row spacing="1.5u" alignY="start" width="auto">
        <Text
          minWidth="0"
          flexSize="grow"
          size="small"
          breakBehavior="word"
          preserveWhitespace
          tone="content"
          dir="auto"
          lang={contentLang(locale)}
        >
          <MessageText text={sourceText} />
        </Text>
        {canEdit ? (
          <Button
            ref={editButtonRef}
            type="button"
            variant="outline"
            size="icon-compact"

            aria-label={intl.formatMessage(messages.edit)}
            onClick={() => setIsEditing(true)}
          >
            <PencilSimpleIcon className="size-3.5 text-warning" />
          </Button>
        ) : null}
      </Row>
    );
  }

  return (
    <Rows spacing="1.5u">
      <Textarea
        ref={textareaRef}
        value={draft}
        aria-label={intl.formatMessage(messages.fieldLabel)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        disabled={editing.isSaving}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          // The editor's own shortcuts would approve or save the translation; here they save
          // the source text.
          const mod = event.metaKey || event.ctrlKey;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
          } else if (mod && (event.key === "Enter" || event.key.toLowerCase() === "s")) {
            event.preventDefault();
            event.stopPropagation();
            void save();
          } else if (mod) {
            event.stopPropagation();
          }
        }}
      />
      {editing.offerSmallFix ? (
        <Row spacing="1u" alignY="start">
          <Checkbox
            id={smallFixId}
            aria-describedby={`${smallFixId}-help`}
            align="text"
            checked={keepApproved}
            disabled={editing.isSaving}
            onCheckedChange={(checked) => setKeepApproved(checked === true)}
          />
          <Box minWidth="0">
            <label htmlFor={smallFixId} className="text-sm font-medium">
              <FormattedMessage {...messages.smallFix} />
            </label>
            <Text id={`${smallFixId}-help`} size="small" tone="subtle">
              <FormattedMessage {...messages.smallFixHelp} />
            </Text>
          </Box>
        </Row>
      ) : null}
      {error ? (
        <Text id={errorId} size="small" tone="critical" role="alert">
          {error}
        </Text>
      ) : null}
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Button type="button" size="sm" pending={editing.isSaving} onClick={() => void save()}>
          <FormattedMessage {...messages.save} />
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={editing.isSaving} onClick={close}>
          <FormattedMessage {...messages.cancel} />
        </Button>
      </Row>
    </Rows>
  );
}
