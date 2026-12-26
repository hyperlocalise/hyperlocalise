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
import { CheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  StatusLabel,
  TermTypeDisplay,
} from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import type { TermDraft } from "../glossary-concept-store";

/** One translation beside the terms, to approve or keep as a draft. */
export function TermReviewPanel({
  locale,
  draft,
  onStatusChange,
}: {
  locale: string;
  draft: TermDraft;
  onStatusChange: (status: "draft" | "preferred") => void;
}) {
  const intl = useIntl();
  return (
    <Box tagName="aside">
      <Box
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        borderRadius="medium"
        border="standard"
        padding="2u"
      >
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...messages.termReviewTitle} />
          </Text>
          <Badge variant="outline">
            <StatusLabel status={draft.status} />
          </Badge>
        </Row>
        <Text size="xsmall" tone="subtle">
          <Language locale={locale} />
        </Text>
        <Text size="small" weight="medium" tone="content">
          {draft.term || intl.formatMessage(messages.termLabel)}
        </Text>
        <Box display="grid" spacing="0.5u" border="top" paddingTop="1.5u" textSize="small">
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.usageLabel} />
          </Text>
          <Text tagName="span" size="inherit">
            <TermTypeDisplay value={draft.termType} />
          </Text>
        </Box>
        <Box display="grid" spacing="1u" paddingTop="0.5u">
          <Button
            type="button"
            variant="outline"
            disabled={draft.status === "draft"}
            onClick={() => onStatusChange("draft")}
          >
            <FormattedMessage {...messages.keepAsDraft} />
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={draft.status === "preferred"}
            onClick={() => onStatusChange("preferred")}
          >
            <CheckIcon data-icon="inline-start" />
            <FormattedMessage {...messages.approveTerm} />
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
