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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import type { TranslationImportStatus } from "@/lib/projects/files/translation-file-import-state-schema";
import { cn } from "@/lib/primitives/cn";

import { importTranslationsDialogMessages as messages } from "./import-translations-dialog.messages";

const STATUS_CHOICES: readonly TranslationImportStatus[] = ["approved", "needs_review"];

/** Picks whether imported translations arrive approved or still need review. */
export function TranslationImportStatusToggle({
  value,
  onChange,
  disabled = false,
  showHelp = true,
  className,
}: {
  value: TranslationImportStatus;
  onChange: (value: TranslationImportStatus) => void;
  disabled?: boolean;
  showHelp?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const labelId = useId();
  const helpId = useId();

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap items-center gap-3">
        <span id={labelId} className="text-sm text-muted-foreground">
          <FormattedMessage {...messages.importAsLabel} />
        </span>
        <ButtonGroup aria-labelledby={labelId} aria-describedby={showHelp ? helpId : undefined}>
          {STATUS_CHOICES.map((choice) => {
            const selected = choice === value;
            return (
              <Button
                key={choice}
                type="button"
                size="sm"
                variant="outline"
                aria-pressed={selected}
                disabled={disabled}
                className={cn(selected && "bg-muted font-medium text-foreground")}
                onClick={() => onChange(choice)}
              >
                {intl.formatMessage(
                  choice === "approved" ? messages.statusApproved : messages.statusTranslated,
                )}
              </Button>
            );
          })}
        </ButtonGroup>
      </div>
      {showHelp ? (
        <p id={helpId} className="text-xs text-muted-foreground">
          <FormattedMessage
            {...(value === "approved"
              ? messages.statusApprovedHelp
              : messages.statusTranslatedHelp)}
          />
        </p>
      ) : null}
    </div>
  );
}
