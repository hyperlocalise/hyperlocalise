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
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ExpandableContent } from "@/components/ui/expandable-content";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";

import { jobDescriptionFieldMessages as messages } from "./job-description-field.messages";

/** What a job is about, which people who may change it edit in place. */
export function JobDescriptionField({
  description,
  editable,
  initialDraft,
  initialIsEditing = false,
  onCancel,
  isSaving = false,
  maxLength,
  images = null,
  onSaveDescription,
}: {
  description: string;
  editable: boolean;
  initialDraft?: string;
  initialIsEditing?: boolean;
  /** Called after the editor is closed without saving. */
  onCancel?: () => void;
  isSaving?: boolean;
  maxLength: number;
  /** Lets people paste, drop and upload images. */
  images?: MarkdownImages | null;
  onSaveDescription?: (description: string) => Promise<string | void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [isEditing, setIsEditing] = useState(initialIsEditing);
  const [draftState, setDraftState] = useState({
    baseDescription: description,
    draft: initialDraft ?? description,
  });
  const draft = draftState.baseDescription === description ? draftState.draft : description;
  const isDirty = draft !== description;
  const isTooLong = draft.trim().length > maxLength;
  const [internalIsSaving, setInternalIsSaving] = useState(false);
  const savePending = isSaving || internalIsSaving;
  const noDescription = intl.formatMessage(messages.noDescription);

  if (!editable) {
    if (!description.trim()) {
      return (
        <Text size="small" tone="subtle">
          {noDescription}
        </Text>
      );
    }

    return (
      <ExpandableContent>
        <MarkdownPreview value={description} variant="minimal" />
      </ExpandableContent>
    );
  }

  if (!isEditing) {
    return (
      <div className="group/description relative">
        <ExpandableContent>
          <MarkdownPreview
            value={description}
            emptyMessage={noDescription}
            variant="minimal"
            className="min-h-8 pe-10"
          />
        </ExpandableContent>
        <Button
          type="button"
          size="icon-sm"
          variant="quiet"
          aria-label={intl.formatMessage(messages.editAriaLabel)}
          corner="flush"
          onClick={() => {
            setDraftState({ baseDescription: description, draft: description });
            setIsEditing(true);
          }}
        >
          <PencilSimpleIcon />
        </Button>
      </div>
    );
  }

  return (
    <Rows spacing="1.5u">
      <MarkdownEditor
        value={draft}
        onChange={(nextDraft) => {
          setDraftState({ baseDescription: description, draft: nextDraft });
        }}
        disabled={savePending}
        images={images}
      />
      {isTooLong ? (
        <Text size="small" tone="critical" role="alert">
          <FormattedMessage {...messages.tooLong} values={{ max: maxLength }} />
        </Text>
      ) : null}
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Button
          size="sm"
          pending={savePending}
          pendingLabel={<FormattedMessage {...messages.saving} />}
          disabled={!isDirty || isTooLong || !onSaveDescription}
          onClick={async () => {
            if (!onSaveDescription) {
              return;
            }

            failure.clear();
            setInternalIsSaving(true);
            try {
              const nextDescription = (await onSaveDescription(draft)) ?? draft;
              setDraftState({ baseDescription: nextDescription, draft: nextDescription });
              setIsEditing(false);
            } catch (error) {
              failure.show(intl.formatMessage(messages.saveFailedFallback), error);
            } finally {
              setInternalIsSaving(false);
            }
          }}
        >
          <FormattedMessage {...messages.saveDescription} />
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!isDirty || savePending}
          onClick={() => {
            setDraftState({ baseDescription: description, draft: description });
          }}
        >
          <FormattedMessage {...messages.reset} />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={savePending}
          onClick={() => {
            setDraftState({ baseDescription: description, draft: description });
            setIsEditing(false);
            failure.clear();
            onCancel?.();
          }}
        >
          <FormattedMessage {...messages.cancel} />
        </Button>
      </Row>
      {failure.notice}
    </Rows>
  );
}
