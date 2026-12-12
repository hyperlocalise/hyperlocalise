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
"use client";

import { useId } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { TranslationImportStatus } from "@/lib/projects/files/translation-file-import-state-schema";
import { cn } from "@/lib/primitives/cn";

import { TranslationImportReviewOnlyNote } from "./translation-import-protection-options";
import { translationImportStatusToggleMessages as messages } from "./translation-import-status-toggle.messages";

const STATUS_CHOICES: readonly TranslationImportStatus[] = [
  "approve_changed",
  "approved",
  "needs_review",
];

const CHOICE_LABELS: Record<TranslationImportStatus, MessageDescriptor> = {
  approve_changed: messages.approveChanged,
  approved: messages.approveAll,
  needs_review: messages.approveNone,
};

const CHOICE_HELP: Record<TranslationImportStatus, MessageDescriptor> = {
  approve_changed: messages.approveChangedHelp,
  approved: messages.approveAllHelp,
  needs_review: messages.approveNoneHelp,
};

/**
 * Picks which imported rows are approved: changed rows, all rows, or none. People who cannot
 * approve see a note instead: the server imports their rows for review whatever they pick.
 */
export function TranslationImportStatusToggle({
  value,
  onChange,
  disabled = false,
  showHelp = true,
  canApprove = true,
  className,
}: {
  value: TranslationImportStatus;
  onChange: (value: TranslationImportStatus) => void;
  disabled?: boolean;
  showHelp?: boolean;
  canApprove?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const labelId = useId();
  const helpId = useId();

  if (!canApprove) {
    return <TranslationImportReviewOnlyNote className={className} />;
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap items-center gap-3">
        <span id={labelId} className="text-sm text-muted-foreground">
          <FormattedMessage {...messages.label} />
        </span>
        <ToggleGroup<TranslationImportStatus>
          size="sm"
          value={[value]}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={showHelp ? helpId : undefined}
          onValueChange={(next) => {
            // Pressing the active choice again empties the group; keep the current one.
            const [choice] = next;
            if (choice) onChange(choice);
          }}
        >
          {STATUS_CHOICES.map((choice) => (
            <ToggleGroupItem<TranslationImportStatus> key={choice} value={choice}>
              {intl.formatMessage(CHOICE_LABELS[choice])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {showHelp ? (
        <p id={helpId} className="text-xs text-muted-foreground">
          <FormattedMessage {...CHOICE_HELP[value]} />
        </p>
      ) : null}
    </div>
  );
}
