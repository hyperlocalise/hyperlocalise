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
import { toast } from "sonner";

import { Textarea } from "@/components/ui/textarea";
import { Title } from "@/components/ui/typography";

import { jobDetailEditableTitleMessages as messages } from "./job-detail-editable-title.messages";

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
    const next = draft.trim();
    if (!next) {
      setDraft(title);
      toast.error(intl.formatMessage(messages.titleRequired));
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
      setDraft(title);
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.saveFailed));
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
    </>
  );
}
