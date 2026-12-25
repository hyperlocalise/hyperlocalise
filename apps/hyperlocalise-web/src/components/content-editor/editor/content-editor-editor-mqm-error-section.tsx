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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import {
  QaMqmErrorForm,
  type QaMqmFormValues,
} from "@/packages/qa/reviewing-findings/qa-mqm-error-form";
import { qaMqmMessages } from "@/packages/qa/reviewing-findings/qa-mqm.messages";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";

import { contentEditorMqmErrorSectionMessages as m } from "./content-editor-editor-mqm-error-section.messages";

/**
 * Lets a reviewer mark an MQM error on the open translation, including one every QA check
 * passed. The error joins the project's latest scored scan. `onSubmit` rejects to keep the
 * form open, with the reason under it.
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
  const failure = useFailureNotice();
  const [pending, setPending] = useState(false);

  async function submit(values: QaMqmFormValues) {
    setPending(true);
    failure.clear();
    try {
      await onSubmit(values);
      setOpen(false);
    } catch (error) {
      failure.show(intl.formatMessage(m.failed), error);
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
          onCancel={() => {
            failure.clear();
            setOpen(false);
          }}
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
      {failure.notice}
    </Rows>
  );
}
