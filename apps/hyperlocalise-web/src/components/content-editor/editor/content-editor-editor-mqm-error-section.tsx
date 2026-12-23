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
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";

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
    <Rows tagName="section" spacing="1.5u">
      <Title tagName="h3" typographyRole="label-title" tone="subtle">
        <FormattedMessage {...m.heading} />
      </Title>
      {open ? (
        <QaMqmErrorForm
          mode="annotate"
          targetText={targetText}
          pending={pending}
          onSubmit={(values) => void submit(values)}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          alignX="spaceBetween"
          spacing="1.5u"
          borderRadius="large"
          background="muted"
          paddingX="1.5u"
          paddingY="1.5u"
        >
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(m.hint)}
          </Text>
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            <HighlighterIcon data-icon="inline-start" />
            {intl.formatMessage(qaMqmMessages.markError)}
          </Button>
        </Box>
      )}
    </Rows>
  );
}
