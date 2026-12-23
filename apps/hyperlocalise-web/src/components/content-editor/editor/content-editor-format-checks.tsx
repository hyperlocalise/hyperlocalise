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
import { useMemo } from "react";
import { CheckCircleIcon } from "@phosphor-icons/react";
import { List } from "@/components/ui/list";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { GuidelinePassage } from "@/components/qa/guideline-passage";
import { useSpellcheckDictionaryContext } from "@/components/content-editor/project-file/spellcheck-dictionary-context";

import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { guidelineCheckNeedsExplain } from "@/components/content-editor/project-file/content-editor-guideline-checks";
import { contentEditorFormatChecksMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorFormatCheck } from "@/components/content-editor/shared/types";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { StatusPanelDisclosure } from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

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

const STATUS_ORDER: Record<ContentEditorFormatCheck["status"], number> = {
  fail: 0,
  warn: 1,
  pass: 2,
};

/** What a check found. Only its icon is coloured, so a long list of problems stays readable. */
function FormatCheckText({ check }: { check: ContentEditorFormatCheck }) {
  const intl = useIntl();
  return (
    <>
      <Text size="small" breakBehavior="anywhere" tone="content">
        <VisuallyHidden>{formatCheckStatusLabel(check.status, intl)}</VisuallyHidden> {check.label}
      </Text>
      <Text size="small" breakBehavior="anywhere" tone="subtlest">
        {check.message}
      </Text>
    </>
  );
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
  const dictionary = useSpellcheckDictionaryContext();
  const problems = useMemo(
    () =>
      checks
        .filter((check) => check.status !== "pass")
        .toSorted((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
    [checks],
  );
  const passed = useMemo(() => checks.filter((check) => check.status === "pass"), [checks]);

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
    <List spacing="1.5u">
      {problems.map((check) => (
        <Row key={check.id} tagName="li" spacing="1u" alignY="start">
          <ContentEditorFormatCheckStatusIcon status={check.status} className="mt-0.5" />
          <Box minWidth="0" flexSize="grow">
            <FormatCheckText check={check} />
            {check.passageText ? (
              <GuidelinePassage className="mt-2" text={check.passageText} />
            ) : null}
            {check.category === "spelling" && dictionary.canAddWords && check.relatedTokens?.[0] ? (
              <ContentEditorAddToDictionary word={check.relatedTokens[0]} />
            ) : null}
            {onExplain && guidelineCheckNeedsExplain(check) ? (
              <Button
                type="button"
                variant="quiet"
                size="xs"
                className="-ms-2"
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
        </Row>
      ))}
      {passed.length > 0 ? (
        <StatusPanelDisclosure
          icon={CheckCircleIcon}
          label={
            <FormattedMessage
              {...contentEditorFormatChecksMessages.passedCount}
              values={{ count: passed.length }}
            />
          }
          preview={passed.map((check) => check.label).join(", ")}
        >
          <List spacing="1u">
            {passed.map((check) => (
              <Box key={check.id} tagName="li">
                <FormatCheckText check={check} />
              </Box>
            ))}
          </List>
        </StatusPanelDisclosure>
      ) : null}
    </List>
  );
}
