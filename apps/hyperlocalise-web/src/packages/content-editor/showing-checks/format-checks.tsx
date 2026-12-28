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
import { useMemo, useState, type ReactNode } from "react";
import { List } from "@/components/ui/list";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { GuidelinePassage } from "@/packages/qa/reviewing-findings/guideline-passage";
import { useSpellcheckDictionaryContext } from "./spellcheck-dictionary";

import { useGuidelineLimit } from "./guideline-limit-context";
import { contentEditorGuidelineCheckMessages } from "./guideline-checks.messages";
import { guidelineCheckNeedsExplain } from "./guideline-check-rules";
import { contentEditorFormatChecksMessages } from "./format-checks.messages";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { ContentEditorAddToDictionary } from "./add-to-dictionary";
import { ContentEditorFormatCheckStatusIcon } from "./format-check-status-icon";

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

const PROBLEM_LOOK = {
  fail: { tone: "critical", background: "critical" },
  warn: { tone: "warn", background: "warn" },
  pass: { tone: "content", background: "transparent" },
} as const;

/** Checks can be numbered, so the next one may take the id of a word that is no longer flagged. */
const problemKey = (check: ContentEditorFormatCheck) =>
  `${check.id}:${check.relatedTokens?.[0] ?? ""}`;

/** What a check found. A problem's name takes its colour; the reason stays dark to read easily. */
function FormatCheckText({ check }: { check: ContentEditorFormatCheck }) {
  const intl = useIntl();
  const guidelineLimit = useGuidelineLimit(check);
  const isProblem = check.status !== "pass";
  return (
    <>
      <Text
        size="small"
        breakBehavior="anywhere"
        weight={isProblem ? "medium" : undefined}
        tone={PROBLEM_LOOK[check.status].tone}
      >
        <VisuallyHidden>{formatCheckStatusLabel(check.status, intl)}</VisuallyHidden> {check.label}
      </Text>
      <Text size="small" breakBehavior="anywhere" tone={isProblem ? "content" : "subtle"}>
        {guidelineLimit ?? check.message}
      </Text>
    </>
  );
}

export function ContentEditorFormatChecks({
  checks,
  scope = "",
  empty,
  explainingCheckId = null,
  onExplain,
}: {
  checks: ContentEditorFormatCheck[];
  /** Names the translation: a word added to a dictionary is not shown on the next one. */
  scope?: string;
  /** What to show without checks. */
  empty?: ReactNode;
  explainingCheckId?: string | null;
  onExplain?: (check: ContentEditorFormatCheck) => void;
}) {
  const intl = useIntl();
  const dictionary = useSpellcheckDictionaryContext();
  const [addedTo, setAddedTo] = useState("");
  const problems = useMemo(
    () =>
      checks
        .filter((check) => check.status !== "pass")
        .toSorted((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
    [checks],
  );
  const passed = useMemo(() => checks.filter((check) => check.status === "pass"), [checks]);

  const added = useRemovedRow(problems, problemKey, scope);

  if (checks.length === 0 && !added.hasRemoved) {
    if (empty) return empty;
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
    <Rows spacing="1u">
      {added.rows.length > 0 ? (
        <List spacing="1u">
          {added.rows.map((check) => {
            const mark = added.markAt(problemKey(check));
            const word = check.relatedTokens?.[0];
            if (mark)
              return (
                <Box
                  key={problemKey(check)}
                  tagName="li"
                  background="positive"
                  borderRadius="medium"
                  padding="1u"
                >
                  <Rows spacing="0.5u">
                    {mark}
                    <Text size="small" breakBehavior="anywhere">
                      <FormattedMessage
                        {...contentEditorFormatChecksMessages.wordAdded}
                        values={{ word, dictionary: addedTo }}
                      />
                    </Text>
                  </Rows>
                </Box>
              );
            return (
              <Box
                key={problemKey(check)}
                tagName="li"
                background={PROBLEM_LOOK[check.status].background}
                borderRadius="medium"
                padding="1u"
              >
                <Row spacing="1u" alignY="start">
                  <ContentEditorFormatCheckStatusIcon status={check.status} className="mt-0.5" />
                  <Box minWidth="0" flexSize="grow">
                    <FormatCheckText check={check} />
                    {check.passageText ? (
                      <GuidelinePassage className="mt-2" text={check.passageText} />
                    ) : null}
                    {check.category === "spelling" && dictionary.canAddWords && word ? (
                      <ContentEditorAddToDictionary
                        word={word}
                        onAdded={(dictionaryName) => {
                          setAddedTo(dictionaryName);
                          added.remove(check, intl.formatMessage(doneMarkMessages.added));
                        }}
                      />
                    ) : null}
                    {onExplain && guidelineCheckNeedsExplain(check) ? (
                      <Button
                        type="button"
                        variant="quiet"
                        size="xs"
                        flushStart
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
              </Box>
            );
          })}
        </List>
      ) : null}
      {passed.length > 0 ? (
        // Lined up with the icons inside the coloured problems above.
        <Box paddingX={added.rows.length > 0 ? "1u" : "0"}>
          <List spacing="1u">
            {passed.map((check) => (
              <Row key={check.id} tagName="li" spacing="1u" alignY="start">
                <ContentEditorFormatCheckStatusIcon status="pass" className="mt-0.5" />
                <Box minWidth="0" flexSize="grow">
                  <FormatCheckText check={check} />
                </Box>
              </Row>
            ))}
          </List>
        </Box>
      ) : null}
    </Rows>
  );
}
