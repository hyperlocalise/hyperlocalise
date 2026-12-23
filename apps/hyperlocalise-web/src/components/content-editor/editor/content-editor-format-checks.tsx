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
import { List } from "@/components/ui/list";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GuidelinePassage } from "@/components/qa/guideline-passage";
import { useSpellcheckDictionaryContext } from "@/components/content-editor/project-file/spellcheck-dictionary-context";
import { cn } from "@/lib/primitives/cn";

import {
  formatCheckRowBackgroundClass,
  formatCheckStatusBadgeVariant,
} from "@/components/content-editor/segment/content-editor-tone";
import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { guidelineCheckNeedsExplain } from "@/components/content-editor/project-file/content-editor-guideline-checks";
import { contentEditorFormatChecksMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorFormatCheck } from "@/components/content-editor/shared/types";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { ContentEditorAddToDictionary } from "./content-editor-add-to-dictionary";
import { ContentEditorFormatCheckStatusIcon } from "./content-editor-format-check-status-icon";

function formatCheckStatusLabel(
  status: ContentEditorFormatCheck["status"],
  intl: ReturnType<typeof useIntl>,
) {
  switch (status) {
    case "pass":
      return intl.formatMessage(contentEditorFormatChecksMessages.statusPass);
    case "warn":
      return intl.formatMessage(contentEditorFormatChecksMessages.statusWarn);
    case "fail":
      return intl.formatMessage(contentEditorFormatChecksMessages.statusFail);
    default:
      return status;
  }
}

export function ContentEditorFormatChecks({
  checks,
  explainingCheckId = null,
  onExplain,
}: {
  checks: ContentEditorFormatCheck[];
  explainingCheckId?: string | null;
  onExplain?: (check: ContentEditorFormatCheck) => void;
}) {
  const intl = useIntl();
  const dictionary = useSpellcheckDictionaryContext();

  if (checks.length === 0) {
    return (
      <Empty size="compact" frame="dashed">
        <EmptyHeader>
          <EmptyDescription>
            <FormattedMessage {...contentEditorFormatChecksMessages.emptyChecks} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <Box overflow="hidden" borderRadius="medium" border="standard">
      <List variant="divided">
        {checks.map((check) => (
          <li
            key={check.id}
            className={cn(
              "flex items-start gap-3 px-3 py-3",
              formatCheckRowBackgroundClass(check.status),
            )}
          >
            <ContentEditorFormatCheckStatusIcon status={check.status} />
            <Box minWidth="0" flexSize="grow">
              <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
                <Text size="small" weight="medium" tone="content">
                  {check.label}
                </Text>
                <Badge variant={formatCheckStatusBadgeVariant(check.status)}>
                  {formatCheckStatusLabel(check.status, intl)}
                </Badge>
              </Row>
              <Box paddingTop="0.5u">
                <Text size="small" lineHeight="relaxed" tone="subtlest">
                  {check.message}
                </Text>
              </Box>
              {check.passageText ? (
                <GuidelinePassage className="mt-2" text={check.passageText} />
              ) : null}
              {check.category === "spelling" &&
              check.status !== "pass" &&
              dictionary.canAddWords &&
              check.relatedTokens?.[0] ? (
                <ContentEditorAddToDictionary word={check.relatedTokens[0]} />
              ) : null}
              {onExplain && guidelineCheckNeedsExplain(check) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  disabled={explainingCheckId === check.id}
                  onClick={() => onExplain(check)}
                >
                  {explainingCheckId === check.id ? (
                    <FormattedMessage {...contentEditorGuidelineCheckMessages.explaining} />
                  ) : (
                    <FormattedMessage {...contentEditorGuidelineCheckMessages.explain} />
                  )}
                </Button>
              ) : null}
            </Box>
          </li>
        ))}
      </List>
    </Box>
  );
}
