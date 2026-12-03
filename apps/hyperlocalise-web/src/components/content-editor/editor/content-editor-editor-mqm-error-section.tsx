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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { HighlighterIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { QaMqmErrorForm, type QaMqmFormValues } from "@/components/qa/qa-mqm-error-form";
import { qaMqmMessages } from "@/components/qa/qa-mqm.messages";

import { contentEditorMqmErrorSectionMessages as m } from "./content-editor-editor-mqm-error-section.messages";

/**
 * Lets a reviewer mark an MQM error on the open translation, including one every QA check
 * passed. The error joins the project's latest scored scan. `onSubmit` rejects to keep the
 * form open; the caller reports the failure.
 */
export function ContentEditorEditorMqmErrorSection({
  targetText,
  onSubmit,
}: {
  targetText: string;
  onSubmit: (values: QaMqmFormValues) => Promise<void>;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(values: QaMqmFormValues) {
    setPending(true);
    try {
      await onSubmit(values);
      setOpen(false);
    } catch {
      // The caller already told the reviewer why; the form stays open to try again.
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-medium text-muted-foreground">
        <FormattedMessage {...m.heading} />
      </h3>
      {open ? (
        <QaMqmErrorForm
          mode="annotate"
          targetText={targetText}
          pending={pending}
          onSubmit={(values) => void submit(values)}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted px-3 py-3">
          <p className="text-xs text-muted-foreground">{intl.formatMessage(m.hint)}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            <HighlighterIcon data-icon="inline-start" />
            {intl.formatMessage(qaMqmMessages.markError)}
          </Button>
        </div>
      )}
    </section>
  );
}
