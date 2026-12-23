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
    <div className="overflow-hidden rounded-lg border border-border">
      <ul className="divide-y divide-border">
        {checks.map((check) => (
          <li
            key={check.id}
            className={cn(
              "flex items-start gap-3 px-3 py-3",
              formatCheckRowBackgroundClass(check.status),
            )}
          >
            <ContentEditorFormatCheckStatusIcon status={check.status} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-foreground">{check.label}</p>
                <Badge variant={formatCheckStatusBadgeVariant(check.status)}>
                  {formatCheckStatusLabel(check.status, intl)}
                </Badge>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-subtle-foreground">{check.message}</p>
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
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
