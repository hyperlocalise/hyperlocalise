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
import { useEffect, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Textarea } from "@/components/ui/textarea";
import { Title } from "@/components/ui/typography";

import { jobDetailEditableTitleMessages as messages } from "./job-detail-editable-title.messages";

/** The title of a job's page. People who may change it type straight into it. */
export function JobDetailEditableTitle({
  title,
  editable,
  disabled = false,
  onSave,
}: {
  title: string;
  editable: boolean;
  disabled?: boolean;
  onSave?: (nextTitle: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [draft, setDraft] = useState(title);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraft(title);
  }, [title]);

  if (!editable || !onSave) {
    return (
      <Title tagName="h1" typographyRole="page-title" breakBehavior="word">
        {title}
      </Title>
    );
  }

  const commit = async () => {
    failure.clear();
    const next = draft.trim();
    if (!next) {
      setDraft(title);
      failure.show(
        intl.formatMessage(messages.saveFailed),
        intl.formatMessage(messages.titleRequired),
      );
      return;
    }
    if (next === title) {
      setDraft(title);
      return;
    }

    setIsSaving(true);
    try {
      await onSave(next);
    } catch (error) {
      // What they wrote stays in the field, so leaving it again tries once more.
      failure.show(intl.formatMessage(messages.saveFailed), error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {/* The field shows the title, but only a heading gives the page its title for screen readers. */}
      <Title tagName="h1" typographyRole="page-title" visuallyHidden>
        {title}
      </Title>
      <Textarea
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={() => {
          void commit();
        }}
        onKeyDown={(event) => {
          if (isComposing(event)) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setDraft(title);
            event.currentTarget.blur();
          }
        }}
        disabled={disabled || isSaving}
        aria-label={intl.formatMessage(messages.titleAriaLabel)}
        rows={1}
        variant="title"
        titleSize="lg"
      />
      {failure.notice ? <Box paddingTop="1u">{failure.notice}</Box> : null}
    </>
  );
}
